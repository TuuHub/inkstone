// Keeps this browser and the server the same. Every change lands here first and
// on the screen at once; the server's log then says what became of it.
//
// What the screen shows is what the server last confirmed, with the changes it
// has not answered yet laid over it in order.
//
// Nothing written here is ever let go before the server has said that it is on
// its disk. Where two sides cannot both be right, both are kept: one in the
// text, the other among its versions.

import * as Y from 'yjs';

import type { BlockFields } from '#core/shared/blocks/define.ts';
import { seesPost, seesSpace } from '#core/shared/may.ts';
import { bodyId, langsOf, NEW, NEW_SETTINGS, onlyMoves, postOfBody, readFields, SETTINGS, type Block, type ModelName, type Models, type Post, type PostFields, type Release, type Remark, type RemarkFields, type SettingsFields, type Space, type SpaceFields, type Tag, type TagFields, type Writable, isPerson } from '#core/shared/model.ts';
import type { Prefs } from '#core/shared/prefs.ts';
import { BLOCKS, BODY, PING, changeOf, goneOn, partOf, readBodies, writeBody, type AgentState, type Beginning, type BodyFrame, type FromServer, type Presence, type Snapshot, type SyncAction, type Thrown, type Tx, type Knock, type Want, type Whereabouts, type You } from '#core/shared/protocol.ts';
import { mergeRecord, pick, rebase } from '#core/shared/merge.ts';
import { packOf, readPack, type Packed } from '#core/shared/packs.ts';
import { ahead, compact, lostOnArrival, overruledBy, takenByBoth, takesAway, thrownOutOf } from '#merge/yjs.ts';
import { Disk, furthest, isThere, inTurn, isDirty, strike, type BodyMeta, type Keep, type PendingTx, type There, type Whole } from './disk.ts';
import { fault, note, warn } from '../log.ts';
import { renewSoon, staysNew } from './renew.ts';
import { Steps } from './steps.ts';

type Fields = Record<string, unknown>;
type AnyRecord = Fields & { id: string };

/**
 * What is wrong, beyond the line being down. `unkept`: this browser will not
 * take what is written. `stuck`: the server will not. `old`: another tab runs a
 * newer version, whose texts this page would damage.
 */
export type Trouble = 'unkept' | 'old' | 'stuck';
/** Fields that hold what somebody wrote, rather than chose. */
const HANDED = /^(?:title|excerpt|seoTitle|seoDescription|shareImageAlt|shareImageCaption|own|text)(?::|$)/u;
/** Something happened to writing that its writer should hear of. */
export type Turned = { what: 'revived'; post: string } | { what: 'both'; body: string } | { what: 'aside' } | { what: 'address'; post: string; slug: string } | { what: 'shut' };
/** Makes a text that two sides wrote fit together again, inside the change that brought them together. `lost`: not without leaving something out. */
export type Mend = (doc: Y.Doc) => { mended: boolean; lost: boolean };
interface Held { model: ModelName; ids: string[]; take: () => void }
type FromTab = { body: string; data: Uint8Array } | { pending: true };

/**
 * Where what was written is by now. `saved`: with the server, all of it.
 * `here`: on this browser's disk, waiting for a line. `offline`: no line, and
 * nothing waits for one. `stuck` and `unkept`: see Trouble.
 */
export type Kept = 'saving' | 'saved' | 'offline' | 'here' | 'stuck' | 'unkept';

export type Status = 'starting' | 'offline' | 'sending' | 'synced' | 'signed-out';

const SEND_AFTER_MS = 300;
const TEXT_AFTER_MS = 120;
/** The same where every message counts, while nobody else has the text open. */
const TEXT_ALONE_MS = 1000;
/** So long after the last letter its writer rests, and it goes to the disk. */
const TEXT_RESTS_MS = 1000;
const FOLD_AFTER = 80;
/** How often to look for what a tab that crashed left behind, and to try again what the server would not take. */
const SWEEP_MS = 30_000;
/** Of how many texts the server is asked at a time for what is new in them. */
const ASKS = 4;
/** Whoever took something out sends that again within this. After it they are gone, and it goes from whoever has it. */
const SENT_AGAIN_MS = 60_000;
/** So often all texts are compared with the server's. */
const DAY_MS = 24 * 3_600_000;
/** With more texts than that missing, the server may as well say which there are. */
const LACKS = 100;
/** How long a new browser waits for the library as one piece. */
const LIBRARY_MS = 60_000;
const REMOTE = Symbol('remote');

const MODELS = Object.keys(NEW) as ModelName[];

/** One text, open or being brought up to date. */
interface Text {
  doc: Y.Doc;
  /** How many views hold it. */
  held: number;
  loaded: Promise<void>;
  waiting: Uint8Array[];
  /** What went into the waiting changes, if they started on a revision both sides have. */
  began?: { rev: number; put: boolean; cut: boolean };
  timer: number;
  /** When it goes off. */
  due: number;
  /** The number of the last change sent, and the last one known to be on disk there. */
  sent: number;
  acked: number;
  /** Whether everything the server had when we connected is in here. */
  level: boolean;
  /** Our side of the text while changes are coming ahead of the first answer. */
  first?: { before: Uint8Array; queued: boolean; heard: Uint8Array[]; writing?: Y.Doc };
  /** What each change on its way carries, so that an answer to it settles that and no more. */
  covers: Map<number, Record<string, number>>;
  /** The number of the one that went out with how the text stood before the server's side came in. */
  apart: number;
  /** Since when the server is known to lack what somebody else took out of it, or 0. */
  lacks: number;
  /** Two sides were made to fit, so what came from there is news from here. */
  mended: boolean;
  /** Something in it does not fit where it stands. */
  unfit: boolean;
  /** Another tab wrote in it, and may be gone before it can see to that. */
  near: boolean;
  /** It was of another library, and is nobody's now. */
  closed: boolean;
  /** What the disk has of it is in. */
  ready: boolean;
  /** Words are being composed in it. What comes for it meanwhile waits here, that of the server's `online`. */
  composing: boolean;
  late: { online: boolean; run: () => void }[];
}

export type Here = Extract<FromServer, { type: 'here' }>;

export interface Text$ { doc: Y.Doc; ready: Promise<void>; release: () => void }

export class Sync {
  status: Status = 'starting';
  /** The server's last word on what there is. */
  revisions: Record<string, number> = {};
  presence = new Map<string, Presence & { at: number }>();
  /** Who can answer in the margin, and who would hear of it now. */
  agents: AgentState[] = [];
  /** What agents may only do with the owner's word, and wait for. */
  wants: Want[] = [];
  /** Who asks to be let in, for the owner to answer. */
  knocks: Knock[] = [];
  /** Whether the server has said who asks for something. It is not kept in this browser. */
  asksKnown = false;
  /** Deleted posts that can be had back, the latest first. */
  trash: Thrown[] = [];
  /** Whether the server has said what lies there. It is not kept in this browser. */
  trashKnown = false;
  /** What was done here beside the texts, to be taken back. */
  readonly steps = new Steps({
    read: (model, id) => this.list(model as Writable).find((entry) => entry.id === id) as unknown as Fields | undefined,
    write: (model, id, set) => this.update(model as Writable, id, set, true),
  });
  /** Who the person at this screen is, by the server's last word. */
  you: You | null = null;

  private base: Record<ModelName, Map<string, AnyRecord>> = { post: new Map(), tag: new Map(), release: new Map(), settings: new Map(), remark: new Map(), space: new Map(), block: new Map() };
  private pending: PendingTx[] = [];
  private holds: Held[] = [];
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
  private behind = new Set<string>();
  /** Of these, those that the server was asked for. */
  private asked = new Set<string>();
  /** While texts come in packs, those that may be in one are not asked for. */
  private unpacking: object | null = null;
  /** Where the server answers what does not go by the line. */
  private get origin(): string { return this.url.replace(/^ws/u, 'http').replace(/\/sync$/u, ''); }
  /** The library as a new browser first gets it, on its way. */
  private beginning: Promise<void> | null = null;
  /** From so many texts on that were never here they are fetched in packs, and a pack only for so many of them. */
  private packs = { from: 50, each: 12 };
  /** What the server need not tell of again, and the revision up to which it may be said of once nothing is behind any more. */
  private whole: Whole | null = null;
  private upTo = 0;
  /** What was said with that, for the line to say again. */
  private reach: string | undefined;

  /** This page, among the tabs of this browser. */
  private readonly tab = crypto.randomUUID().slice(0, 8);
  private count = 0;
  /** Changes made in this tab, and those that ever left it. */
  private mine = new Set<string>();
  private sentOnce = new Set<string>();
  /** How far those changes are with the server, by its last word: one of these tabs may have gone on with one that another sent. */
  private there: There = new Map();
  /** The server's life this page last spoke to. */
  private run = '';
  /** Put by, and not yet among the versions. */
  private kept = new Map<string, Keep>();
  private keptFirst: Promise<void> = Promise.resolve();
  private epochs = new Map<string, number>();
  /** The texts the server had, the last time it said so, and this browser did not. */
  private unseen = new Set<string>();
  /** What the server could not put by, and with which number on it has all of it after all. */
  private stuck = new Map<string, number>();
  private old = false;
  private shut = false;
  private left = new Set<string>();
  /** Of others, no longer on the disk at the last look. */
  private gone = new Set<string>();
  private heres = new Set<(here: Here) => void>();
  private likes = new Set<(prefs: Prefs) => void>();
  private news = new Set<(turned: Turned) => void>();
  private tabs: BroadcastChannel;

  private socket: WebSocket | null = null;
  private greeted = false;
  /** Whether the server has said since this page opened what it has. */
  private heard = false;
  private heardAt = 0;
  private buffered = 0;
  private pinged = false;
  /** How long the server may owe an answer before the line counts as dead. */
  private patience = 20_000;
  private watch: ReturnType<typeof setTimeout> | undefined;
  private sweeper: ReturnType<typeof setInterval> | undefined;
  private tries = 0;
  /** The server said that it is to be left alone. */
  private away = false;
  private retry = 0;
  private sendTimer = 0;

  private constructor(private disk: Disk, private url: string, private mend: Mend, private person?: string) { this.tabs = new BroadcastChannel(`${disk.name}-texts`); }

  static async start(url: string, mend: Mend = () => ({ mended: false, lost: false }), person?: string): Promise<Sync> {
    const sync = new Sync(await Disk.open(person), url, mend, person);
    await staysNew(sync.disk, () => { sync.old = true; sync.changed(); });
    // Before the texts that it speaks of, as those may only become more.
    const whole = await sync.disk.get<Whole | null>('whole');
    const [{ records, pending, sync: last, there }, bodies, db, known, unseen] = await Promise.all([
      sync.disk.records(), sync.disk.bodies(), sync.disk.get<string>('db'), sync.disk.get<{ by: string; you: You }>('known'), sync.disk.get<string[]>('unseen'),
    ]);
    // After the rest, as another tab writes it down before the rest: to know more than that life of the server did would
    // say that it was put back.
    const run = await sync.disk.get<string>('run');
    sync.db = db ?? '';
    sync.run = run ?? '';
    sync.whole = whole ?? null;
    // As another build of the app understood it, it is of no use to this one. The server says it again in a moment.
    sync.you = known?.by === import.meta.url ? known.you : null;
    // A copy made by an earlier version lacks the fields that came since.
    for (const { model, record } of records) sync.base[model].set(record.id, { ...NEW[model], ...record });
    sync.there = there;
    sync.pending = sync.withoutThere(pending).map(sync.onward);
    sync.order = Math.max(0, ...pending.map((entry) => entry.order));
    for (const meta of bodies) { sync.meta.set(meta.body, meta); sync.disk.trust(meta); }
    sync.lastSync = last;
    sync.unseen = new Set(unseen);
    sync.disk.onTrouble = () => sync.changed();
    // With a line it is the server's word that counts.
    sync.disk.onWriting = () => { if (!sync.greeted) sync.changed(); };
    sync.tabs.onmessage = ({ data }) => sync.hearTab(data as FromTab);
    sync.connect();
    // The line that was there belongs to a network that may be gone.
    window.addEventListener('online', () => { if (sync.old) void renewSoon(); sync.drop(); sync.connect(true); });
    window.addEventListener('offline', () => sync.drop());
    // A phone puts the page to sleep and the socket dies quietly.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sync.connect(true); sync.ping(); } else sync.disk.leave(); });
    window.addEventListener('pagehide', () => sync.flush());
    window.addEventListener('beforeunload', (event) => { if (sync.disk.trouble) event.preventDefault(); });
    sync.sweeper = setInterval(() => void sync.sweep(), SWEEP_MS);
    return sync;
  }

  get trouble(): Trouble | null {
    return this.disk.trouble ? 'unkept' : this.old ? 'old' : this.stuck.size ? 'stuck' : null;
  }

  /** How many texts the server has newer than this browser; null while there is no line to know it by. */
  get lacks(): number | null { return this.greeted ? this.behind.size : null; }

  get safety(): Kept {
    const { trouble } = this;
    const line = this.status !== 'offline' && this.status !== 'signed-out';
    if (trouble === 'stuck') return 'stuck';
    // What the browser does not take is safe all the same once the server has it.
    if (trouble === 'unkept' && !(this.greeted && !this.stuck.size)) return 'unkept';
    if (this.owes()) return line || this.disk.writing ? 'saving' : 'here';
    return line ? 'saved' : 'offline';
  }

  /** Whether all that was written here is on this browser's disk. */
  get isHere(): boolean { return !this.disk.writing && !this.disk.trouble; }

  /** By this browser's clock, for each post whose text the server took or told of since the page opened. */
  private took = new Map<string, string>();
  /** When what the server has of a post last changed. Empty while it has nothing of it. */
  savedAt(post: string): string {
    const record = this.base.post.get(post);
    if (!record) return '';
    // The post itself says it a minute late, as it is not written anew for every letter.
    const texts = langsOf(record as unknown as Post).map((lang) => this.meta.get(bodyId(record as unknown as Post, lang))).map((meta) => (isDirty(meta) ? '' : meta?.at ?? ''));
    return [String(record.updatedAt), this.took.get(post) ?? '', ...texts].sort().at(-1)!;
  }

  /** Whether the server has yet to confirm something this tab knows of. */
  private owes(): boolean {
    return this.pending.length > 0 || [...this.texts.values()].some((text) => text.waiting.length > 0 || text.acked < text.sent) || [...this.meta.values()].some(isDirty);
  }

  /** Once the server has what was written here, and what of others is on this screen, for whoever asks it to do something with that. It goes on without after a while. */
  async handedOver(most = 5_000): Promise<void> {
    const waits = () => this.early.size > 0 || this.owes();
    if (!waits()) return;
    // Asked how far one is, the server first puts by all it was sent. What is not there even then goes from here.
    if (this.greeted) for (const body of new Set([...this.early, ...this.stuck.keys()])) if (this.meta.has(body)) this.want(body);
    this.hurry();
    await new Promise<void>((then) => {
      const done = () => { window.clearTimeout(timer); window.clearTimeout(next); leave(); then(); };
      const timer = window.setTimeout(done, most);
      const leave = this.subscribe(() => { if (!waits()) done(); });
      // What others did since the server was asked is on this screen too. It is asked again, and less and less often.
      let gap = 150;
      let next = 0;
      const again = () => {
        next = window.setTimeout(() => {
          if (this.greeted && !this.owes()) for (const body of this.early) if (this.meta.has(body) && this.texts.get(body)?.level !== false) this.want(body);
          again();
        }, gap);
        gap *= 2;
      };
      again();
    });
  }

  /** Whether anything here is nowhere else yet, whichever tab wrote it. */
  async unsent(): Promise<boolean> {
    const [pending, bodies, asides, shut] = await Promise.all([this.disk.pending(), this.disk.bodies(), this.disk.asides(), this.disk.shut()]);
    return this.disk.trouble || shut.length > 0 || pending.length > 0 || asides.length > 0 || bodies.some(isDirty);
  }

  /** What was written here and never sent, for somebody who is not let in any more. It all stays where it is. */
  async unsentTexts(): Promise<{ title: string; doc: Y.Doc }[]> {
    const owed = (await this.disk.bodies()).filter(isDirty);
    return Promise.all(owed.map(async ({ body }) => {
      const doc = new Y.Doc();
      await this.glance(body, (text) => Y.applyUpdate(doc, Y.encodeStateAsUpdate(text)));
      return { title: this.posts.find(({ id }) => id === postOfBody(body))?.title ?? '', doc };
    }));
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

  /** Writing was saved from something its writer did not see happen. */
  onNews(listener: (turned: Turned) => void): () => void {
    this.news.add(listener);
    return () => this.news.delete(listener);
  }
  /** Somebody opened a text, moved in it or left it. */
  /** The server says how whoever is here likes it. */
  onPrefs(listener: (prefs: Prefs) => void): () => void {
    this.likes.add(listener);
    return () => this.likes.delete(listener);
  }
  onHere(listener: (here: Here) => void): () => void {
    this.heres.add(listener);
    return () => this.heres.delete(listener);
  }
  /** Where this page is. Told again when the line is back. */
  tellHere(here: Whereabouts): void { if (this.greeted) this.send(JSON.stringify({ type: 'here', ...here })); }

  /** Whether somebody looks at this page. False when there is no line to say it by. */
  tellAwake(here: { is: boolean; zone: string; tongue: string }): boolean {
    const said = JSON.stringify({ type: 'awake', ...here });
    // Once it has been told, any sign of life says that it is still so.
    if (this.greeted && here.is && said === this.awakeSaid) this.ping();
    else if (this.greeted) { this.send(said); this.awakeSaid = said; }
    return this.greeted;
  }
  /** What this line was told of that last. */
  private awakeSaid = '';

  /** Whoever waits for what was written should not wait for more of it. */
  hurry(): void {
    if (!this.greeted || ![...this.texts.values()].some((text) => text.waiting.length > 0 || text.acked < text.sent)) return;
    for (const [body, text] of this.texts) if (!text.composing) this.sendText(body, text);
    if (this.counted) this.send(JSON.stringify({ type: 'now' }));
  }

  private rests(after = TEXT_RESTS_MS): void {
    if (!this.counted) return;
    window.clearTimeout(this.restTimer);
    this.restTimer = window.setTimeout(() => this.hurry(), after);
  }
  private restTimer = 0;
  /** What is sent to the server counts there, and what is written there more so. */
  private counted = false;
  /** Texts that somebody else's letters were shown in before they were put by. Several may be at one, so it stays here until the server was asked. */
  private early = new Set<string>();
  /** The posts that other pages of this person have open, by their lines. */
  private beside = new Map<string, string>();
  /** Whether somebody else has it open and sees each letter as it is written. */
  isSeen: (body: string) => boolean = () => false;

  private say(turned: Turned): void { for (const listener of this.news) listener(turned); }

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
    const all = this.laidOver(model);
    const gone = this.holds.filter((hold) => hold.model === model).flatMap(({ ids }) => ids);
    return gone.length ? all.filter(({ id }) => !gone.includes(id)) : all;
  }

  /** What stands with the server, and what is not sent yet on top: all of it, or all `but` one. */
  private laidOver(model: ModelName, but = ''): AnyRecord[] {
    const mine = this.pending.filter(({ tx }) => tx.model === model && tx.id !== but);
    if (!mine.length) return [...this.base[model].values()];
    const records = new Map(this.base[model]);
    for (const { tx } of mine) {
      const record = records.get(tx.record);
      if (tx.op === 'delete') records.delete(tx.record);
      else if (record) records.set(tx.record, laid(record, tx));
      else if (tx.op === 'create') records.set(tx.record, { ...NEW[model], ...tx.set, id: tx.record, createdAt: tx.at, updatedAt: tx.at });
    }
    return [...records.values()];
  }

  private changed(...models: ModelName[]): void {
    for (const model of models) delete this.lists[model];
    if (this.status !== 'signed-out' && this.status !== 'starting') {
      this.status = !this.greeted ? 'offline' : this.owes() ? 'sending' : 'synced';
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

  set(settings: Partial<SettingsFields>, quiet = false): void {
    this.update('settings', SETTINGS, settings, quiet);
  }

  /** `quiet`: not something somebody did, so nothing to undo. */
  update(model: Writable, id: string, set: Partial<PostFields> | Partial<TagFields> | Partial<SettingsFields> | Partial<RemarkFields> | Partial<SpaceFields> | Partial<BlockFields>, quiet = false): void {
    const record = this.list(model).find((entry) => entry.id === id) as unknown as Fields | undefined;
    if (!record) return;
    const news = Object.fromEntries(Object.entries(set).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(record[key] ?? (key.includes(':') ? '' : undefined))));
    if (!Object.keys(news).length) return;
    if (!quiet) this.steps.note(model, id, record, news);
    this.add(model, id, 'update', news, pick(record, Object.keys(news)));
  }

  /**
   * What of a post is on this screen, for what goes out to be just that. A text this page has yet to catch up with is not
   * said. Where the server has not put by what is shown here, it would go out without that: then there is no answer.
   */
  sight(post: string): { sync: number; revisions: Record<string, number> } {
    const owed = [...this.texts].filter(([, text]) => text.waiting.length > 0 || text.acked < text.sent).map(([body]) => body);
    if ([...this.early, ...this.stuck.keys(), ...owed].some((body) => postOfBody(body) === post)) throw new Error('The server has yet to put by what is on this screen');
    const texts = [...this.meta.values()].filter((meta) => postOfBody(meta.body) === post && !isDirty(meta) && meta.rev >= (this.revisions[meta.body] ?? 0));
    return { sync: this.lastSync, revisions: Object.fromEntries(texts.map(({ body, rev }) => [body, rev])) };
  }

  remove(model: 'post' | 'tag' | 'remark' | 'space' | 'block', id: string): void {
    this.add(model, id, 'delete', {});
  }

  /**
   * Out of sight, and not gone yet: `take` is what takes them away for good. It
   * runs once, with `done`, when the page is left, or when something new of the
   * same kind is made, which may want the name. `back` says whether there was
   * still time.
   */
  hold(model: Writable, ids: string[], take: () => void): { done: () => void; back: () => boolean } {
    const hold = { model, ids, take };
    this.holds.push(hold);
    this.changed(model);
    return {
      done: () => this.takeHeld(hold),
      back: () => {
        if (!this.holds.includes(hold)) return false;
        this.holds = this.holds.filter((other) => other !== hold);
        this.changed(model);
        return true;
      },
    };
  }

  private takeHeld(hold: Held): void {
    if (!this.holds.includes(hold)) return;
    this.holds = this.holds.filter((other) => other !== hold);
    hold.take();
    this.changed(hold.model);
  }

  private add(model: Writable, record: string, op: Tx['op'], set: Fields, was?: Fields): void {
    if (op === 'create') for (const hold of this.holds.filter((other) => other.model === model)) this.takeHeld(hold);
    const at = new Date().toISOString();
    const last = this.pending.findLast(({ tx }) => tx.model === model && tx.record === record);
    let entry: PendingTx;
    // Not one that ever left: the server may have taken it, and knows it by name.
    if (op === 'update' && last?.tx.op === 'update' && this.mine.has(last.tx.id) && !this.sentOnce.has(last.tx.id)) {
      // Letters typed one after another into a title are one change, made of what stood there before the first.
      entry = { ...last, begun: last.begun ?? last.tx.at, tx: { ...last.tx, id: goneOn(last.tx.id), set: { ...last.tx.set, ...set }, was: { ...last.tx.was, ...this.under(last.tx, Object.keys(set)) }, at } };
      this.pending = this.pending.map((other) => (other === last ? entry : other));
      this.keepPending(entry, last.tx.id);
    } else {
      entry = { order: this.turn(), tx: { id: crypto.randomUUID(), model, record, op, set, ...(was ? { was } : {}), at } };
      this.pending = [...this.pending, entry];
      this.keepPending(entry);
    }
    this.changed(model);
    window.clearTimeout(this.sendTimer);
    this.sendTimer = window.setTimeout(() => this.sendPending(), op === 'update' ? SEND_AFTER_MS : 0);
  }

  /** Leaves out what the server has, though it still waits on the disk: a slow page may have put it there after it was sent. */
  private withoutThere(pending: PendingTx[]): PendingTx[] {
    for (const { tx } of pending) if (isThere(this.there, tx.id)) void this.disk.dropPending(tx.id);
    return pending.filter(({ tx }) => !isThere(this.there, tx.id));
  }

  /** Notes how far a change is with the server. */
  private gotThere({ tx, made }: SyncAction, over: string[]): void {
    if (!tx || !made) return;
    const [change, part] = [changeOf(tx), partOf(tx)];
    if (part < (this.there.get(change)?.part ?? 0)) return;
    this.there = furthest(this.there, new Map([[change, { part, made }]]));
    const same = this.pending.filter((entry) => changeOf(entry.tx.id) === change);
    // Another tab went on with it, and that got there first.
    for (const { tx: { id } } of same) if (partOf(id) <= part) this.settle(id, over);
    if (same.length) this.pending = this.pending.map(this.onward);
  }
  /** A change whose earlier part is with the server is made on top of that. */
  private onward = (entry: PendingTx): PendingTx => {
    const { tx } = entry;
    const there = this.there.get(changeOf(tx.id));
    if (!there || there.part <= (tx.from ?? -1) || there.part >= partOf(tx.id)) return entry;
    return { ...entry, tx: { ...tx, from: there.part, was: rebase(there.made, tx.was ?? {}) } };
  };

  /** What stands under a change not sent yet, as far as its writer was shown it: what they go on from holds that too. */
  private under({ id, model, record, was = {}, set }: Tx, keys: string[]): Fields {
    const now = this.laidOver(model, id).find((one) => one.id === record);
    if (!now) return {};
    // Others wrote the same words over since. This screen has theirs yet to show, so they cannot count as seen.
    const { over } = mergeRecord(was, set, now);
    return pick(now, keys.filter((key) => !(key in over)));
  }

  /**
   * Behind all that was changed in this browser so far. The clock is the same in every tab, while a count would start
   * anew in one just opened: what it makes of another's work would lie beneath that, and have it twice.
   */
  private turn(): number {
    this.order = Math.max(this.order + 1, Date.now());
    return this.order;
  }

  private keepPending(entry: PendingTx, inPlaceOf?: string): void {
    this.mine.add(entry.tx.id);
    void this.disk.savePending(entry, inPlaceOf).then(() => this.tell({ pending: true }));
  }

  /** What a socket on its way out does not take is sent again over the next. */
  private send(message: string | Uint8Array<ArrayBuffer>): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(message);
  }

  private sendPending(): void {
    window.clearTimeout(this.sendTimer);
    if (!this.greeted) return;
    for (const { tx } of this.pending) {
      if (this.inFlight.has(tx.id)) continue;
      this.inFlight.add(tx.id);
      this.sentOnce.add(tx.id);
      this.send(JSON.stringify({ type: 'tx', tx }));
    }
    this.expect();
  }

  /** `over`: takes its name, for whoever drops it from the disk together with what came of it. */
  private settle(id: string, over?: string[]): Tx | null {
    this.inFlight.delete(id);
    this.stuck.delete(id);
    const entry = this.pending.find(({ tx }) => tx.id === id);
    if (!entry) return null;
    this.pending = this.pending.filter((other) => other !== entry);
    if (over) over.push(id); else void this.disk.dropPending(id);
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

  /** A text that is open and here, so that whoever shows it need not wait. */
  opened(body: string): Y.Doc | null {
    const text = this.texts.get(body);
    return text?.ready ? text.doc : null;
  }

  /**
   * Whether an open text only looks empty: others wrote in it, and none of that has come yet. Until the server says
   * what it has, that holds for one it had more of the last time, and for any whose post it knows and this browser never read.
   */
  awaits(body: string): boolean {
    const text = this.texts.get(body);
    const meta = this.meta.get(body);
    if (!text?.ready || text.level || meta?.rev || isDirty(meta) || text.doc.store.clients.size) return false;
    if (this.revisions[body] || (!this.heard && this.unseen.has(body))) return true;
    return this.status === 'starting' && !meta && this.base.post.has(postOfBody(body));
  }

  /** The texts this browser has, each with the revision it stands at; null while it is ahead of the server. */
  copies(): Map<string, number | null> {
    return new Map([...this.meta.values()].map((meta) => [meta.body, isDirty(meta) ? null : meta.rev]));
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
    Y.transact(doc, () => { for (const update of updates) take(doc, update); });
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
    const text: Text = { doc, held: 0, loaded: Promise.resolve(), waiting: [], timer: 0, due: 0, sent: 0, acked: 0, level: false, covers: new Map(), apart: 0, lacks: 0, mended: false, unfit: false, near: false, closed: false, ready: false, composing: false, late: [] };
    this.texts.set(body, text);
    doc.on('update', (update: Uint8Array, origin: unknown, _: Y.Doc, step: Y.Transaction) => {
      if ((origin === REMOTE && !text.mended) || text.closed) return;
      text.mended = false;
      // Someone else's words may come before these go out. Remember what was on the page when we wrote.
      const meta = this.meta.get(body);
      if (!text.waiting.length) text.began = meta?.rev && !isDirty(meta) ? { rev: meta.rev, put: false, cut: false } : undefined;
      if (text.began && (origin === REMOTE || this.early.has(body) || text.began.rev !== meta?.rev)) text.began = undefined;
      if (text.began) {
        text.began.cut ||= step.deleteSet.clients.size > 0;
        text.began.put ||= step.afterState.get(doc.clientID) !== step.beforeState.get(doc.clientID);
      }
      this.owe(body, update);
      this.tell({ body, data: update });
      text.waiting.push(update);
      // The first of all is told at once: as long as a text is empty, somebody may be about to put something into it.
      const isFirst = !text.sent && !this.meta.get(body)?.rev;
      const after = this.counted && !isFirst && !this.isSeen(body) && ![...this.beside.values()].includes(postOfBody(body)) ? TEXT_ALONE_MS : TEXT_AFTER_MS;
      // Whoever has just come to see it does not wait for as long as nobody would have.
      if (text.timer && text.due > Date.now() + after) { window.clearTimeout(text.timer); text.timer = 0; }
      if (!text.timer) {
        text.due = Date.now() + after;
        text.timer = window.setTimeout(() => { text.timer = 0; if (!text.composing) this.sendText(body, text); }, after);
      }
      this.rests();
      if (text.waiting.length === 1) this.changed();
      this.turned(body);
    });
    text.loaded = this.fill(body, text).finally(() => { text.ready = true; });
    return text;
  }

  /** Brings a text up to what the disk has, whichever tab put it there. */
  private async fill(body: string, text: Text): Promise<void> {
    const { meta, updates, keys } = await this.disk.text(body);
    if (text.closed) return;
    let unfit = false;
    const work = () => { unfit = this.bring(text, updates); };
    const keep: Uint8Array[] = [];
    let settled = false;
    const open = isDirty(meta ?? undefined);
    if (open || this.wroteHere(text)) {
      const before = Y.encodeStateAsUpdate(text.doc);
      const found = overruledBy(text.doc, updates, work);
      if (found.gone) keep.push(before);
      // Two tabs put it there and neither lived to see what the one did to the other.
      settled = open && (found.unborn || found.late.length > 0);
      if (settled) keep.push(...lostOnArrival(text.doc, updates));
    } else work();
    if (unfit) keep.push(Y.encodeStateAsUpdate(text.doc));
    for (const state of keep) this.putBy(body, {}, state, true);
    if (meta) this.learn(meta, !text.ready);
    // After what it would hide is put by.
    if (settled || updates.length > FOLD_AFTER) void this.disk.fold(body, keys, compact).catch(() => undefined);
  }

  /** Whether words of this tab, or of one beside it, may be in there with nobody else to look after them. */
  private wroteHere = (text: Text): boolean => text.near || Y.getState(text.doc.store, text.doc.clientID) > 0;

  /**
   * What other tabs have not sent, as the disk says; what this one has not, as it knows itself. So with the revision:
   * another tab may have it from a life of the server that this one never spoke to. `anew`: nothing of the text is here but what the disk has.
   */
  private learn(meta: BodyMeta, anew = true): void {
    const here = this.meta.get(meta.body);
    const rev = this.disk.isTrusted(meta) ? here?.rev ?? 0 : 0;
    if (anew) this.disk.trust(meta);
    const { [this.tab]: _, ...others } = meta.open;
    const own = here?.open[this.tab];
    this.meta.set(meta.body, { ...meta, ...(here?.before ? { before: here.before } : {}), ...(here?.at && here.at > (meta.at ?? '') ? { at: here.at } : {}), rev, open: { ...others, ...(own === undefined ? {} : { [this.tab]: own }) } });
  }

  /** Puts by on the disk what is new of a text. */
  private save(body: string, news: Parameters<Disk['saveBody']>[1]): Promise<boolean> {
    const text = this.texts.get(body);
    return this.disk.saveBody(body, { ...news, ...(text ? { whole: () => Y.encodeStateAsUpdate(text.doc) } : {}) });
  }

  /** Notes that the server lacks something of this text. */
  private owe(body: string, update?: Uint8Array): void {
    const meta = this.meta.get(body) ?? { body, rev: 0, open: {} };
    const open = { [this.tab]: ++this.count };
    const at = new Date().toISOString();
    const text = this.texts.get(body);
    const before = update && text?.first ? writeOn(text.first, text.doc, update) : undefined;
    this.meta.set(body, { ...meta, open: { ...meta.open, ...open }, at, ...(before && meta.before ? { before } : {}) });
    void this.save(body, { open, at, update, before });
  }

  /** Takes in what others wrote, all in one step. True when something could not be fitted in. */
  private bring(text: Text, updates: Uint8Array[]): boolean {
    let lost = false;
    Y.transact(text.doc, () => {
      for (const update of updates) take(text.doc, update);
      if (this.old) return;
      const mending = this.mend(text.doc);
      text.mended = mending.mended;
      // Said once, until it fits again.
      lost = mending.lost && !text.unfit;
      text.unfit = mending.lost;
    }, REMOTE);
    text.mended = false;
    return lost;
  }

  /**
   * Takes in a change and keeps it. If that threw out something written here
   * that its author never saw, the text as it was goes among the versions.
   * `rev` is null for what comes from another tab. `whole`: all that came while the two were apart, so it goes the other way too,
   * and where something of this one is still to go there, the server sees to both and says what became of it.
   */
  private receive(body: string, text: Text, update: Uint8Array, rev: number | null, whole = false): void {
    const owes = isDirty(this.meta.get(body));
    let before: Uint8Array | undefined;
    let unfit = false;
    const work = () => { unfit = this.bring(text, [update]); };
    if (owes || this.wroteHere(text)) {
      const state = whole || takesAway(update) ? Y.encodeStateAsUpdate(text.doc) : null;
      const found = overruledBy(text.doc, [update], work);
      // Written into what was thrown out here, while the server has yet to hear of that.
      // The next comparison would name these words as if whoever threw them out had read them.
      const unborn = found.unborn && rev !== null && (owes || text.near);
      if (found.own || ((owes || text.near) && found.gone) || unborn || unfit) before = state ?? Y.encodeStateAsUpdate(text.doc);
      // Written in another tab into what was thrown out in this one, or before this one had caught up with it. The disk has the rest, and perhaps not this yet.
      if (found.late.length || (rev === null && found.unborn && !before)) void this.disk.text(body).then(({ updates }) => { for (const lost of lostOnArrival(text.doc, [...found.late, update], updates)) this.putBy(body, {}, lost, true); }, () => undefined);
    } else work();
    // From a tab, it is on the disk already.
    const known = rev === null ? {} : { rev, update };
    if (before) this.putBy(body, known, before, whole && owes && !unfit);
    else {
      if (rev !== null) void this.save(body, known);
      if (unfit) this.putBy(body, {}, Y.encodeStateAsUpdate(text.doc));
    }
  }

  /** Takes in all that came while there was no line. Where there is something to send as well, notes how the text stood, for the server to bring the two together. */
  private meetServer(body: string, text: Text, { data, rev }: BodyFrame, early = false): void {
    const meta = this.meta.get(body);
    const before = isDirty(meta) && !meta!.before ? text.first?.before ?? Y.encodeStateAsUpdate(text.doc) : null;
    // The other side can take out the old words and put in the new in separate changes, in either order.
    // The answer repeats old deletions too. When we have the whole outbox, compare only its cuts.
    const queued = text.first?.queued ?? Boolean(text.began && Object.keys(meta?.open ?? {}).every((tab) => tab === this.tab));
    const both = before && (early || text.first) && (!early && queued
      ? text.waiting.some((update) => takenByBoth(update, data))
      : takenByBoth(before, data));
    let news = false;
    const hear = () => { news = true; };
    text.doc.on('update', hear);
    // First on the disk: this tab may be gone before the server has it.
    if (before && !text.first) void this.save(body, { before });
    this.receive(body, text, data, rev, !early || Boolean(both));
    text.doc.off('update', hear);
    if (!before) return;
    if (early && !both) {
      text.first ??= { before, queued, heard: [] };
      if (news) text.first.heard.push(data);
    } else if (news || both) this.meta.set(body, { ...this.meta.get(body)!, before });
    else void this.save(body, { before: null });
  }

  /** Has the server keep this state of a text among its versions. `known`: what is put by in the same stroke. */
  private putBy(body: string, known: { rev?: number; update?: Uint8Array }, data: Uint8Array, quietly = false): void {
    const keep: Keep = { id: crypto.randomUUID(), body, data };
    void this.save(body, { ...known, keep });
    this.kept.set(keep.id, keep);
    if (this.greeted) this.sendKeep(keep);
    if (!quietly) this.say({ what: 'both', body });
  }
  private sendKeep({ id, body, data }: Keep): void {
    this.send(writeBody({ kind: BODY.keep, body, by: id, data }));
  }

  private tell(message: FromTab): void {
    if (!this.shut) this.tabs.postMessage(message);
  }

  private hearTab(message: FromTab): void {
    // It would not know what it is given.
    if (this.old) return;
    if ('body' in message) {
      const text = this.texts.get(message.body);
      const hear = () => {
        // First: what the other tab did unseen is not known to the server either.
        text!.near = true;
        // And this one may be asked to do something with it before that tab has sent it.
        if (this.greeted) this.early.add(message.body);
        this.receive(message.body, text!, message.data, null);
        this.turned(message.body);
      };
      if (text) void text.loaded.then(() => { if (text.composing) text.late.push({ online: false, run: hear }); else hear(); });
    } else if (!this.greeted) {
      // With a line, the server tells of it soon enough. It may have by the time the disk is read, and does not tell twice.
      void this.recall();
    }
  }

  /** What the disk has to say about work not sent yet. Another tab may have done some, and be gone. `late`: also with a line, by who sends it at once. */
  private async recall(late = false): Promise<void> {
    const holds = () => late || !this.greeted;
    const [bodies, pending] = await Promise.all([this.disk.bodies(), this.disk.pending()]).catch(() => [null, null]);
    if (!bodies || !pending) return;
    for (const meta of bodies) {
      if (!holds()) return;
      const text = this.texts.get(meta.body);
      const news = Object.entries(meta.open).some(([tab, number]) => tab !== this.tab && this.meta.get(meta.body)?.open[tab] !== number);
      // To know of a change and not have it would be to call it sent when it is not.
      if (text?.composing && news) continue;
      if (text && news) await this.fill(meta.body, text).catch(() => undefined);
      else if (!text) {
        this.learn(meta);
        if (this.greeted && this.meta.get(meta.body)!.rev < (this.revisions[meta.body] ?? 0)) this.want(meta.body);
      }
    }
    if (!holds()) return;
    const later = new Map(pending.map(({ tx }) => [changeOf(tx.id), tx.id]));
    const known = new Set(this.pending.map(({ tx }) => tx.id));
    // One that is not there any more has gone out from another tab. It stays on this screen until the server
    // has told this tab too what came of it, or what is written next would take it back.
    this.pending = [...this.pending.filter(({ tx }) => this.mine.has(tx.id) || (later.get(changeOf(tx.id)) ?? tx.id) === tx.id), ...this.withoutThere(pending).filter(({ tx }) => !known.has(tx.id) && !this.mine.has(tx.id))]
      .map(this.onward).sort(inTurn);
    this.order = Math.max(this.order, ...this.pending.map(({ order }) => order));
    // On the screen at once. What another tab wrote would count as seen by whoever writes next, and as taken out again.
    this.changed(...MODELS);
  }

  /** What another tab wrote and still has not sent since the last look: that tab is no more. */
  private async sweep(): Promise<void> {
    if (!this.greeted) return;
    if (this.stuck.size) {
      this.sendPending();
      for (const body of this.stuck.keys()) if (this.meta.has(body)) this.want(body);
    }
    // Whoever took it out may be gone, and then it goes from here.
    for (const [body, { lacks }] of this.texts) if (lacks && Date.now() - lacks > SENT_AGAIN_MS) this.want(body);
    await this.disk.takeLate().catch(() => undefined);
    const [bodies, pending] = await Promise.all([this.disk.bodies(), this.disk.pending()]).catch(() => [null, null]);
    if (!bodies || !pending) return;
    const left = new Map<string, string | null>();
    for (const { body, open } of bodies) for (const [tab, number] of Object.entries(open)) if (tab !== this.tab) left.set(`${body} ${tab} ${number}`, body);
    this.letGoOfSent(new Set([...left.keys(), ...pending.map(({ tx }) => tx.id)]));
    for (const { tx } of pending) if (!this.mine.has(tx.id)) left.set(tx.id, null);
    const orphans = [...left].filter(([key]) => this.left.has(key));
    this.left = new Set(left.keys());
    if (!orphans.length) return;
    await this.recall(true);
    if (!this.greeted) return;
    this.sendPending();
    for (const body of new Set(orphans.flatMap(([, body]) => body ?? []))) this.want(body);
    this.changed(...MODELS);
  }

  /**
   * What another tab wrote and has sent since is no longer on the disk. The
   * server told of it, but perhaps while this tab was still reading the disk,
   * and it does not tell twice. After a while on the line it is in what this
   * tab was told, so it need not lie over that any longer.
   */
  private letGoOfSent(there: Set<string>): void {
    const sent = this.pending.filter(({ tx: { id } }) => !this.mine.has(id) && !this.inFlight.has(id) && !there.has(id));
    const told = sent.filter(({ tx }) => this.gone.has(tx.id));
    const gone = new Set(sent.map(({ tx }) => tx.id));
    let news = told.length > 0;
    for (const [body, meta] of this.meta) {
      const others = Object.entries(meta.open).filter(([tab, number]) => tab !== this.tab && !there.has(`${body} ${tab} ${number}`));
      for (const [tab, number] of others) gone.add(`${body} ${tab} ${number}`);
      const struck = others.filter(([tab, number]) => this.gone.has(`${body} ${tab} ${number}`));
      if (!struck.length) continue;
      this.meta.set(body, { ...meta, open: strike(meta.open, Object.fromEntries(struck)) });
      news = true;
    }
    this.gone = gone;
    if (!news) return;
    this.pending = this.pending.filter((entry) => !told.includes(entry));
    this.changed(...MODELS);
  }

  /**
   * Letters are being composed into a word. A change from elsewhere put around
   * them would make the keyboard lose that word, so until the end of it changes wait,
   * as they would on a slow line. Nor are the bare letters sent to anybody.
   * Gives what ends it.
   */
  compose(body: string): () => void {
    const text = this.texts.get(body);
    if (!text || text.composing) return () => undefined;
    text.composing = true;
    return () => {
      if (!text.composing) return;
      text.composing = false;
      if (text.closed) return;
      if (text.waiting.length) this.sendText(body, text);
      this.rests();
      for (const { run } of text.late.splice(0)) run();
      this.letGo(body);
    };
  }

  private turned(body: string): void {
    for (const listener of this.turns) listener(body);
  }

  private letGo(body: string): void {
    const text = this.texts.get(body);
    if (!text || text.held > 0 || text.composing || text.late.length || text.waiting.length || text.acked < text.sent) return;
    // Nor while the server still has what somebody took out: nothing else would tell of it.
    if (this.greeted && (!text.level || text.lacks)) return;
    if (this.behind.has(body) && this.greeted) return;
    this.texts.delete(body);
    // Without a line it is asked for once there is one.
    if (this.greeted) this.early.delete(body);
    finishFirst(text);
    text.doc.destroy();
  }

  private sendText(body: string, text: Text): void {
    window.clearTimeout(text.timer);
    text.timer = 0;
    // Offline, or before the two sides have compared notes: the comparison will
    // carry whatever is here by then.
    if (!this.greeted || !text.level || !text.waiting.length) return;
    const meta = this.meta.get(body);
    const number = meta?.open[this.tab];
    const updates = text.waiting;
    text.waiting = [];
    // Gone with its post.
    if (number === undefined) return;
    const changed = text.began?.cut && text.began.put ? { rev: text.began.rev, at: meta?.at } : {};
    this.post(body, text, Y.mergeUpdates(updates), { [this.tab]: number }, changed);
  }

  /** `at`: when it was written. `before`: how the text stood when the server's side came in. `rev`: what it was written on. */
  private post(body: string, text: Text, data: Uint8Array, covers: Record<string, number>, { at, before, rev }: Partial<Pick<BodyMeta, 'at' | 'before' | 'rev'>> = {}): void {
    text.sent += 1;
    if (before) text.apart = text.sent;
    text.covers.set(text.sent, covers);
    // Its post first, or the server has no place for it.
    this.sendPending();
    this.send(writeBody({ kind: BODY.update, body, number: text.sent, rev, data, ...(at ? { by: at } : {}), ...(before ? { vector: before } : {}) }));
    this.expect();
  }

  private ask(body: string, text: Text): void {
    void text.loaded.then(() => this.keptFirst).then(() => {
      if (!this.greeted) return;
      this.send(writeBody({ kind: BODY.ask, body, data: Y.encodeStateVector(text.doc) }));
      this.expect();
    });
  }

  /** Compares a text with the server's, now or when its turn comes. */
  private want(body: string): void {
    const text = this.texts.get(body);
    if (text) {
      // Not let go of before the answer is here, or nobody would hear it.
      text.level = false;
      this.ask(body, text);
      return;
    }
    this.behind.add(body);
    this.catchUp();
  }

  private hearBody(frame: BodyFrame): void {
    const { body } = frame;
    const text = this.texts.get(body);
    const meta = this.meta.get(body) ?? { body, rev: 0, open: {} };
    if (frame.kind === BODY.keep) {
      this.kept.delete(frame.by);
      void this.disk.dropKeep(frame.by);
      return;
    }
    if (text?.composing) {
      text.late.push({ online: true, run: () => this.hearBody(frame) });
      return;
    }
    this.revisions[body] = Math.max(this.revisions[body] ?? 0, frame.rev);

    if (frame.kind === BODY.ack) {
      if (!text) return;
      text.acked = Math.max(text.acked, frame.number);
      const sent = text.covers.get(frame.number);
      text.covers.delete(frame.number);
      // Revision 0 says that its post is not there. One that is still on this screen is on its way back. One that was
      // deleted has what was written in it now, or nobody wants it any more.
      if (!frame.rev && this.list('post').some(({ id }) => id === postOfBody(body))) setTimeout(() => { if (this.greeted) this.want(body); }, 1000);
      // Something before it is not there. That this one is says that it can be tried again: only with all of it is this one of any use.
      else if (frame.number < (this.stuck.get(body) ?? 0)) { if (this.stuck.get(body) === Infinity && text.level) this.want(body); }
      else if (sent) {
        const { before, ...rest } = meta;
        const met = Boolean(before) && text.apart > 0 && frame.number >= text.apart;
        if (met) text.apart = 0;
        const open = strike(meta.open, sent);
        if (frame.rev || Object.keys(open).length) {
          this.meta.set(body, { ...rest, rev: Math.max(meta.rev, frame.rev), open, ...(before && !met ? { before } : {}) });
          void this.save(body, { rev: frame.rev, sent, ...(met ? { before: null } : {}) });
        } else void this.letGoOfUnknown(body, sent);
        if (frame.rev) this.took.set(postOfBody(body), new Date().toISOString());
        if (frame.by === 'left') this.say({ what: 'both', body });
        this.stuck.delete(body);
      }
      this.changed();
      this.letGo(body);
      return;
    }

    // Let go with its post while the question was on its way.
    if (frame.kind === BODY.answer && !text) this.caughtUp(body);

    if (frame.kind === BODY.answer && text) {
      if (frame.data.length > 2) this.meetServer(body, text, frame);
      else void this.save(body, { rev: frame.rev, ...(text.first && !meta.before ? { before: null } : {}) });
      finishFirst(text);
      text.level = true;
      text.waiting = [];
      this.early.delete(body);
      // Read again: fitting the two together may have added to it.
      const { open, before, at } = this.meta.get(body) ?? meta;
      this.meta.set(body, { body, rev: frame.rev, open, ...(before ? { before } : {}), ...(at ? { at } : {}) });
      const missing = Y.encodeStateAsUpdate(text.doc, frame.vector);
      // An update with neither items nor deletions is two zero bytes. Deletions
      // alone are repeated even when known, so only a text changed here says any.
      // A server that was put back to an older copy lacks what nobody here owes it.
      const isAhead = Object.keys(open).length > 0 || ahead(text.doc, frame.vector);
      // Of what others took out it may not know yet. That is theirs to send, and until then nothing goes out from here.
      const lacks = missing.length > 2 && !isAhead && thrownOutOf(text.doc, frame.data);
      text.lacks = lacks ? text.lacks || Date.now() : 0;
      const isLeft = lacks && Date.now() - text.lacks > SENT_AGAIN_MS;
      if (lacks) this.early.add(body);
      if (missing.length > 2 && (isAhead || isLeft)) {
        // Someone else can still write between the answer and this.
        const rev = !before && at && Object.keys(open).length && takesAway(missing) ? frame.rev : 0;
        this.post(body, text, missing, { ...open }, { at, before, rev });
        // What was written offline need not wait for a pause in typing.
        if (rev) this.rests(0);
        // Once the server has this one it has all of it.
        if (this.stuck.has(body)) this.stuck.set(body, text.sent);
      } else this.stuck.delete(body);
      if (Object.keys(open).length && missing.length <= 2) {
        this.meta.set(body, { body, rev: frame.rev, open: {} });
        void this.save(body, { sent: open, before: null });
      }
      this.caughtUp(body);
      this.changed();
      this.turned(body);
      this.letGo(body);
      return;
    }

    if (frame.kind === BODY.update) {
      // A post that was brought back or shared a moment ago is there without its text.
      const all = frame.number > 0;
      if (!text && !this.meta.has(body) && !all) this.want(body);
      // Not a claim to have what came before it, while that is still on its way.
      const whole = !this.behind.has(body) && (!text || text.level);
      const rev = whole && frame.rev ? frame.rev : meta.rev;
      if (!frame.rev && text) this.early.add(body);
      this.meta.set(body, { ...meta, rev });
      // Before the text is read from the disk nobody could tell what the change does to it.
      if (whole) this.took.set(postOfBody(body), new Date().toISOString());
      const take = () => {
        if (!text || text.closed) return;
        // The answer may say these same words again. Keep our side before hearing them the first time.
        if (!text.level && isDirty(this.meta.get(body))) this.meetServer(body, text, { ...frame, rev }, true);
        else this.receive(body, text, frame.data, rev);
      };
      if (text && !text.ready) void text.loaded.then(take, take);
      else if (text) take();
      else void this.save(body, { rev, update: frame.data, ...(all ? { whole: () => frame.data } : {}) }).then((has) => {
        // Another tab let go of the rest.
        if (!has && this.greeted && this.meta.has(body) && !this.behind.has(body)) this.want(body);
      });
      if (!isPerson(frame.by) && frame.by !== 'server') for (const listener of this.edits) listener(body, frame.by);
      this.changed();
      this.turned(body);
    }
  }

  /**
   * The server has no post for this one, and neither has this page. A tab that is no more may have made it and not sent
   * it: what was written in it was only ahead of its post. Otherwise that is deleted, and nobody wants it any more.
   */
  private async letGoOfUnknown(body: string, sent: Record<string, number>): Promise<void> {
    await this.disk.takeLate().catch(() => undefined);
    const pending = await this.disk.pending().catch(() => null);
    // It stays as something the server has yet to take.
    if (!pending) return;
    if (pending.some(({ tx }) => tx.op === 'create' && tx.record === postOfBody(body))) {
      await this.recall(true);
      if (!this.greeted) return;
      this.sendPending();
      this.want(body);
      return;
    }
    const meta = this.meta.get(body);
    const open = strike(meta?.open ?? {}, sent);
    if (meta && Object.keys(open).length) {
      this.meta.set(body, { ...meta, open });
      void this.save(body, { sent });
    } else this.dropText(body, sent);
    this.changed();
    this.letGo(body);
  }

  /** Brings the texts nobody has open up to date, a few at a time, so that what is written meanwhile does not wait behind them all. */
  private catchUp(): void {
    if (!this.greeted) return;
    if (!this.behind.size) this.closeUp();
    for (const body of this.behind) {
      if (this.asked.size >= ASKS) return;
      if (this.asked.has(body) || (this.unpacking && this.isNew(body))) continue;
      const text = this.texts.get(body);
      if (text?.level) { this.behind.delete(body); continue; }
      this.asked.add(body);
      this.ask(body, text ?? this.load(body));
    }
  }
  private caughtUp(body: string): void {
    this.behind.delete(body);
    this.asked.delete(body);
    this.catchUp();
  }

  /** Once every text is here as the server had it when it said what there is, only those that change need to be told of. */
  private closeUp(): void {
    if (!this.upTo || this.stuck.size || Object.entries(this.revisions).some(([body, rev]) => (this.meta.get(body)?.rev ?? 0) < rev)) return;
    const whole = this.whole = { run: this.run, rev: this.upTo, at: this.whole?.at ?? Date.now() };
    this.upTo = 0;
    void this.disk.saveWhole(whole, () => this.whole === whole);
  }
  /** Each text that a post could have. */
  private bodies = (): string[] => [...this.base.post.values()].flatMap((post) => langsOf(post as unknown as Post).map((lang) => bodyId(post as unknown as Post, lang)));
  /** What the server is told of that. Now and then it has to say all, whatever is thought to be here. */
  private known(): { whole: number; lacks: string[] } | null {
    const { whole } = this;
    if (whole?.run !== this.run || !(Math.abs(Date.now() - whole.at) < DAY_MS)) return null;
    const lacks = this.bodies().filter((body) => !this.meta.get(body)?.rev);
    return lacks.length > LACKS ? null : { whole: whole.rev, lacks };
  }

  // --- A new browser --------------------------------------------------------------------

  /**
   * With nothing here yet, all there is comes in one piece that the server has ready. The line then says what came since. Without an
   * answer the line gives all of it, as it would whoever has another library.
   */
  private begin(): Promise<void> {
    if (this.db || this.lastSync) return Promise.resolve();
    return this.beginning ??= fetch(`${this.origin}/api/library?for=${this.person ?? 'owner'}`, { cache: 'no-store', signal: AbortSignal.timeout(LIBRARY_MS) })
      .then((answer) => (answer.ok ? answer.json() as Promise<Beginning> : null)).then((library) => {
        if (!library || this.db || this.lastSync || this.old || this.shut) return;
        this.reach = library.reach;
        this.takeAll(library);
        // Which of them have a text only the line says.
        this.unseen = new Set(this.bodies());
        void this.disk.set('unseen', [...this.unseen]);
        this.changed(...MODELS);
      }).catch(() => undefined).finally(() => { this.beginning = null; });
  }

  /** Nothing of it was ever here. */
  private isNew = (body: string): boolean => !this.meta.has(body) && !this.texts.has(body);

  /** Asking for each text by itself takes a browser that has none of them as many rounds as there are texts. So they come in packs. */
  private async unpack(): Promise<void> {
    const { socket } = this;
    const lacks = [...this.behind].filter(this.isNew);
    if (lacks.length < this.packs.from) return;
    const answer = await fetch(`${this.origin}/api/texts`, { cache: 'no-store' });
    if (!answer.ok) return;
    const packs = await answer.json() as Record<string, number>;
    const wanted = Map.groupBy(lacks, (body) => {
      const id = postOfBody(body);
      const space = String(this.base.post.get(id)?.space);
      return Object.hasOwn(packs, space) ? `${space}/${packs[space]}/${packOf(id, packs[space]!)}` : '';
    });
    const all = [...wanted].flatMap(([pack, bodies]) => (pack && bodies.length >= this.packs.each ? [pack] : []));
    const some = async () => {
      for (let pack = all.shift(); pack && this.socket === socket; pack = all.shift()) {
        const given = await fetch(`${this.origin}/api/texts/${pack}`, { cache: 'no-store' });
        if (!given.ok) continue;
        const texts = readPack(new Uint8Array(await given.arrayBuffer()));
        if (this.socket === socket) this.takePack(texts);
      }
    };
    await Promise.all(Array.from({ length: 4 }, some));
  }

  /** A text goes to the disk as it is. One that somebody wrote in since the pack was made is asked for after that. */
  private takePack(texts: Packed[]): void {
    const news = texts.filter(({ body }) => this.behind.has(body) && this.isNew(body));
    if (!news.length) return;
    for (const { body, rev } of news) {
      this.meta.set(body, { body, rev, open: {} });
      if (rev >= (this.revisions[body] ?? 0)) this.behind.delete(body);
    }
    void this.disk.saveTexts(news);
    for (const { body } of news) this.turned(body);
    this.changed();
    this.catchUp();
  }

  // --- The socket ------------------------------------------------------------------

  private connect(now = false): void {
    if (this.status === 'signed-out') return;
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;
    // On its way out, and may take its time to say so.
    if (this.socket) this.lost(this.socket);
    window.clearTimeout(this.retry);
    if (now) this.tries = 0;
    const socket = new WebSocket(this.url);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;
    const begun = this.begin();
    socket.onopen = () => void begun.then(() => this.recall()).then(() => {
      if (this.socket !== socket || socket.readyState !== WebSocket.OPEN) return;
      note('connected');
      const rev = [...this.meta.values()].reduce((last, meta) => Math.max(last, meta.rev), 0);
      socket.send(JSON.stringify({ type: 'hello', ...(this.old ? { sync: 0, db: '' } : { sync: this.lastSync, db: this.db }), blocks: BLOCKS, run: this.run, rev, reach: this.reach, many: true, ...this.known() }));
    });
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      this.heardAt = Date.now();
      if (typeof data === 'string') this.hear(JSON.parse(data) as FromServer);
      else for (const frame of readBodies(new Uint8Array(data as ArrayBuffer))) this.hearBody(frame);
    };
    socket.onclose = ({ code }) => this.lost(socket, code);
    this.expect();
  }

  /** Gives a line up without waiting for it to say that it is dead. */
  private drop(): void {
    const { socket } = this;
    if (!socket) return;
    this.lost(socket);
    socket.close();
  }

  /** Asks for a sign of life. */
  private ping(): void {
    if (!this.greeted || this.pinged) return;
    this.pinged = true;
    this.send(PING);
    this.expect();
  }

  /**
   * Waits for the answer to whatever was just sent. A phone that changed
   * networks has a socket that takes everything and delivers none of it.
   */
  private expect(): void {
    if (this.watch !== undefined) return;
    const since = Date.now();
    this.watch = setTimeout(() => {
      this.watch = undefined;
      const { socket } = this;
      const owed = !this.greeted || this.pinged || this.inFlight.size > 0 || [...this.texts].some(([body, text]) => !this.stuck.has(body) && (!text.level || text.acked < text.sent));
      if (!socket || !owed) return;
      const moving = this.heardAt >= since || [...this.texts.values()].some(({ late }) => late.length > 0) || socket.bufferedAmount !== this.buffered;
      this.buffered = socket.bufferedAmount;
      if (moving) this.expect();
      else this.drop();
    }, this.patience);
  }

  private lost(socket: WebSocket, code?: number): void {
    if (this.socket !== socket) return;
    // Those that never came about would fill it.
    if (this.greeted) warn('connection lost', code);
    this.socket = null;
    clearTimeout(this.watch);
    this.watch = undefined;
    this.pinged = false;
    this.awakeSaid = '';
    this.beside.clear();
    this.greeted = false;
    this.inFlight.clear();
    this.behind.clear();
    this.asked.clear();
    this.unpacking = null;
    // On the next line the numbers begin anew.
    for (const what of this.stuck.keys()) this.stuck.set(what, Infinity);
    for (const [body, text] of this.texts) {
      // The line may have gone between the two halves. Start again with the same copy as on disk.
      if (text.first) {
        const meta = this.meta.get(body);
        if (meta && isDirty(meta) && !meta.before) this.meta.set(body, { ...meta, before: text.first.before });
        finishFirst(text);
      }
      text.level = false;
      text.sent = text.acked = 0;
      text.covers.clear();
      // The next line begins with a comparison.
      text.late = text.late.filter(({ online }) => !online);
    }
    if (this.status === 'starting') this.status = 'offline';
    this.changed();
    this.later();
  }

  /** Looks again after a while, and less often once that has gone on for some minutes where every try counts. Whoever comes back to the page does not wait for it. */
  private later(): void {
    const wait = Math.min(this.tries >= 14 && (this.counted || this.away) ? 300_000 : 30_000, 500 * 2 ** this.tries) * (0.7 + Math.random() * 0.6);
    this.tries += 1;
    window.clearTimeout(this.retry);
    this.retry = window.setTimeout(() => void this.again(), wait);
  }

  /** A refused socket says nothing of why, so ask in a way that does. */
  private async again(): Promise<void> {
    // With the server gone, what stands in front of it may answer, and not in JSON.
    const answer = await fetch('/api/me', { cache: 'no-store' })
      // What is to be left alone for hours is not asked for a line as well.
      .then((response) => (Number(response.headers.get('retry-after')) > 600 ? { rests: true } : response.json()) as Promise<{ in?: boolean; rests?: boolean }>)
      .catch(() => null);
    this.away = Boolean(answer?.rests);
    if (this.away) {
      this.tries = Math.max(this.tries, 14);
      this.later();
      return;
    }
    if (answer?.in === false) {
      this.status = 'signed-out';
      this.changed();
      return;
    }
    this.connect();
  }

  private hear(message: FromServer): void {
    switch (message.type) {
      case 'you':
        this.counted = message.counted === true;
        this.meet(message.you);
        break;
      case 'barred':
        this.behind.delete(message.body);
        this.asked.delete(message.body);
        this.shutOut([message.body]);
        // As the server has it, if anybody is looking.
        if (this.texts.has(message.body)) this.want(message.body);
        this.catchUp();
        break;
      case 'all':
        this.whole = null;
        void this.disk.set('whole', null);
        // A server that takes this page is no newer than it: somebody went back to an earlier version.
        if (this.old || (this.db && this.db !== message.db)) this.makeRoom();
        else if (message.gone) this.recover(message.records, new Set(message.gone), message.bodies);
        else this.missed(new Set(message.records.map(({ record }) => record.id)));
        this.takeAll(message);
        this.greet(message.bodies);
        break;
      case 'since':
        this.whole &&= message.whole ? { ...this.whole, run: message.run } : null;
        this.run = message.run;
        void this.disk.set('run', message.run);
        this.take(message.actions, message.sync);
        this.greet(message.bodies, message.whole);
        break;
      case 'sync':
        this.take(message.actions);
        break;
      case 'refused': {
        // A new or rescued post whose place is out of reach: its text can go nowhere, but its writer can have it.
        const late = this.pending.find(({ tx }) => tx.id === message.tx)?.tx;
        // It got there before what brings its post back, so it goes out again behind that.
        if (late?.op === 'update' && message.reason === 'gone' && this.pending.some(({ tx }) => tx.op === 'create' && tx.record === late.record)) {
          this.inFlight.delete(message.tx);
          this.sendPending();
          break;
        }
        if (late?.model === 'post' && late.op === 'create' && ['gone', 'may', 'space'].includes(message.reason)) this.shutPosts([late.record]);
        const tx = this.settle(message.tx);
        warn('change refused', message.reason, tx?.op, tx?.model, tx?.record);
        if (tx && message.reason === 'may' && (tx.op === 'update' || tx.model === 'remark')) this.handBack(tx);
        if (tx) this.without(tx, message.reason);
        this.changed(...MODELS);
        if (tx) for (const listener of this.refusals) listener(message.reason, tx);
        break;
      }
      case 'stuck':
        // It stays here and is tried again. The rest goes on.
        this.stuck.set(message.of, Infinity);
        this.inFlight.delete(message.of);
        this.caughtUp(message.of);
        this.changed();
        break;
      case 'pong':
        this.pinged = false;
        break;
      case 'old':
        void renewSoon();
        break;
      case 'here':
        for (const listener of this.heres) listener(message);
        break;
      case 'beside':
        if (message.body) this.beside.set(message.line, postOfBody(message.body)); else this.beside.delete(message.line);
        break;
      case 'agents':
        this.agents = message.agents;
        this.changed();
        break;
      case 'prefs':
        for (const listener of this.likes) listener(message.prefs);
        break;
      case 'wants':
        this.wants = message.wants;
        this.changed();
        break;
      case 'knocks':
        this.knocks = message.knocks;
        this.asksKnown = true;
        this.changed();
        break;
      case 'trash':
        this.trash = message.trash;
        this.trashKnown = true;
        this.changed();
        break;
      case 'presence':
        this.presence.set(message.presence.by, { ...message.presence, at: Date.now() });
        this.changed();
        window.setTimeout(() => this.changed(), 20_500);
        break;
    }
  }

  /** All there is, in place of whatever was here. */
  private takeAll({ db, run, sync, records }: Pick<Beginning, 'db' | 'run' | 'sync' | 'records'>): void {
    this.db = db;
    this.run = run;
    void this.disk.set('db', db);
    void this.disk.set('run', run);
    for (const model of MODELS) this.base[model].clear();
    for (const { model, record } of records) this.base[model].set(record.id, record);
    this.lastSync = sync;
    void this.disk.saveRecords(sync, records, [], { all: true });
  }

  /** `whole`: these are only what is new since. The others are as they are here. */
  private greet(bodies: Record<string, number>, whole = 0): void {
    this.revisions = whole ? { ...Object.fromEntries([...this.meta.values()].flatMap(({ body, rev }) => (rev ? [[body, rev]] : []))), ...bodies } : bodies;
    this.upTo = Object.values(bodies).reduce((last, rev) => Math.max(last, rev), whole);
    this.greeted = true;
    this.heard = true;
    // What they may see may change from now on, and the server knows what this page was told of that.
    this.reach = undefined;
    this.tries = 0;
    if (this.status === 'starting') this.status = 'synced';
    this.sendPending();
    // What was put by goes ahead of every comparison: the server then still has the words that one may throw out.
    const socket = this.socket;
    const patience = new Promise<Keep[]>((done) => { setTimeout(done, 2000, []); });
    this.keptFirst = Promise.race([this.disk.keeps(), patience]).catch(() => []).then((keeps) => {
      for (const keep of keeps) this.kept.set(keep.id, keep);
      if (this.greeted && this.socket === socket) for (const keep of this.kept.values()) this.sendKeep(keep);
    });
    for (const [body, text] of this.texts) this.ask(body, text);
    const stale = new Set(Object.entries(bodies).filter(([body, rev]) => (this.meta.get(body)?.rev ?? 0) < rev).map(([body]) => body));
    for (const meta of this.meta.values()) if (isDirty(meta)) stale.add(meta.body);
    // Whether the server put by what was shown here before the line broke, only a comparison says.
    for (const body of this.early) if (this.meta.has(body)) stale.add(body); else this.early.delete(body);
    this.behind = new Set([...stale].filter((body) => !this.texts.has(body)));
    const unseen = [...stale].filter((body) => !this.meta.get(body)?.rev);
    if (unseen.length || this.unseen.size) void this.disk.set('unseen', unseen);
    this.unseen = new Set(unseen);
    this.asked.clear();
    const unpacking = this.unpacking = {};
    void this.unpack().catch(() => undefined).finally(() => {
      if (this.unpacking !== unpacking) return;
      this.unpacking = null;
      this.catchUp();
    });
    this.catchUp();
    this.changed(...MODELS);
  }

  /** One field that will not do must not take the others down with it. */
  private without({ model, record, op, set, was, at }: Tx, reason: string): void {
    const refused = reason === 'live' ? ['space', 'under'] : [reason];
    const rest = Object.fromEntries(Object.entries(set).filter(([key]) => !refused.includes(key)));
    // Two browsers brought back the same post: whatever differs is a change to it. One that says how it knew it changes nothing.
    if (op === 'create' && reason === 'exists' && model !== 'remark') { if (!was) this.update(model, record, rest, true); } else if (refused.some((key) => key in set) && (op === 'create' || Object.keys(rest).length)) {
      const entry: PendingTx = { order: this.turn(), tx: { id: crypto.randomUUID(), model, record, op, set: rest, ...(was ? { was } : {}), at } };
      this.pending = [...this.pending, entry];
      this.keepPending(entry);
      this.sendPending();
    }
  }

  // --- What would have been lost ------------------------------------------------------

  /**
   * Makes a record again that the server does not have, with all that was changed in it here.
   * `known`: the server had it like this, and has it still as it was when it was deleted, or did until lately.
   * Then that is what comes back, and each change goes to it by itself.
   */
  private revive(model: Writable, record: AnyRecord, known = false): void {
    const mine = this.pending.filter(({ tx }) => tx.model === model && tx.record === record.id);
    // Another tab may be bringing it back already.
    const begun = mine.some(({ tx }) => tx.op === 'create');
    if (mine.some(({ tx }) => tx.op === 'delete') || (begun && !known)) return;
    if (!begun) {
      const set = writable(model, known ? record : mine.reduce((now, { tx }) => laid(now, tx), record));
      const order = known ? Math.min(this.order + 1, ...this.pending.map((entry) => entry.order)) - 1 : this.turn();
      const entry: PendingTx = { order, tx: { id: crypto.randomUUID(), model, record: record.id, op: 'create', set, ...(known ? { was: set } : {}), at: String(record.createdAt) } };
      this.pending = [...this.pending, entry].sort(inTurn);
      this.keepPending(entry);
    }
    // The changes go out again behind it, in their turn and by the names they have: other tabs send them too, and the server may have had them.
    for (const { tx } of mine) if (known) this.inFlight.delete(tx.id); else this.settle(tx.id);
    if (model !== 'post') return;
    for (const [body, meta] of this.meta) {
      if (postOfBody(body) !== record.id) continue;
      this.meta.set(body, { ...meta, rev: 0 });
      this.owe(body);
    }
  }

  /**
   * The server was put back to an older copy of itself. Whatever it said yes to
   * since then may be only here now, so all of it is compared and given back.
   */
  private recover(records: Snapshot[], gone: Set<string>, bodies: Record<string, number>): void {
    const there = new Map(records.map(({ model, record }) => [`${model}/${record.id}`, record]));
    for (const [body, meta] of this.meta) this.meta.set(body, { ...meta, rev: 0 });
    void this.disk.doubtBodies();
    for (const model of ['space', 'block', 'tag', 'post', 'remark', 'settings'] as const) {
      for (const record of topFirst([...this.base[model].values()])) {
        const now = there.get(`${model}/${record.id}`);
        if (!now) {
          const back = gone.has(record.id) ? model === 'post' && this.wroteIn(record.id) : model !== 'remark' || record.by === 'owner';
          if (back) this.revive(model, record);
          else if (model === 'post') this.forget(record.id, false);
        } else if (String(record.updatedAt) > String(now.updatedAt) && model !== 'remark') {
          const set = Object.fromEntries(Object.entries(writable(model, record)).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(now[key])));
          if (!Object.keys(set).length) continue;
          const was = pick(now, Object.keys(set));
          const first = Math.min(this.order + 1, ...this.pending.map(({ order }) => order)) - 1;
          const entry: PendingTx = { order: first, tx: { id: crypto.randomUUID(), model, record: record.id, op: 'update', set, was, at: String(record.updatedAt) } };
          this.pending = [entry, ...this.pending];
          this.keepPending(entry);
        }
      }
    }
    // Written first after that copy was made: the server does not even name these, so nobody would compare them.
    for (const body of this.meta.keys()) if (!(body in bodies) && there.has(`post/${postOfBody(body)}`)) this.owe(body);
  }

  /** Told of everything at once, and not of what became of the rest: deleted, or out of reach. Asking for it back tells which. */
  private missed(there: Set<string>): void {
    // Each goes ahead of all that waits here, so the one above comes last.
    for (const record of topFirst([...this.base.post.values()]).reverse()) {
      if (there.has(record.id) || this.pending.some(({ tx }) => tx.op === 'delete' && tx.record === record.id)) continue;
      if (this.wroteIn(record.id)) this.revive('post', record, true);
      else this.forget(record.id, false);
    }
  }

  /** Another library at the same address. Nothing kept here belongs to it, and nothing is thrown away either. */
  private makeRoom(): void {
    this.old = false;
    void this.disk.setAside(this.db, Y.mergeUpdates, BLOCKS).then(() => this.aside()).then((aside) => { if (aside) this.say({ what: 'aside' }); });
    this.pending = [];
    this.meta.clear();
    this.stuck.clear();
    this.mine.clear();
    for (const text of this.texts.values()) {
      window.clearTimeout(text.timer);
      finishFirst(text);
      text.closed = true;
    }
    this.texts.clear();
  }

  /** What this browser still holds of a library that was here before. */
  async aside(): Promise<{ posts: number; at: string } | null> {
    const asides = await this.usable();
    const posts = new Set(asides.flatMap(({ texts }) => texts.map(({ body }) => postOfBody(body))));
    return asides.length ? { posts: posts.size, at: asides.at(-1)!.at } : null;
  }

  private usable = async () => (await this.disk.asides()).filter(({ blocks = 0 }) => blocks <= BLOCKS);

  forgetAsides = (): Promise<void> => this.disk.dropAsides(BLOCKS);

  /** Puts it into this library, each thing that is not here already. */
  async bringBack(): Promise<void> {
    for (const { records, pending, texts } of await this.usable()) {
      const base = new Map(records.map(({ model, record }) => [`${model}/${record.id}`, { model, record: { ...record } }]));
      for (const { tx } of pending) {
        const key = `${tx.model}/${tx.record}`;
        const there = base.get(key);
        if (tx.op === 'delete') base.delete(key);
        else if (there) there.record = laid(there.record, tx);
        else if (tx.op === 'create') base.set(key, { model: tx.model, record: { ...NEW[tx.model], ...tx.set, id: tx.record, createdAt: tx.at, updatedAt: tx.at } });
      }
      const has = (body: string) => base.has(`post/${postOfBody(body)}`);
      for (const { body, data } of texts) {
        if (!has(body)) continue;
        const meta = this.meta.get(body) ?? { body, rev: 0, open: {} };
        this.meta.set(body, meta);
        const text = this.texts.get(body);
        if (text) this.bring(text, [data]);
        this.owe(body, data);
      }
      for (const model of ['space', 'block', 'tag', 'post', 'remark'] as const) {
        const here = new Set(this.list(model).map(({ id }) => id));
        const all = topFirst([...base.values()].filter((one) => one.model === model).map(({ record }) => record));
        for (const record of all) if (!here.has(record.id) && (model !== 'remark' || record.by === 'owner')) this.revive(model, record);
        this.changed(model);
      }
      this.sendPending();
      for (const { body } of texts) if (has(body)) this.want(body);
    }
    await this.disk.dropAsides(BLOCKS);
    this.changed(...MODELS);
  }
  leaveBehind = (): Promise<void> => this.disk.dropAsides(BLOCKS);

  private take(actions: SyncAction[], upTo = 0): void {
    // Deleted here on purpose, with all that lies under it.
    const meant = new Set(this.pending.filter(({ tx }) => tx.op === 'delete').map(({ tx }) => tx.record));
    const under = new Map([...this.base.post.values()].map((post) => [post.id, String(post.under ?? '')]));
    const wasMeant = (id: string, seen = new Set<string>()): boolean => meant.has(id) || (!seen.has(id) && Boolean(under.get(id)) && wasMeant(under.get(id)!, seen.add(id)));
    const revived: string[] = [];
    const touched = new Map<string, Snapshot | null>();
    const over: string[] = [];
    // Deleted and brought back since the last word from there, so nothing of it has to go.
    const back = new Map(actions.flatMap(({ model, record, op, sync }) => (model === 'post' && op === 'create' ? [[record, sync]] : [])));
    for (const action of actions) {
      const tx = action.tx ? this.settle(action.tx, over) : null;
      this.gotThere(action, over);
      // Somebody was there first, so it has a number behind it now.
      if (tx?.model === 'post' && tx.set.slug && action.set.slug !== tx.set.slug && String(action.set.slug).startsWith(String(tx.set.slug))) this.say({ what: 'address', post: tx.record, slug: String(action.set.slug) });
      if (action.sync <= this.lastSync) continue;
      this.lastSync = action.sync;
      const { model, record: id, op, set } = action;
      const key = `${model}/${id}`;
      if (op === 'delete') {
        const record = this.base[model].get(id);
        this.base[model].delete(id);
        touched.set(key, null);
        if (model !== 'post' || (back.get(id) ?? 0) > action.sync) continue;
        // Somebody threw it away without having seen what was written in it here.
        if (record && this.wroteIn(id) && !wasMeant(id)) {
          this.revive('post', record, true);
          revived.push(id);
        } else this.forget(id, wasMeant(id));
        continue;
      }
      const record = { ...(this.base[model].get(id) ?? { ...NEW[model], id }), ...set, id };
      this.base[model].set(id, record);
      touched.set(key, { model, record });
    }
    this.lastSync = Math.max(this.lastSync, upTo);
    const put = [...touched.values()].filter((snapshot) => snapshot !== null);
    const gone = [...touched].filter(([, snapshot]) => snapshot === null).map(([key]) => key);
    const there: There = new Map(actions.flatMap(({ tx }) => { const one = tx && this.there.get(changeOf(tx)); return one ? [[changeOf(tx), one]] : []; }));
    void this.disk.saveRecords(this.lastSync, put, gone, { over, ...(there.size && { onward: this.onward, there }) });
    this.changed(...MODELS);
    if (!revived.length) return;
    // Before the greeting, it sees to these itself.
    if (this.greeted) {
      this.sendPending();
      for (const body of this.meta.keys()) if (revived.includes(postOfBody(body))) this.want(body);
    }
    for (const post of revived) this.say({ what: 'revived', post });
  }

  // --- Who may what --------------------------------------------------------------------

  private meet(you: You): void {
    // Somebody else signed in to this browser meanwhile. Nothing kept here may go out in their name.
    if (this.person !== undefined && you.id !== this.person) {
      this.leaveLine();
      return;
    }
    this.you = you;
    void this.disk.set('known', { by: import.meta.url, you });
    if (you.spaces) {
      const reach = { spaces: you.spaces, places: you.places ?? {} };
      this.shutPosts(this.posts.filter((post) => !seesPost(reach, post)).map(({ id }) => id));
      for (const id of [...this.base.space.keys()]) if (!seesSpace(reach, id)) for (const { tx } of this.pending.filter(({ tx }) => tx.record === id)) this.settle(tx.id);
    }
    this.changed(...MODELS);
  }

  private leaveLine(): void {
    this.shut = true;
    window.clearTimeout(this.retry);
    clearInterval(this.sweeper);
    if (this.socket) this.lost(this.socket);
    window.clearTimeout(this.retry);
    this.status = 'signed-out';
    this.changed();
  }

  /** Posts out of reach from now on. */
  private shutPosts(posts: string[]): void {
    if (!posts.length) return;
    const all = new Set(posts);
    const titles = new Map(this.posts.map(({ id, title }) => [id, title]));
    // The title goes with the text, and by itself where that was sent.
    const dirty = new Set([...this.meta.values()].filter(isDirty).map(({ body }) => postOfBody(body)));
    for (const { tx } of this.pending) if (tx.op !== 'delete' && (tx.model === 'remark' ? all.has(String(tx.set.post)) : all.has(tx.record) && !dirty.has(tx.record))) this.handBack(tx);
    // Before the changes to them go, which hold the newest title.
    this.shutOut([...new Set([...this.meta.keys(), ...this.texts.keys()])].filter((body) => all.has(postOfBody(body))), titles);
    for (const { tx } of this.pending.filter(({ tx }) => all.has(tx.record) || all.has(String(tx.set.post)))) this.settle(tx.id);
    for (const id of all) this.base.post.delete(id);
  }

  /** Texts that take nothing from here any more. What they were not sent is put aside for its writer. */
  private shutOut(bodies: string[], titles = new Map(this.posts.map(({ id, title }) => [id, title]))): void {
    if (!bodies.length) return;
    const keeps = [...this.kept.values()].filter(({ body }) => bodies.includes(body));
    for (const { id } of keeps) this.kept.delete(id);
    const unsent = keeps.length > 0 || bodies.some((body) => isDirty(this.meta.get(body)));
    void this.disk.putAway(bodies.map((body) => ({ body, title: titles.get(postOfBody(body)) ?? '', keeps: keeps.filter((keep) => keep.body === body) })), Y.mergeUpdates).then(() => { if (unsent) this.say({ what: 'shut' }); });
    for (const body of bodies) {
      this.meta.delete(body);
      delete this.revisions[body];
      this.stuck.delete(body);
      this.early.delete(body);
      const text = this.texts.get(body);
      if (!text) continue;
      window.clearTimeout(text.timer);
      finishFirst(text);
      text.closed = true;
      this.texts.delete(body);
      this.epochs.set(body, this.epoch(body) + 1);
    }
    this.changed();
  }
  /** A title or a remark that was written where nothing may be written any more. */
  private handBack({ model, record, set }: Tx): void {
    if (model !== 'post' && model !== 'remark') return;
    const said = Object.entries(set).filter((entry): entry is [string, string] => HANDED.test(entry[0]) && typeof entry[1] === 'string' && Boolean(entry[1].trim()));
    if (!said.length) return;
    const title = said.find(([key]) => /^title(?::|$)/u.test(key));
    const post = model === 'post' ? record : String(set.post ?? this.remarks.find(({ id }) => id === record)?.post ?? '');
    const doc = new Y.Doc();
    const lines = said.filter((one) => one !== title).flatMap(([, words]) => words.split('\n')).map((words) => {
      const line = new Y.XmlElement('paragraph');
      line.insert(0, [new Y.XmlText(words)]);
      return line;
    });
    doc.getXmlFragment('default').insert(0, lines);
    void this.disk.putBeside({ body: post ?? record, title: title?.[1].trim() ?? this.posts.find(({ id }) => id === post)?.title ?? '', at: new Date().toISOString(), data: Y.encodeStateAsUpdate(doc) }).then(() => this.say({ what: 'shut' }));
  }

  /** Goes up when a text has to be opened anew. */
  epoch = (body: string): number => this.epochs.get(body) ?? 0;

  /** What was closed to its writer before it was sent. */
  async shutTexts(): Promise<{ title: string; lang: string; at: string; doc: Y.Doc }[]> {
    return (await this.disk.shut()).map(({ body, title, at, data }) => {
      const doc = new Y.Doc();
      take(doc, data);
      return { title, lang: body.split(':')[1] ?? '', at, doc };
    });
  }
  dropShut = (): Promise<void> => this.disk.dropShut();

  private wroteIn(post: string): boolean {
    return this.pending.some(({ tx }) => tx.record === post && tx.op === 'update') || [...this.meta.values()].some((meta) => postOfBody(meta.body) === post && isDirty(meta));
  }

  /** `meant`: deleted here. What was written before that goes to the server first, to come back with it. */
  private forget(post: string, meant: boolean): void {
    for (const [body, meta] of [...this.meta]) {
      if (postOfBody(body) !== post) continue;
      if (meant && isDirty(meta)) this.want(body);
      else this.dropText(body);
    }
  }
  private dropText(body: string, sent?: Record<string, number>): void {
    this.meta.delete(body);
    delete this.revisions[body];
    void this.disk.dropBody(body, sent);
  }

  private flush(): void {
    for (const hold of this.holds) this.takeHeld(hold);
    this.sendPending();
    for (const [body, text] of this.texts) this.sendText(body, text);
    this.disk.leave();
  }

  async signOut(): Promise<void> {
    this.status = 'signed-out';
    clearInterval(this.sweeper);
    this.shut = true;
    this.tabs.close();
    this.socket?.close();
    await this.disk.clear();
  }
}

/** Add our writing to the copy without bringing in half of somebody else's change. */
function writeOn(first: NonNullable<Text['first']>, doc: Y.Doc, update: Uint8Array): Uint8Array | undefined {
  if (!first.writing) {
    first.writing = new Y.Doc();
    Y.applyUpdate(first.writing, first.before);
  }
  const copy = first.writing;
  Y.applyUpdate(copy, update);
  if (copy.store.pendingStructs || copy.store.pendingDs) {
    // When we wrote into letters that just came, take in only as much as they need.
    let used = 0;
    for (const part of first.heard) {
      Y.applyUpdate(copy, part);
      used += 1;
      if (!copy.store.pendingStructs && !copy.store.pendingDs) break;
    }
    first.heard.splice(0, used);
    if (copy.store.pendingStructs || copy.store.pendingDs) Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
  }
  const { ds } = Y.decodeUpdate(update);
  if (!ds.clients.size) return;
  // Corrections to letters that were absent from our snapshot travel in the outgoing change.
  // Importing the wording we corrected would make it look as if both writers started with it.
  const known = Y.decodeStateVector(Y.encodeStateVectorFromUpdate(first.before));
  if (![...ds.clients].some(([client, cuts]) => cuts.some(({ clock }) => clock < (known.get(client) ?? 0)))) return;
  first.before = Y.encodeStateAsUpdate(copy);
  return first.before;
}

function finishFirst(text: Text): void {
  text.first?.writing?.destroy();
  text.first = undefined;
}

/** One damaged change among many must not keep a text from opening. */
function take(doc: Y.Doc, update: Uint8Array): void {
  try {
    Y.applyUpdate(doc, update, REMOTE);
  } catch (error) {
    fault('A change could not be read', error);
  }
}

/** Notes before those that lie under them, or there is nothing yet to lie under. */
function topFirst(records: AnyRecord[]): AnyRecord[] {
  const all = new Map(records.map((record) => [record.id, record]));
  const depth = (record: AnyRecord | undefined, seen = 0): number => (record?.under && seen < 100 ? depth(all.get(String(record.under)), seen + 1) : seen);
  return records.map((record) => ({ record, at: depth(record) })).sort((a, b) => a.at - b.at).map(({ record }) => record);
}

/** A record with a change of this browser's on it, as the server will put it there. */
const laid = (record: AnyRecord, { set, was, at }: Tx): AnyRecord => ({ ...record, ...mergeRecord(was ?? {}, set, record).set, ...(onlyMoves(set) ? {} : { updatedAt: at }) });

/** The part of a record that a browser may say. */
const writable = (model: Writable, record: Fields): Fields => Object.fromEntries(Object.entries(record).filter(([key, value]) => !('bad' in readFields(model, { [key]: value }))));
