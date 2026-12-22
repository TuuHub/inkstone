// Keeps this browser and the server the same. Every change lands here first and
// on the screen at once; the server's log then says what became of it.
//
// What the screen shows is what the server last confirmed, with the changes it
// has not answered yet laid over it in order.

import * as Y from 'yjs';

import type { BlockFields } from '../../shared/blocks/define.ts';
import { NEW, NEW_SETTINGS, postOfBody, SETTINGS, type Block, type ModelName, type Models, type Post, type PostFields, type Release, type Remark, type RemarkFields, type SettingsFields, type Space, type SpaceFields, type Tag, type TagFields, type Writable } from '../../shared/model.ts';
import { BLOCKS, BODY, readBody, writeBody, type AgentState, type BodyFrame, type FromServer, type Presence, type Snapshot, type SyncAction, type Tx } from '../../shared/protocol.ts';
import { Disk, type BodyMeta, type PendingTx } from './disk.ts';
import { renew, staysNew } from './renew.ts';

type Fields = Record<string, unknown>;
type AnyRecord = Fields & { id: string };

export type Status = 'starting' | 'offline' | 'sending' | 'synced' | 'signed-out';

const SEND_AFTER_MS = 300;
const TEXT_AFTER_MS = 120;
const FOLD_AFTER = 80;
const REMOTE = Symbol('remote');

const MODELS = Object.keys(NEW) as ModelName[];

/** One text, open or being brought up to date. */
interface Text {
  doc: Y.Doc;
  /** How many views hold it. */
  held: number;
  loaded: Promise<void>;
  waiting: Uint8Array[];
  timer: number;
  /** The number of the last change sent, and the last one known to be on disk there. */
  sent: number;
  acked: number;
  /** Whether everything the server had when we connected is in here. */
  level: boolean;
}

export interface Text$ { doc: Y.Doc; ready: Promise<void>; release: () => void }

export class Sync {
  status: Status = 'starting';
  /** The server's last word on what there is. */
  revisions: Record<string, number> = {};
  presence = new Map<string, Presence & { at: number }>();
  /** Who can answer in the margin, and who would hear of it now. */
  agents: AgentState[] = [];

  private base: Record<ModelName, Map<string, AnyRecord>> = { post: new Map(), tag: new Map(), release: new Map(), settings: new Map(), remark: new Map(), space: new Map(), block: new Map() };
  private pending: PendingTx[] = [];
  private inFlight = new Set<string>();
  private lastSync = 0;
  /** Which library this is a copy of. */
  private db = '';
  private order = 0;
  private lists: Partial<Record<ModelName, AnyRecord[]>> = {};
  private listeners = new Set<() => void>();
  private refusals = new Set<(reason: string, tx: Tx) => void>();
  private edits = new Set<(body: string, by: string) => void>();
  private turns = new Set<(body: string) => void>();

  private texts = new Map<string, Text>();
  private meta = new Map<string, BodyMeta>();
  private behind: string[] = [];

  private socket: WebSocket | null = null;
  private greeted = false;
  private tries = 0;
  private retry = 0;
  private sendTimer = 0;

  private constructor(private disk: Disk, private url: string) {}

  static async start(url: string): Promise<Sync> {
    const sync = new Sync(await Disk.open(), url);
    await staysNew(sync.disk);
    const [records, pending, bodies, last, db] = await Promise.all([
      sync.disk.records(), sync.disk.pending(), sync.disk.bodies(), sync.disk.get<number>('sync'), sync.disk.get<string>('db'),
    ]);
    sync.db = db ?? '';
    // A copy made by an earlier version lacks the fields that came since.
    for (const { model, record } of records) sync.base[model].set(record.id, { ...NEW[model], ...record });
    sync.pending = pending;
    sync.order = Math.max(0, ...pending.map((entry) => entry.order));
    for (const meta of bodies) sync.meta.set(meta.body, meta);
    sync.lastSync = last ?? 0;
    sync.connect();
    window.addEventListener('online', () => sync.connect(true));
    window.addEventListener('offline', () => sync.socket?.close());
    // A phone puts the page to sleep and the socket dies quietly.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync.connect(true); });
    window.addEventListener('pagehide', () => sync.flush());
    return sync;
  }

  /** Whether there is anything to show before the server answers. */
  get hasCopy(): boolean { return this.lastSync > 0 || this.pending.length > 0; }

  // --- Reading ---------------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  onRefused(listener: (reason: string, tx: Tx) => void): () => void {
    this.refusals.add(listener);
    return () => this.refusals.delete(listener);
  }

  /** Somebody else changed a text. */
  onEdit(listener: (body: string, by: string) => void): () => void {
    this.edits.add(listener);
    return () => this.edits.delete(listener);
  }

  /** A text here is no longer what it was, by whoever's hand. */
  onTurn(listener: (body: string) => void): () => void {
    this.turns.add(listener);
    return () => this.turns.delete(listener);
  }

  list<M extends ModelName>(model: M): Models[M][] {
    this.lists[model] ??= this.overlay(model);
    return this.lists[model] as unknown as Models[M][];
  }

  get posts(): Post[] { return this.list('post'); }
  get tags(): Tag[] { return this.list('tag'); }
  get releases(): Release[] { return this.list('release'); }
  get remarks(): Remark[] { return this.list('remark'); }
  get spaces(): Space[] { return this.list('space'); }
  get blocks(): Block[] { return this.list('block'); }
  get settings(): SettingsFields { return this.list('settings')[0] ?? NEW_SETTINGS; }

  private overlay(model: ModelName): AnyRecord[] {
    const mine = this.pending.filter(({ tx }) => tx.model === model);
    if (!mine.length) return [...this.base[model].values()];
    const records = new Map(this.base[model]);
    for (const { tx } of mine) {
      const record = records.get(tx.record);
      if (tx.op === 'delete') records.delete(tx.record);
      else if (record) records.set(tx.record, { ...record, ...tx.set, updatedAt: tx.at });
      else if (tx.op === 'create') records.set(tx.record, { ...NEW[model], ...tx.set, id: tx.record, createdAt: tx.at, updatedAt: tx.at });
    }
    return [...records.values()];
  }

  private changed(...models: ModelName[]): void {
    for (const model of models) delete this.lists[model];
    const busy = this.pending.length > 0 || [...this.texts.values()].some((text) => text.waiting.length > 0 || text.acked < text.sent);
    if (this.status !== 'signed-out' && this.status !== 'starting') {
      this.status = !this.greeted ? 'offline' : busy ? 'sending' : 'synced';
    }
    for (const listener of this.listeners) listener();
  }

  // --- Writing ---------------------------------------------------------------------

  createPost(set: Partial<PostFields>, id: string = crypto.randomUUID()): string {
    this.add('post', id, 'create', set);
    return id;
  }

  createTag(set: Partial<TagFields>): string {
    const id = crypto.randomUUID();
    this.add('tag', id, 'create', set);
    return id;
  }

  createSpace(set: Partial<SpaceFields>): string {
    const id = crypto.randomUUID();
    this.add('space', id, 'create', set);
    return id;
  }

  createBlock(set: Partial<BlockFields>): string {
    const id = crypto.randomUUID();
    this.add('block', id, 'create', set);
    return id;
  }

  createRemark(set: Partial<RemarkFields>): string {
    const id = crypto.randomUUID();
    this.add('remark', id, 'create', set);
    return id;
  }

  set(settings: Partial<SettingsFields>): void {
    this.update('settings', SETTINGS, settings);
  }

  update(model: Writable, id: string, set: Partial<PostFields> | Partial<TagFields> | Partial<SettingsFields> | Partial<RemarkFields> | Partial<SpaceFields> | Partial<BlockFields>): void {
    const record = this.list(model).find((entry) => entry.id === id) as unknown as Fields | undefined;
    if (!record) return;
    const news = Object.fromEntries(Object.entries(set).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(record[key] ?? (key.includes(':') ? '' : undefined))));
    if (Object.keys(news).length) this.add(model, id, 'update', news);
  }

  remove(model: 'post' | 'tag' | 'remark' | 'space' | 'block', id: string): void {
    this.add(model, id, 'delete', {});
  }

  private add(model: Writable, record: string, op: Tx['op'], set: Fields): void {
    const at = new Date().toISOString();
    const last = this.pending.findLast(({ tx }) => tx.model === model && tx.record === record);
    let entry: PendingTx;
    if (op === 'update' && last && last.tx.op !== 'delete' && !this.inFlight.has(last.tx.id)) {
      // Letters typed one after another into a title are one change.
      entry = { ...last, tx: { ...last.tx, set: { ...last.tx.set, ...set }, at: last.tx.op === 'create' ? last.tx.at : at } };
      this.pending = this.pending.map((other) => (other === last ? entry : other));
    } else {
      entry = { order: ++this.order, tx: { id: crypto.randomUUID(), model, record, op, set, at } };
      this.pending = [...this.pending, entry];
    }
    void this.disk.savePending(entry);
    this.changed(model);
    window.clearTimeout(this.sendTimer);
    this.sendTimer = window.setTimeout(() => this.sendPending(), op === 'update' ? SEND_AFTER_MS : 0);
  }

  private sendPending(): void {
    window.clearTimeout(this.sendTimer);
    if (!this.greeted) return;
    for (const { tx } of this.pending) {
      if (this.inFlight.has(tx.id)) continue;
      this.inFlight.add(tx.id);
      this.socket!.send(JSON.stringify({ type: 'tx', tx }));
    }
  }

  private settle(id: string): Tx | null {
    this.inFlight.delete(id);
    const entry = this.pending.find(({ tx }) => tx.id === id);
    if (!entry) return null;
    this.pending = this.pending.filter((other) => other !== entry);
    void this.disk.dropPending(id);
    return entry.tx;
  }

  // --- Texts -----------------------------------------------------------------------

  /** Holds a text open. The same document for everyone who asks. */
  open(body: string): Text$ {
    let text = this.texts.get(body);
    if (!text) {
      text = this.load(body);
      if (this.greeted) this.ask(body, text);
    }
    text.held += 1;
    const held = text;
    let released = false;
    return {
      doc: text.doc,
      ready: text.loaded,
      release: () => {
        if (released) return;
        released = true;
        held.held -= 1;
        this.letGo(body);
      },
    };
  }

  /** The texts this browser has, each with the revision it stands at; null while it is ahead of the server. */
  copies(): Map<string, number | null> {
    return new Map([...this.meta.values()].map(({ body, rev, dirty }) => [body, dirty ? null : rev]));
  }

  /** A look at a text as it is here, without holding it open or asking the server. */
  async glance<T>(body: string, look: (doc: Y.Doc) => T): Promise<T> {
    const open = this.texts.get(body);
    if (open) {
      await open.loaded;
      return look(open.doc);
    }
    const updates = await this.disk.updates(body);
    const doc = new Y.Doc();
    Y.transact(doc, () => { for (const update of updates) Y.applyUpdate(doc, update); });
    try {
      return look(doc);
    } finally {
      doc.destroy();
    }
  }

  /** Small things worked out from the copy, kept beside it and gone with it. */
  note = <T>(key: string, value: T): Promise<void> => this.disk.set(`note:${key}`, value);
  noted = <T>(key: string): Promise<T | undefined> => this.disk.get<T>(`note:${key}`);

  private load(body: string): Text {
    const doc = new Y.Doc();
    const text: Text = { doc, held: 0, loaded: Promise.resolve(), waiting: [], timer: 0, sent: 0, acked: 0, level: false };
    this.texts.set(body, text);
    text.loaded = this.disk.updates(body).then((updates) => {
      Y.transact(doc, () => { for (const update of updates) Y.applyUpdate(doc, update, REMOTE); }, REMOTE);
      if (updates.length > FOLD_AFTER) void this.disk.fold(body, Y.mergeUpdates);
    });
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE) return;
      const meta = this.meta.get(body) ?? { body, rev: 0, dirty: false };
      const next = { ...meta, dirty: true };
      this.meta.set(body, next);
      void this.disk.saveBody(next, update);
      text.waiting.push(update);
      if (!text.timer) text.timer = window.setTimeout(() => this.sendText(body, text), TEXT_AFTER_MS);
      if (text.waiting.length === 1) this.changed();
      this.turned(body);
    });
    return text;
  }

  private turned(body: string): void {
    for (const listener of this.turns) listener(body);
  }

  private letGo(body: string): void {
    const text = this.texts.get(body);
    if (!text || text.held > 0 || text.waiting.length || text.acked < text.sent) return;
    if (this.behind.includes(body) && this.greeted) return;
    this.texts.delete(body);
    text.doc.destroy();
  }

  private sendText(body: string, text: Text): void {
    window.clearTimeout(text.timer);
    text.timer = 0;
    // Offline, or before the two sides have compared notes: the comparison will
    // carry whatever is here by then.
    if (!this.greeted || !text.level || !text.waiting.length) return;
    text.sent += 1;
    this.socket!.send(writeBody({ kind: BODY.update, body, number: text.sent, data: Y.mergeUpdates(text.waiting) }));
    text.waiting = [];
  }

  private ask(body: string, text: Text): void {
    void text.loaded.then(() => {
      if (!this.greeted) return;
      this.socket!.send(writeBody({ kind: BODY.ask, body, data: Y.encodeStateVector(text.doc) }));
    });
  }

  private hearBody(frame: BodyFrame): void {
    const { body } = frame;
    const text = this.texts.get(body);
    const meta = this.meta.get(body) ?? { body, rev: 0, dirty: false };
    this.revisions[body] = Math.max(this.revisions[body] ?? 0, frame.rev);

    if (frame.kind === BODY.ack) {
      if (!text) return;
      text.acked = Math.max(text.acked, frame.number);
      const next = { body, rev: Math.max(meta.rev, frame.rev), dirty: text.waiting.length > 0 || text.acked < text.sent };
      this.meta.set(body, next);
      void this.disk.saveBody(next);
      this.changed();
      this.letGo(body);
      return;
    }

    if (frame.kind === BODY.answer && text) {
      if (frame.data.length > 2) Y.applyUpdate(text.doc, frame.data, REMOTE);
      text.level = true;
      const missing = Y.encodeStateAsUpdate(text.doc, frame.vector);
      text.waiting = [];
      // An update with neither items nor deletions is two zero bytes. Deletions
      // alone are repeated even when known, so only a text changed here says any.
      const news = missing.length > 2 && meta.dirty;
      const next = { body, rev: frame.rev, dirty: news };
      this.meta.set(body, next);
      void this.disk.saveBody(next, frame.data.length > 2 ? frame.data : undefined);
      if (news) {
        text.sent += 1;
        this.socket?.send(writeBody({ kind: BODY.update, body, number: text.sent, data: missing }));
      }
      this.behind = this.behind.filter((other) => other !== body);
      this.catchUp();
      this.changed();
      this.turned(body);
      this.letGo(body);
      return;
    }

    if (frame.kind === BODY.update) {
      // Not a claim to have what came before it, while that is still on its way.
      const whole = !this.behind.includes(body) && (!text || text.level);
      const next = { ...meta, rev: whole ? frame.rev : meta.rev };
      this.meta.set(body, next);
      void this.disk.saveBody(next, frame.data);
      if (text) Y.applyUpdate(text.doc, frame.data, REMOTE);
      if (frame.by !== 'owner' && frame.by !== 'server') for (const listener of this.edits) listener(body, frame.by);
      this.changed();
      this.turned(body);
    }
  }

  /** Brings the texts nobody has open up to date, one at a time. */
  private catchUp(): void {
    const body = this.behind[0];
    if (!body || !this.greeted) return;
    let text = this.texts.get(body);
    if (!text) text = this.load(body);
    else if (text.level) {
      this.behind.shift();
      this.catchUp();
      return;
    }
    this.ask(body, text);
  }

  // --- The socket ------------------------------------------------------------------

  private connect(now = false): void {
    if (this.status === 'signed-out') return;
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;
    window.clearTimeout(this.retry);
    if (now) this.tries = 0;
    const socket = new WebSocket(this.url);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: this.lastSync, db: this.db, blocks: BLOCKS }));
    socket.onmessage = ({ data }) => {
      if (typeof data === 'string') this.hear(JSON.parse(data) as FromServer);
      else this.hearBody(readBody(new Uint8Array(data as ArrayBuffer)));
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.greeted = false;
      this.inFlight.clear();
      this.behind = [];
      for (const text of this.texts.values()) {
        text.level = false;
        text.sent = text.acked = 0;
      }
      if (this.status === 'starting') this.status = 'offline';
      this.changed();
      const wait = Math.min(30_000, 500 * 2 ** this.tries) * (0.7 + Math.random() * 0.6);
      this.tries += 1;
      this.retry = window.setTimeout(() => void this.again(), wait);
    };
  }

  /** A refused socket says nothing of why, so ask in a way that does. */
  private async again(): Promise<void> {
    // With the server gone, what stands in front of it may answer, and not in JSON.
    const answer = await fetch('/api/me', { cache: 'no-store' })
      .then((response) => response.json() as Promise<{ owner?: boolean }>)
      .catch(() => null);
    if (answer && answer.owner === false) {
      this.status = 'signed-out';
      this.changed();
      return;
    }
    this.connect();
  }

  private hear(message: FromServer): void {
    switch (message.type) {
      case 'all':
        if (this.db && this.db !== message.db) {
          // Another library at the same address. Nothing kept here belongs to it.
          void this.disk.clear();
          this.pending = [];
          this.meta.clear();
        }
        this.db = message.db;
        void this.disk.set('db', message.db);
        for (const model of MODELS) this.base[model].clear();
        for (const { model, record } of message.records) this.base[model].set(record.id, record);
        this.lastSync = message.sync;
        void this.disk.saveRecords(message.sync, message.records, [], true);
        this.greet(message.bodies);
        break;
      case 'since':
        this.take(message.actions, message.sync);
        this.greet(message.bodies);
        break;
      case 'sync':
        this.take(message.actions);
        break;
      case 'refused': {
        const tx = this.settle(message.tx);
        this.changed(...MODELS);
        if (tx) for (const listener of this.refusals) listener(message.reason, tx);
        break;
      }
      case 'old':
        void renew();
        break;
      case 'agents':
        this.agents = message.agents;
        this.changed();
        break;
      case 'presence':
        this.presence.set(message.presence.by, { ...message.presence, at: Date.now() });
        this.changed();
        window.setTimeout(() => this.changed(), 20_500);
        break;
    }
  }

  private greet(bodies: Record<string, number>): void {
    this.revisions = bodies;
    this.greeted = true;
    this.tries = 0;
    if (this.status === 'starting') this.status = 'synced';
    this.sendPending();
    for (const [body, text] of this.texts) this.ask(body, text);
    const stale = new Set(Object.entries(bodies).filter(([body, rev]) => (this.meta.get(body)?.rev ?? 0) < rev).map(([body]) => body));
    for (const meta of this.meta.values()) if (meta.dirty) stale.add(meta.body);
    this.behind = [...stale].filter((body) => !this.texts.has(body));
    this.catchUp();
    this.changed(...MODELS);
  }

  private take(actions: SyncAction[], upTo = 0): void {
    const touched = new Map<string, Snapshot | null>();
    for (const action of actions) {
      if (action.tx) this.settle(action.tx);
      if (action.sync <= this.lastSync) continue;
      this.lastSync = action.sync;
      const { model, record: id, op, set } = action;
      const key = `${model}/${id}`;
      if (op === 'delete') {
        this.base[model].delete(id);
        touched.set(key, null);
        if (model === 'post') this.forget(id);
        continue;
      }
      const record = { ...(this.base[model].get(id) ?? { ...NEW[model], id }), ...set, id };
      this.base[model].set(id, record);
      touched.set(key, { model, record });
    }
    this.lastSync = Math.max(this.lastSync, upTo);
    const put = [...touched.values()].filter((snapshot) => snapshot !== null);
    const gone = [...touched].filter(([, snapshot]) => snapshot === null).map(([key]) => key);
    void this.disk.saveRecords(this.lastSync, put, gone);
    this.changed(...MODELS);
  }

  private forget(post: string): void {
    for (const body of [...this.meta.keys()]) {
      if (postOfBody(body) !== post) continue;
      this.meta.delete(body);
      delete this.revisions[body];
      void this.disk.dropBody(body);
    }
  }

  private flush(): void {
    this.sendPending();
    for (const [body, text] of this.texts) this.sendText(body, text);
  }

  async signOut(): Promise<void> {
    this.status = 'signed-out';
    this.socket?.close();
    await this.disk.clear();
  }
}
