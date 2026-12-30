// The copy of everything that lives in this browser, so the app opens from it
// and writing never waits for a network.

import { fromBase64, toBase64 } from 'lib0/buffer';

import type { Packed } from '#core/shared/packs.ts';
import { fault } from '../log.ts';
import { changeOf, partOf, type Snapshot, type SyncAction, type Tx } from '#core/shared/protocol.ts';

/** `begun`: when it was first written. Its writer may have gone on with it since, which does not put it behind what came after it. */
export interface PendingTx { order: number; begun?: string; tx: Tx }
const begunAt = ({ begun, tx }: PendingTx) => begun ?? tx.at;
/** The order they were made in. Two tabs may have given two of them one number. */
export const inTurn = (a: PendingTx, b: PendingTx): number => a.order - b.order || begunAt(a).localeCompare(begunAt(b));
/** How far changes are with the server, by its last word, and what each was made of. */
export type There = Map<string, { part: number; made: NonNullable<SyncAction['made']> }>;
/** Whether the server has this one: these records then have it in them. */
export const isThere = (there: There | undefined, id: string): boolean => partOf(id) <= (there?.get(changeOf(id))?.part ?? -1);
/** So many of them are remembered. */
const MANY = 200;
/** Both together, with the later part of each change. */
export function furthest(known: There = new Map(), news: There): There {
  const all = new Map(known);
  for (const [change, one] of news) if (one.part >= (all.get(change)?.part ?? 0)) { all.delete(change); all.set(change, one); }
  return new Map([...all].slice(-MANY));
}
/**
 * How a text stands here. `open` holds what the server has not confirmed yet,
 * as the number of the last such change by each tab that made one. A tab only
 * strikes out what it knows was sent, so none can call another's work saved.
 * `at`: when it was last written in here. `before`: how it stood when what the
 * server had came in, until the server has brought the two together. `born`:
 * a text that was let go of with its post and put by anew is another one.
 */
export interface BodyMeta { body: string; rev: number; open: Record<string, number>; at?: string; before?: Uint8Array; born?: string }
/** A text as it stood before two sides were brought together, until the server has it. */
export interface Keep { id: string; body: string; data: Uint8Array }
/** Every text is here as it was at this revision of a life of the server, or newer. `at`: when all of them were last looked at one by one. */
export interface Whole { run: string; rev: number; at: number }
/** What this browser held of another library, put by when this one took its place. */
export interface Aside { /** What a page has to know to take it back, where that is more than this one does. */ blocks?: number; db: string; at: string; records: Snapshot[]; pending: PendingTx[]; texts: { body: string; data: Uint8Array }[] }

export const isDirty = (meta: BodyMeta | undefined): boolean => Boolean(meta && Object.keys(meta.open).length);
/** Rows from before `open` only said whether there was anything. */
const readMeta = ({ dirty, open, ...row }: Omit<BodyMeta, 'open'> & { dirty?: boolean; open?: Record<string, number> }): BodyMeta => ({ ...row, open: open ?? (dirty ? { before: 1 } : {}) });

const NAME = 'inkstone';
const KEEP = 'keep:';
const LATE = 'late';
const ASIDE = 'aside';
const SHUT = 'shut';
/** Writing in a text that was closed to its writer before it was sent. */
export interface Shut { body: string; title: string; at: string; data: Uint8Array }
/** A change to a text that was still on its way to the disk when its page was left. */
interface LateText { body: string; open: Record<string, number>; at?: string; data: Uint8Array; /** Which life of the text it was made in, and all of it, for where the disk has another by then. */ born?: string; whole?: Uint8Array }
/** The same of a change to anything else. */
interface LateChange { entry: PendingTx }
type Late = LateText | LateChange;
const pack = (row: Late): string => JSON.stringify('entry' in row ? row : { ...row, data: toBase64(row.data), ...(row.whole ? { whole: toBase64(row.whole) } : {}) });
function unpack(kept: string): Late {
  const row = JSON.parse(kept) as LateChange | (Omit<LateText, 'data' | 'whole'> & { data: string; whole?: string });
  return 'entry' in row ? row : { ...row, data: fromBase64(row.data), whole: row.whole === undefined ? undefined : fromBase64(row.whole) };
}
const AGAIN_MS = 2000;
/** The writing is on its way to the disk at once, and sure to be on it this much later. */
const SURE_MS = 1000;
const STORES = ['meta', 'records', 'pending', 'bodies', 'updates'] as const;
type StoreName = (typeof STORES)[number];

/** Leaves out what was sent, if nothing newer has taken its place. */
export const strike = (open: Record<string, number>, sent: Record<string, number> = {}): Record<string, number> =>
  Object.fromEntries(Object.entries(open).filter(([tab, number]) => !(number <= (sent[tab] ?? 0))));

const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const finished = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = tx.onerror = () => reject(tx.error);
});

/** A browser told to keep nothing says so by throwing. */
const shelfHere = (): Storage | null => { try { return localStorage; } catch { return null; } };

export class Disk {
  /** Said when the browser stops taking things in, and when it does again. */
  onTrouble: () => void = () => undefined;
  /** Said when writing is on its way to the disk, and when all of it is there. */
  onWriting: () => void = () => undefined;
  private onWay = 0;
  /** What it would not take, tried again until it does. */
  private waiting: (() => Promise<void>)[] = [];
  private again: ReturnType<typeof setTimeout> | undefined;
  private stays = false;
  private sure: ReturnType<typeof setTimeout> | undefined;

  private constructor(private db: IDBDatabase, private factory: IDBFactory, private shelf: Storage | null, readonly name: string) { this.mind(); }

  /** `person`: whose copy. What one wrote must not go out under another's name. */
  static async open(person = 'owner'): Promise<Disk> {
    const factory = indexedDB;
    const shelf = shelfHere();
    const name = person === 'owner' ? NAME : `${NAME}-${person}`;
    const disk = new Disk(await Disk.reach(factory, name), factory, shelf, name);
    await disk.openDoor();
    // Without room for them they stay where they are, and the app opens all the same.
    await disk.takeLate().catch((error: unknown) => fault('Left for the next time', error));
    return disk;
  }

  /** Without it all goes on as well, but for a page that is left with more than the shelf takes. */
  private async openDoor(): Promise<void> {
    const request = this.factory.open(`${this.name}-${LATE}`, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(LATE); };
    this.door = await done(request).catch(() => null);
    if (this.door) this.door.onclose = () => void this.openDoor();
  }

  private static reach(factory: IDBFactory, name: string): Promise<IDBDatabase> {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
      const { result: db } = request;
      db.createObjectStore('meta');
      db.createObjectStore('records');
      db.createObjectStore('pending', { keyPath: 'tx.id' });
      db.createObjectStore('bodies', { keyPath: 'body' });
      db.createObjectStore('updates', { autoIncrement: true }).createIndex('body', 'body');
    };
    return done(request);
  }

  /** A browser may take the database away under a page, as Safari does to one in the background. */
  private mind(): void {
    this.db.onclose = () => { void this.reopen().catch(() => undefined); };
  }
  private async reopen(): Promise<void> {
    const next = await Disk.reach(this.factory, this.name);
    this.db.onclose = null;
    this.db.close();
    this.db = next;
    this.mind();
  }

  /** Whether something written here is only in this page's memory. */
  get trouble(): boolean { return this.waiting.length > 0; }

  /** Whether something written here has yet to reach the disk. */
  get writing(): boolean { return this.onWay > 0; }
  private counted(work: Promise<void>): Promise<void> {
    this.stay();
    if (++this.onWay === 1) this.onWriting();
    return work.finally(() => { if (--this.onWay === 0) this.onWriting(); });
  }

  /**
   * Asks not to be cleared when space runs short: what was just written may exist only here. Firefox puts the question
   * to the person, who should have done something by then that it can be about.
   */
  private stay(): void {
    if (this.stays) return;
    this.stays = true;
    void navigator.storage?.persist?.().catch(() => undefined);
  }

  /** All that is not sure to be on the disk. */
  private going = new Set<Promise<void>>();
  private write(stores: StoreName[], work: (tx: IDBTransaction) => void, durability: IDBTransactionDurability = 'default'): Promise<void> {
    const it = this.put(stores, work, durability).finally(() => this.going.delete(it));
    this.going.add(it);
    return it;
  }
  private async put(stores: StoreName[], work: (tx: IDBTransaction) => void, durability: IDBTransactionDurability): Promise<void> {
    const go = async () => {
      const tx = this.db.transaction(stores, 'readwrite', { durability });
      try {
        work(tx);
      } catch (error) {
        try { tx.abort(); } catch { /* It is over already. */ }
        throw error;
      }
      await finished(tx);
    };
    // Behind those that wait, so that the order stays.
    if (!this.waiting.length) {
      try { return await go(); } catch (error) { fault('Not kept in this browser yet', error); }
    }
    await new Promise<void>((resolve) => {
      this.waiting.push(() => go().then(resolve));
      if (this.waiting.length === 1) this.onTrouble();
      this.again ??= setTimeout(() => void this.catchUp(), AGAIN_MS);
    });
  }

  private async catchUp(): Promise<void> {
    try {
      while (this.waiting.length) {
        await this.waiting[0]!();
        this.waiting.shift();
      }
      this.again = undefined;
      this.onTrouble();
    } catch {
      // The connection itself may be what is broken.
      await this.reopen().catch(() => undefined);
      this.again = setTimeout(() => void this.catchUp(), AGAIN_MS);
    }
  }

  /**
   * For what the shelf has no room for on the way out. A place of its own: what is asked for while something else is
   * under way in the same one has to wait for that, and a page that goes takes all that waits along.
   */
  private door: IDBDatabase | null = null;
  /** Typed or chosen, and not on the disk yet. */
  private late = new Map<string, (LateText & { all?: () => Uint8Array }) | LateChange>();
  private putLate = new Set<string>();
  private lateCount = 0;
  private readonly page = crypto.randomUUID();
  /** They come back in the order of these. */
  private lateKey = (): string => `${Date.now()} ${String(this.lateCount += 1).padStart(9, '0')} ${this.page}`;
  /** Shown again, as a page can be after it was left, it has got through itself. */
  private gotThrough(key: string): void {
    this.late.delete(key);
    if (this.putLate.delete(key)) void this.dropLate([key]).catch(() => undefined);
  }
  /**
   * The page is about to go. A change to a text reads before it writes, any other waits for what is being written down
   * of the library, and whoever is gone hears no answer. So what has not got through goes on the shelf, `localStorage`,
   * where it lies before the next line of this runs. A database takes nothing more in from a page that is left: Safari
   * never, Chrome now and then.
   */
  leave(): void {
    const late = [...this.late].filter(([key]) => !this.putLate.has(key));
    const said = new Set<string>();
    const over: [string, Late][] = [];
    for (const [key, one] of late) {
      let row: Late;
      if ('entry' in one) row = one;
      else {
        const { all, ...change } = one;
        // All of it once, with the first change to it.
        const whole = said.has(change.body) ? undefined : all?.();
        said.add(change.body);
        row = { ...change, born: this.born.get(change.body), ...(whole ? { whole } : {}) };
      }
      if (this.shelve(key, row)) this.putLate.add(key); else over.push([key, row]);
    }
    if (!over.length || !this.door) return;
    try {
      const tx = this.door.transaction(LATE, 'readwrite');
      for (const [key, row] of over) { tx.objectStore(LATE).put(row, key); this.putLate.add(key); }
      tx.commit();
    } catch (error) { fault('Not put by on the way out', error); }
  }
  /** Whether it had room for it. */
  private shelve(key: string, row: Late): boolean {
    if (!this.shelf) return false;
    try { this.shelf.setItem(`${this.name}-${LATE} ${key}`, pack(row)); return true; } catch { return false; }
  }
  private shelved(): [string, Late][] {
    const start = `${this.name}-${LATE} `;
    const names = Array.from({ length: this.shelf?.length ?? 0 }, (_, at) => this.shelf!.key(at) ?? '').filter((name) => name.startsWith(start));
    return names.flatMap((name): [string, Late][] => {
      const kept = this.shelf!.getItem(name);
      try { return kept ? [[name.slice(start.length), unpack(kept)]] : []; } catch { return []; }
    });
  }
  /** These, or all. */
  private async dropLate(keys?: string[]): Promise<void> {
    for (const key of keys ?? this.shelved().map(([one]) => one)) this.shelf?.removeItem(`${this.name}-${LATE} ${key}`);
    if (!this.door) return;
    const tx = this.door.transaction(LATE, 'readwrite');
    if (keys) for (const key of keys) tx.objectStore(LATE).delete(key); else tx.objectStore(LATE).clear();
    tx.commit();
    await finished(tx);
  }
  /** Puts what a page left on its way out where it belongs. It may have got there after all: once more changes nothing. */
  async takeLate(): Promise<void> {
    const store = this.door?.transaction(LATE).objectStore(LATE);
    const [names, big] = store ? await Promise.all([done(store.getAllKeys()) as Promise<string[]>, done(store.getAll()) as Promise<Late[]>]) : [[], []];
    const all = [...this.shelved(), ...names.map((name, at): [string, Late] => [name, big[at]!])].sort(([a], [b]) => (a < b ? -1 : 1));
    if (!all.length) return;
    const [keys, rows] = [all.map(([key]) => key), all.map(([, row]) => row)];
    const tx = this.db.transaction(['bodies', 'updates', 'pending', 'records', 'meta'], 'readwrite');
    const [bodies, updates, pending] = [tx.objectStore('bodies'), tx.objectStore('updates'), tx.objectStore('pending')];
    const [known, made, waits] = [tx.objectStore('meta').get('there'), tx.objectStore('records').getAllKeys(), pending.getAll()];
    // The last to be asked, so the others have been answered.
    waits.onsuccess = () => {
      const last = new Map((waits.result as PendingTx[]).map((entry) => [changeOf(entry.tx.id), entry.tx.id]));
      for (const { entry } of rows.filter((row) => 'entry' in row)) {
        const { id, op, model, record } = entry.tx;
        // It went out by the line after all, and is in the records.
        if (isThere(known.result as There | undefined, id) || (op === 'create' && made.result.includes(`${model}/${record}`))) continue;
        const change = changeOf(id);
        const other = last.get(change);
        // Its writer may have gone on with it since.
        if (other !== undefined && partOf(other) >= partOf(id)) continue;
        if (other !== undefined) pending.delete(other);
        pending.put(entry);
        last.set(change, id);
      }
    };
    for (const { body, open, at, data, born, whole } of rows.filter((row) => 'body' in row)) {
      const there = bodies.get(body);
      there.onsuccess = () => {
        const has: BodyMeta = there.result ? readMeta(there.result as BodyMeta) : { body, rev: 0, open: {}, born: crypto.randomUUID() };
        const news = Object.entries(open).filter(([tab, number]) => number > (has.open[tab] ?? 0));
        bodies.put({ ...has, open: { ...has.open, ...Object.fromEntries(news) }, ...(at && at > (has.at ?? '') ? { at } : {}) });
        updates.add({ body, data: there.result && has.born === born ? data : whole ?? data });
      };
    }
    await finished(tx);
    await this.dropLate(keys);
  }

  /** Browsers let a change rest in memory for a while. After a pause in the writing it goes to the disk itself. */
  private makeSure(): void {
    if (this.sure !== undefined) return;
    this.sure = setTimeout(() => {
      this.sure = undefined;
      void this.write(['meta'], (tx) => { tx.objectStore('meta').put(Date.now(), 'sure'); tx.commit(); }, 'strict');
    }, SURE_MS);
  }

  get<T>(key: string): Promise<T | undefined> {
    return done(this.db.transaction('meta').objectStore('meta').get(key)) as Promise<T | undefined>;
  }

  set(key: string, value: unknown): Promise<void> {
    return this.write(['meta'], (tx) => { tx.objectStore('meta').put(value, key); tx.commit(); });
  }

  /** Only said once all of it is there, if it `holds` then. */
  async saveWhole(whole: Whole, holds: () => boolean): Promise<void> {
    await Promise.all(this.going);
    if (holds()) await this.set('whole', whole);
  }

  /** The records, how far they are, and what waits to be sent: as they were at one moment, or a page that opens could take a change for one that its records have. */
  async records(): Promise<{ records: Snapshot[]; pending: PendingTx[]; sync: number; there: There }> {
    const tx = this.db.transaction(['records', 'pending', 'meta']);
    const meta = tx.objectStore('meta');
    const [records, pending, sync, there] = await Promise.all([
      done(tx.objectStore('records').getAll()) as Promise<Snapshot[]>, done(tx.objectStore('pending').getAll()) as Promise<PendingTx[]>,
      done(meta.get('sync')) as Promise<number | undefined>, done(meta.get('there')) as Promise<There | undefined>,
    ]);
    return { records, pending: pending.sort(inTurn), sync: sync ?? 0, there: there ?? new Map() };
  }

  /**
   * Records and the number they are true as of, together or not at all. `onward` fits what waits here to them, where
   * they have an earlier part of it. `over`: what waited here and is in them now. Dropped by itself, a page that closes
   * just then would open again as if it had never been made. `there`: how far that got, for a page that opens later. What
   * its writer goes on with may be written here only after this, and these records have the first part of it already.
   */
  saveRecords(sync: number, put: Snapshot[], gone: string[], { all = false, over = [], onward, there = new Map() }: { all?: boolean; over?: string[]; onward?: (entry: PendingTx) => PendingTx; there?: There } = {}): Promise<void> {
    return this.write(['records', 'meta', 'pending'], (tx) => {
      const records = tx.objectStore('records');
      if (all) records.clear();
      for (const snapshot of put) records.put(snapshot, `${snapshot.model}/${snapshot.record.id}`);
      for (const key of gone) records.delete(key);
      tx.objectStore('meta').put(sync, 'sync');
      const pending = tx.objectStore('pending');
      for (const id of over) pending.delete(id);
      if (there.size) {
        const meta = tx.objectStore('meta');
        const known = meta.get('there');
        known.onsuccess = () => meta.put(furthest(known.result as There | undefined, there), 'there');
        // Written by a tab that is gone, or has yet to hear of it: a page that opens would put it on top of itself.
        const names = pending.getAllKeys();
        names.onsuccess = () => { for (const id of names.result as string[]) if (isThere(there, id)) pending.delete(id); };
      }
      if (!onward) return;
      const waits = pending.getAll();
      waits.onsuccess = () => {
        for (const entry of waits.result as PendingTx[]) {
          const next = onward(entry);
          if (next !== entry) pending.put(next);
        }
      };
    });
  }

  /** Another tab's may be among them; the server takes each once. */
  async pending(): Promise<PendingTx[]> {
    const entries = await done(this.db.transaction('pending').objectStore('pending').getAll()) as PendingTx[];
    return entries.sort(inTurn);
  }

  savePending(entry: PendingTx, inPlaceOf?: string): Promise<void> {
    this.makeSure();
    const late = this.lateKey();
    this.late.set(late, { entry });
    const written = this.write(['pending'], (tx) => {
      const pending = tx.objectStore('pending');
      if (inPlaceOf) pending.delete(inPlaceOf);
      pending.put(entry);
      // Not left to the browser, which waits for a word from this page first: a page that is left has none to say.
      tx.commit();
    });
    void written.then(() => this.gotThrough(late));
    return this.counted(written);
  }

  dropPending(id: string): Promise<void> {
    return this.write(['pending'], (tx) => { tx.objectStore('pending').delete(id); });
  }

  async bodies(): Promise<BodyMeta[]> {
    return (await done(this.db.transaction('bodies').objectStore('bodies').getAll()) as BodyMeta[]).map(readMeta);
  }

  /** Which of each text has in it all that this tab knows to be there. Another tab may have let go of that one, and begun another with less. */
  private born = new Map<string, string | undefined>();
  /** Said of what this tab has read and has nothing to add to. */
  trust({ body, born }: BodyMeta): void { this.born.set(body, born); }
  isTrusted = ({ body, born }: BodyMeta): boolean => this.born.get(body) === born;

  /**
   * Puts by a change to a text and what is now known of it. `open` adds to what
   * waits for the server, `sent` strikes out what has reached it. A text may have been let go with its post, by
   * whichever tab: what came after would be no use without the rest, so then it is the `whole` that goes in.
   * Without that it is not said to be as far as `rev`, and the answer is false.
   */
  saveBody(body: string, { rev = 0, open, at, before, sent, update, whole, keep }: { rev?: number; open?: Record<string, number>; at?: string; before?: Uint8Array | null; sent?: Record<string, number>; update?: Uint8Array; whole?: () => Uint8Array; keep?: Keep }): Promise<boolean> {
    if (update) this.makeSure();
    let has = true;
    const late = open && update ? this.lateKey() : null;
    if (late) this.late.set(late, { body, open: open!, at, data: update!, ...(whole ? { all: whole } : {}) });
    const written = this.write(keep ? ['bodies', 'updates', 'meta'] : ['bodies', 'updates'], (tx) => {
      const bodies = tx.objectStore('bodies');
      const there = bodies.get(body);
      there.onsuccess = () => {
        const { before: had, ...meta }: BodyMeta = there.result ? readMeta(there.result as BodyMeta) : { body, rev: 0, open: {}, born: crypto.randomUUID() };
        const all = there.result && this.isTrusted(meta) ? undefined : whole?.();
        has = Boolean(all) || (Boolean(there.result) && this.isTrusted(meta));
        if (has) this.trust(meta);
        const stood = before === undefined ? had : before;
        bodies.put({ ...meta, rev: has ? Math.max(meta.rev, rev) : rev ? 0 : meta.rev, open: strike({ ...meta.open, ...open }, sent), ...(at ? { at } : {}), ...(stood ? { before: stood } : {}) });
        const data = all ?? update;
        if (data) tx.objectStore('updates').add({ body, data });
      };
      if (keep) tx.objectStore('meta').put(keep, `${KEEP}${keep.id}`);
      tx.addEventListener('abort', () => this.born.delete(body));
    });
    if (late) void written.then(() => this.gotThrough(late));
    return (open ? this.counted(written) : written).then(() => has);
  }

  /** Many texts at once that were not here before. Where another tab has put one by meanwhile, this is one more change to it. */
  saveTexts(texts: Packed[]): Promise<void> {
    this.makeSure();
    return this.write(['bodies', 'updates'], (tx) => {
      const [bodies, updates] = [tx.objectStore('bodies'), tx.objectStore('updates')];
      for (const { body, rev, state } of texts) {
        const there = bodies.get(body);
        there.onsuccess = () => {
          const meta: BodyMeta = there.result ? readMeta(there.result as BodyMeta) : { body, rev: 0, open: {}, born: crypto.randomUUID() };
          this.trust(meta);
          bodies.put({ ...meta, rev: Math.max(meta.rev, rev) });
          updates.add({ body, data: state });
        };
      }
      tx.addEventListener('abort', () => { for (const { body } of texts) this.born.delete(body); });
    });
  }

  /** The revisions known here are of a past the server does not share. */
  doubtBodies(): Promise<void> {
    return this.write(['bodies'], (tx) => {
      const cursor = tx.objectStore('bodies').openCursor();
      cursor.onsuccess = () => {
        if (!cursor.result) return;
        cursor.result.update({ ...readMeta(cursor.result.value as BodyMeta), rev: 0 });
        cursor.result.continue();
      };
    });
  }

  /** A text and how it stands, both as of one moment. */
  async text(body: string): Promise<{ meta: BodyMeta | null; updates: Uint8Array[]; keys: IDBValidKey[] }> {
    const tx = this.db.transaction(['bodies', 'updates']);
    const [meta, keys, rows] = await Promise.all([
      done(tx.objectStore('bodies').get(body)) as Promise<BodyMeta | undefined>,
      done(tx.objectStore('updates').index('body').getAllKeys(body)),
      done(tx.objectStore('updates').index('body').getAll(body)) as Promise<{ data: Uint8Array }[]>,
    ]);
    return { meta: meta ? readMeta(meta) : null, updates: rows.map(({ data }) => data), keys };
  }

  keeps(): Promise<Keep[]> {
    return done(this.db.transaction('meta').objectStore('meta').getAll(IDBKeyRange.bound(KEEP, `${KEEP}\uffff`))) as Promise<Keep[]>;
  }
  dropKeep(id: string): Promise<void> { return this.write(['meta'], (tx) => { tx.objectStore('meta').delete(`${KEEP}${id}`); }); }

  async updates(body: string): Promise<Uint8Array[]> {
    const rows = await done(this.db.transaction('updates').objectStore('updates').index('body').getAll(body)) as { data: Uint8Array }[];
    return rows.map((row) => row.data);
  }

  /**
   * Swaps many small changes of a text for one. Only those that were read: in
   * one, what was thrown out unseen no longer shows, and another tab's newer
   * change has not been looked at yet.
   */
  fold(body: string, keys: IDBValidKey[], merge: (updates: Uint8Array[]) => Uint8Array): Promise<void> {
    return this.write(['updates'], (tx) => {
      const updates = tx.objectStore('updates');
      const rows = keys.map((key) => updates.get(key) as IDBRequest<{ data: Uint8Array } | undefined>);
      if (rows.length) rows.at(-1)!.onsuccess = () => {
        // Folded by another tab meanwhile.
        if (rows.some(({ result }) => !result)) return;
        let data: Uint8Array;
        // With a damaged one among them they stay as they are.
        try { data = merge(rows.map(({ result }) => result!.data)); } catch { return; }
        for (const key of keys) updates.delete(key);
        updates.add({ body, data });
      };
    });
  }

  /** Lets a text go, unless a tab still has something in it to send, other than what was `sent`. */
  dropBody(body: string, sent: Record<string, number> = {}): Promise<void> {
    return this.write(['bodies', 'updates'], (tx) => {
      const bodies = tx.objectStore('bodies');
      const there = bodies.get(body);
      there.onsuccess = () => {
        const meta = there.result && readMeta(there.result as BodyMeta);
        const open = strike(meta?.open ?? {}, sent);
        if (Object.keys(open).length) {
          bodies.put({ ...meta, open });
          return;
        }
        bodies.delete(body);
        const cursor = tx.objectStore('updates').index('body').openCursor(body);
        cursor.onsuccess = () => {
          cursor.result?.delete();
          cursor.result?.continue();
        };
      };
    });
  }

  /** Makes room for another library, or for the same as an earlier version has it. What was there goes aside in the same stroke, or stays. `blocks`: what this page knows. */
  async setAside(db: string, merge: (updates: Uint8Array[]) => Uint8Array, blocks: number): Promise<void> {
    await this.write([...STORES], (tx) => {
      const [meta, records, pending, updates] = (['meta', 'records', 'pending', 'updates'] as const).map((name) => tx.objectStore(name)) as [IDBObjectStore, IDBObjectStore, IDBObjectStore, IDBObjectStore];
      // The texts come last: by then all the others are there.
      const [before, had, waits, now, known, shut, texts] = [meta.get(ASIDE), records.getAll(), pending.getAll(), meta.get('db'), meta.get('blocks'), meta.get(SHUT), updates.getAll()];
      texts.onsuccess = () => {
        // Another tab was here first.
        if (now.result && now.result !== db) return;
        const needs = Number(known.result) || 0;
        const each = Map.groupBy(texts.result as { body: string; data: Uint8Array }[], ({ body }) => body);
        const put: Aside = {
          ...(needs > blocks && { blocks: needs }), db, at: new Date().toISOString(), records: had.result as Snapshot[], pending: waits.result as PendingTx[],
          texts: [...each].flatMap(([body, rows]) => {
            // One damaged change must not hold up all the rest.
            try { return [{ body, data: rows.length === 1 ? rows[0]!.data : merge(rows.map(({ data }) => data)) }]; } catch { return rows; }
          }),
        };
        const all = (before.result as Aside[] | undefined) ?? [];
        for (const store of STORES) tx.objectStore(store).clear();
        if (put.texts.length || put.pending.length) all.push(put);
        if (all.length) meta.put(all, ASIDE);
        meta.put(blocks, 'blocks');
        // Not of the library: its writer has yet to take it back.
        if (shut.result) meta.put(shut.result, SHUT);
      };
    });
  }
  asides = async (): Promise<Aside[]> => (await this.get<Aside[]>(ASIDE)) ?? [];
  /** Those that a page which knows `blocks` can take back. The others wait for a later version. */
  dropAsides = (known: number): Promise<void> => this.write(['meta'], (tx) => {
    const meta = tx.objectStore('meta');
    const all = meta.get(ASIDE);
    all.onsuccess = () => {
      const rest = ((all.result as Aside[] | undefined) ?? []).filter(({ blocks = 0 }) => blocks > known);
      if (rest.length) meta.put(rest, ASIDE); else meta.delete(ASIDE);
    };
  });

  /** Takes texts nobody here may write in any more out of the library. Those with something unsent go aside in the same stroke. */
  putAway(texts: { body: string; title: string; keeps: Keep[] }[], merge: (updates: Uint8Array[]) => Uint8Array): Promise<void> {
    return this.write(['bodies', 'updates', 'meta'], (tx) => {
      const [meta, bodies, updates] = (['meta', 'bodies', 'updates'] as const).map((name) => tx.objectStore(name)) as [IDBObjectStore, IDBObjectStore, IDBObjectStore];
      const shut: Shut[] = [];
      for (const { body, title, keeps } of texts) {
        for (const { id, data } of keeps) {
          shut.push({ body, title, at: new Date().toISOString(), data });
          meta.delete(`${KEEP}${id}`);
        }
        const [there, rows, keys] = [bodies.get(body), updates.index('body').getAll(body), updates.index('body').getAllKeys(body)];
        keys.onsuccess = () => {
          const data = (rows.result as { data: Uint8Array }[]).map((row) => row.data);
          if (data.length && there.result && isDirty(readMeta(there.result as BodyMeta))) shut.push({ body, title, at: new Date().toISOString(), data: merge(data) });
          for (const key of keys.result) updates.delete(key);
          bodies.delete(body);
        };
      }
      const before = meta.get(SHUT);
      before.onsuccess = () => { if (shut.length) meta.put([...(before.result as Shut[] | undefined ?? []), ...shut], SHUT); };
    });
  }
  /** Words that were in no text, such as a title. */
  putBeside(words: Shut): Promise<void> {
    return this.write(['meta'], (tx) => {
      const meta = tx.objectStore('meta');
      const before = meta.get(SHUT);
      before.onsuccess = () => { meta.put([...(before.result as Shut[] | undefined ?? []), words], SHUT); };
    });
  }
  shut = async (): Promise<Shut[]> => (await this.get<Shut[]>(SHUT)) ?? [];
  dropShut = (): Promise<void> => this.write(['meta'], (tx) => { tx.objectStore('meta').delete(SHUT); });

  /** Signing out leaves nothing behind. */
  async clear(): Promise<void> {
    this.late.clear();
    await this.dropLate().catch(() => undefined);
    await this.write([...STORES], (tx) => { for (const store of STORES) tx.objectStore(store).clear(); });
  }
}
