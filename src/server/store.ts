// The records and the texts, and the log every browser catches up from.

import * as Y from 'yjs';

import { below, ID, isBody, isField, isPerson, isWritable, MAIN, NEW, NEW_REMARK, NEW_SETTINGS, NEW_SPACE, OWNER, postOfBody, readFields, SETTINGS, TX, type ModelName, type Models, type Post, type Remark, type Settings, type Space } from '../shared/model.ts';
import { bring, holds, pick } from '../shared/merge.ts';
import { givenName, nameTaken } from '../shared/spaces.ts';
import type { Op, Snapshot, SyncAction, Tx } from '../shared/protocol.ts';
import { overruledBy, takesAway } from '../shared/text/lost.ts';
import type { Database } from './db.ts';

type Fields = Record<string, unknown>;

/** Loose updates of one text before they are folded into a single state. */
const FOLD_AFTER = 200;
/** The latest stay loose: somebody publishing may be a few letters behind whoever writes. */
const STAY_LOOSE = 50;
/** How many texts are held ready. */
const OPEN = 4;
const plainly = (name: string) => name.normalize('NFKC').trim().toLowerCase();
/** One writer's changes this close together are one version. */
const VERSION_EVERY_MS = 10 * 60_000;
/** Two that chose this close together did so at once, whatever their clocks say. */
const AT_ONCE_MS = 5000;
/** After this long without a letter, a sentence is taken for finished. */
const PAUSE_MS = 20_000;
/** Fields that take a while to write. */
const WRITTEN = /title|excerpt|seo|Alt|Caption/iu;

interface Row { model: ModelName; id: string; fields: string; created_at: string; updated_at: string }
interface LogRow { sync: number; tx: string | null; model: ModelName; record: string; op: Op; fields: string; by: string }

const toRecord = (row: Row): Fields & { id: string } => ({
  ...NEW[row.model], ...(JSON.parse(row.fields) as Fields), id: row.id, createdAt: row.created_at, updatedAt: row.updated_at,
});
const LOGGED = 'sync, tx, model, record, op, fields, by';
const toAction = ({ sync, tx, model, record, op, fields, by }: LogRow): SyncAction => ({ sync, tx, model, record, op, set: JSON.parse(fields) as Fields, by });
/** How often its writer had gone on with a change before it was sent. */
const partOf = (id: string) => Number(id.split('.')[1] ?? 0);

export interface VersionInfo { id: number; title: string; before: string; at: string }
export class Store {
  private listeners = new Set<(actions: SyncAction[]) => void>();
  private bodyListeners = new Set<(change: { body: string; rev: number; by: string; data: Uint8Array; from: unknown }) => void>();

  constructor(readonly db: Database, private now: () => Date = () => new Date()) {
    this.began = { sync: this.last(), rev: this.lastRev() };
    if (!this.get('settings', SETTINGS)) this.add('settings', SETTINGS, { ...NEW_SETTINGS });
    if (!this.get('space', MAIN)) this.add('space', MAIN, { ...NEW_SPACE, kind: 'site' });
    this.nameSpaces();
  }

  /** Two could go by one name once, or by none. */
  private nameSpaces(): void {
    const settled: Space[] = [this.get('space', MAIN)!];
    for (const space of this.list('space').filter(({ id }) => id !== MAIN).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const name = givenName(space, this.settings.languages[0]!, settled);
      if (name !== space.name) this.set('space', space.id, { name });
      settled.push({ ...space, name });
    }
  }

  // --- Being put back ----------------------------------------------------------

  /** This life of the server, written down when the first page asks. */
  get run(): string { return this.begun ??= this.begin(); }
  private begun: string | null = null;
  private began: { sync: number; rev: number };
  private begin(): string {
    const id = crypto.randomUUID();
    this.db.query('INSERT INTO runs (id, sync, rev) VALUES (?, ?, ?)').run(id, this.began.sync, this.began.rev);
    return id;
  }

  /** Whether a page has seen changes that this copy of the library never made. */
  strayed({ run, sync, rev = 0 }: { run?: string; sync: number; rev?: number }): boolean {
    if (sync > this.last()) return true;
    if (!run || run === this.run) return false;
    const then = this.db.query<{ n: number }, [string]>('SELECT n FROM runs WHERE id = ?').get(run);
    if (!then) return true;
    const end = this.db.query<{ sync: number; rev: number }, [number]>('SELECT sync, rev FROM runs WHERE n > ? ORDER BY n LIMIT 1').get(then.n);
    return end !== null && (sync > end.sync || rev > end.rev);
  }

  /** Everything that was ever deleted here. */
  gone(): string[] {
    return this.db.query<{ record: string }, []>("SELECT DISTINCT record FROM log WHERE op = 'delete'").all().map(({ record }) => record);
  }

  private lastRev(): number {
    return this.db.query<{ rev: number | null }, []>('SELECT MAX(rev) AS rev FROM (SELECT rev FROM bodies UNION ALL SELECT rev FROM body_updates)').get()?.rev ?? 0;
  }

  onActions(listen: (actions: SyncAction[]) => void): void { this.listeners.add(listen); }
  onBody(listen: (change: { body: string; rev: number; by: string; data: Uint8Array; from: unknown }) => void): void { this.bodyListeners.add(listen); }

  // --- Records ---------------------------------------------------------------

  get settings(): Settings {
    return this.get('settings', SETTINGS)!;
  }

  /** Tells one library from another at the same address. */
  get id(): string {
    return this.db.query<{ id: string }, []>('SELECT id FROM about').get()!.id;
  }

  last(): number {
    return this.db.query<{ sync: number | null }, []>('SELECT MAX(sync) AS sync FROM log').get()?.sync ?? 0;
  }

  all(): Snapshot[] {
    return this.db.query<Row, []>('SELECT * FROM records').all().map((row) => ({ model: row.model, record: toRecord(row) }));
  }

  list<M extends ModelName>(model: M): Models[M][] {
    return this.db.query<Row, [string]>('SELECT * FROM records WHERE model = ?').all(model).map((row) => toRecord(row) as unknown as Models[M]);
  }

  get<M extends ModelName>(model: M, id: string): Models[M] | null {
    const row = this.db.query<Row, [string, string]>('SELECT * FROM records WHERE model = ? AND id = ?').get(model, id);
    return row ? (toRecord(row) as unknown as Models[M]) : null;
  }

  /** What a post is there for. One whose space is nowhere to be found stays in. */
  kindOf(post: Pick<Post, 'space'>): Space['kind'] {
    return this.get('space', post.space)?.kind ?? 'notes';
  }

  postsBySlug(slug: string): Post[] {
    return this.db.query<Row, [string]>("SELECT * FROM records WHERE model = 'post' AND fields ->> 'slug' = ?").all(slug)
      .map((row) => toRecord(row) as unknown as Post).filter((post) => this.kindOf(post) === 'site');
  }

  since(sync: number): SyncAction[] {
    return this.db.query<LogRow, [number]>(`SELECT ${LOGGED} FROM log WHERE sync > ? ORDER BY sync`).all(sync).map(toAction);
  }

  private log(op: Op, model: ModelName, record: string, set: Fields, by: string, tx: string | null, was: Fields = {}, sent: Fields = {}): SyncAction {
    const kept = (fields: Fields) => (Object.keys(fields).length ? JSON.stringify(fields) : null);
    const { sync } = this.db.query<{ sync: number }, [string | null, string, string, string, string, string, string | null, string | null]>(
      'INSERT INTO log (tx, model, record, op, fields, by, was, sent) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING sync',
    ).get(tx, model, record, op, JSON.stringify(set), by, kept(was), kept(sent))!;
    return { sync, tx, model, record, op, set, by };
  }

  /** A record as it stood when the log was that long: what whoever last looked then had before them. */
  then<M extends ModelName>(model: M, id: string, sync: number): Models[M] | null {
    const record = this.get(model, id);
    const back = this.db.query<{ was: string }, [number, string, string]>('SELECT was FROM log WHERE sync > ? AND model = ? AND record = ? AND was IS NOT NULL ORDER BY sync DESC').all(sync, model, id);
    return record && back.reduce((later, { was }) => ({ ...later, ...JSON.parse(was) as object }), record);
  }

  /** Who said last what stands in a field, and when. */
  private lastWord(model: ModelName, id: string, field: string): { by: string; at: string | null } | null {
    return this.db.query<{ by: string; at: string | null }, [string, string, string]>("SELECT by, fields ->> 'updatedAt' AS at FROM log WHERE model = ? AND record = ? AND json_type(fields, ?) IS NOT NULL ORDER BY sync DESC LIMIT 1")
      .get(model, id, `$."${field}"`);
  }

  /** An address is one post's within a site. Notes have none to fight over. */
  private slugTaken(model: string, id: string, slug: unknown, space: string): boolean {
    if (typeof slug !== 'string' || slug === '') return false;
    if (model === 'post') return this.kindOf({ space }) === 'site' && this.postsBySlug(slug).some((post) => post.id !== id && post.space === space);
    return this.db.query('SELECT 1 FROM records WHERE model = ? AND fields ->> ? = ? AND id <> ?').get(model, 'slug', slug, id) !== null;
  }
  /** This one, or with a number behind it when somebody was there first. */
  private freeSlug(model: string, id: string, slug: string, space: string): string {
    let next = slug;
    for (let number = 2; this.slugTaken(model, id, next, space); number += 1) next = `${slug.slice(0, 180)}-${number}`;
    return next;
  }

  /** Tags by the ids they go by here: one that two made at once is one. */
  private oneOfEach(tags: string[]): string[] {
    const known = new Set(this.list('tag').map(({ id }) => id));
    return [...new Set(tags.map((tag) => (known.has(tag) ? tag
      : this.db.query<{ one: string | null }, [string]>("SELECT fields ->> 'is' AS one FROM log WHERE model = 'tag' AND record = ? AND op = 'delete' ORDER BY sync DESC LIMIT 1").get(tag)?.one ?? tag)))];
  }

  /** What a change comes to, when others changed the same since its writer looked. */
  private brought(tx: Tx, mine: Fields, record: Fields | null): Pick<ReturnType<typeof bring>, 'set' | 'over'> {
    if (tx.op !== 'update' || !record || typeof tx.was !== 'object' || tx.was === null) return { set: mine, over: {} };
    // Written offline long before what stands here now, it gives way.
    const older = (field: string) => { const { at } = this.lastWord(tx.model, tx.record, field) ?? {}; return Boolean(at) && Date.parse(tx.at) + AT_ONCE_MS < Date.parse(at!); };
    const both = bring(tx.was, mine, record, older);
    // Two that will do can make one that is too long.
    for (let read = readFields(tx.model, both.set); 'bad' in read; read = readFields(tx.model, both.set)) both.set[read.bad] = mine[read.bad];
    return both;
  }

  /** The same change as it came in last, before its writer went on with it. */
  private earlier(id: string): (LogRow & { sent: string | null; part: number }) | null {
    const [change] = id.split('.');
    return this.db.query<LogRow & { sent: string | null }, [string]>(`SELECT ${LOGGED}, sent FROM log WHERE tx = ?1 OR (tx > ?1 || '.' AND tx < ?1 || '/')`).all(change!)
      .map((row) => ({ ...row, part: partOf(row.tx!) })).sort((a, b) => b.part - a.part)[0] ?? null;
  }

  /**
   * Takes a browser's or an agent's change, once however often it is sent.
   * Nothing is refused because somebody else was there first.
   * `all`: it may clear away what others said, as the owner may.
   */
  apply(tx: Tx, by = OWNER, all = by === OWNER): SyncAction | { refused: string } {
    if (!TX.test(tx.id) || !ID.test(tx.record) || !isWritable(tx.model)) return { refused: 'id' };
    if (tx.model === 'settings' && tx.op !== 'update') return { refused: 'op' };
    const known = this.db.query<LogRow, [string]>(`SELECT ${LOGGED} FROM log WHERE tx = ?`).get(tx.id);
    if (known) return toAction(known);
    const before = this.earlier(tx.id);
    // A tab that was behind sent it as it was before its writer went on.
    if (before && before.part > partOf(tx.id)) return { ...toAction(before), tx: tx.id };
    if (before) tx = { ...tx, was: { ...tx.was, ...JSON.parse(before.fields) as Fields, ...JSON.parse(before.sent ?? '{}') as Fields } };
    const read = readFields(tx.model, tx.set);
    if ('bad' in read) return { refused: read.bad };
    if (tx.model === 'post' && read.fields.tags) read.fields.tags = this.oneOfEach(read.fields.tags as string[]);

    // What goes along with it, such as the answers under a remark.
    const along: SyncAction[] = [];
    const done = this.db.transaction((): SyncAction | { refused: string } => {
      const at = this.now().toISOString();
      const record = this.get(tx.model, tx.record);
      const sent = { ...read.fields };
      const { set, over } = this.brought(tx, read.fields, record as Fields | null);
      const trouble = tx.model === 'remark' ? this.remarkTrouble(tx.op, record as Remark | null, set, by, all)
        : tx.model === 'space' ? this.spaceTrouble(tx.op, record as Space | null, set, by)
          : tx.model === 'block' ? this.blockTrouble(tx.op, tx.record, set, by) : null;
      if (trouble) return { refused: trouble };
      if (tx.op === 'create') {
        if (record) return { refused: 'exists' };
        // One without an address is still to get its name.
        const twin = tx.model === 'tag' && set.slug ? this.list('tag').find(({ name }) => plainly(name) === plainly(String(set.name ?? ''))) : undefined;
        if (twin) return this.log('delete', 'tag', tx.record, { is: twin.id }, by, tx.id);
        // The writer's clock, so a post begun offline keeps its own hour.
        const made = Number.isNaN(Date.parse(tx.at)) || Date.parse(tx.at) > Date.parse(at) ? at : new Date(tx.at).toISOString();
        const fields: Fields = { ...NEW[tx.model], ...set, ...(tx.model === 'post' && by !== OWNER ? { madeBy: by } : {}), ...(tx.model === 'remark' ? { by } : {}) };
        if (tx.model === 'post') this.house(tx.record, fields as unknown as Post);
        // Two browsers may both have thought the name was free.
        if (tx.model === 'space') fields.name = givenName(fields as unknown as Space, this.settings.languages[0]!, this.list('space'));
        if (typeof fields.slug === 'string') fields.slug = this.freeSlug(tx.model, tx.record, fields.slug, String(fields.space));
        this.db.query('INSERT INTO records (model, id, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
          .run(tx.model, tx.record, JSON.stringify(fields), made, made);
        return this.log('create', tx.model, tx.record, { ...fields, createdAt: made, updatedAt: made }, by, tx.id);
      }
      if (!record) return { refused: 'gone' };
      if (tx.op === 'delete') {
        const inside = tx.model === 'post' ? below(this.list('post'), tx.record) : [];
        if (tx.model === 'post' && [record as Post, ...inside].some((post) => post.live)) return { refused: 'live' };
        for (const { id } of inside) along.push(...this.drop('post', id, by), this.log('delete', 'post', id, {}, by, null));
        along.push(...this.drop(tx.model, tx.record, by));
        return this.log('delete', tx.model, tx.record, {}, by, tx.id);
      }
      if (tx.model === 'post') {
        const moved = this.move(record as Post, set, by);
        if ('refused' in moved) return moved;
        along.push(...moved.along);
      }
      const space = String(set.space ?? (record as Partial<Post>).space);
      if (typeof set.slug === 'string') set.slug = this.freeSlug(tx.model, tx.record, set.slug, space);
      // Said before the change is, or whose words those were is not to be found any more.
      if (tx.model === 'post') for (const [field, { words, mine }] of Object.entries(over)) along.push(...this.layBeside(tx.record, field, words, mine ? by : this.lastWord('post', tx.record, field)?.by ?? by));
      for (const key of Object.keys(sent)) if (JSON.stringify(sent[key]) === JSON.stringify(set[key])) delete sent[key];
      return this.change(tx.model, tx.record, set, by, tx.id, sent);
    })();
    if ('refused' in done) return done;
    if (tx.model === 'post' && tx.op === 'update' && WRITTEN.test(Object.keys(done.set).join(' '))) this.atWork(tx.record, by);
    this.tell([...along, done]);
    return done;
  }

  /** Takes a record out, and gives back what else went with it. */
  private drop(model: ModelName, id: string, by: string): SyncAction[] {
    if (model === 'post') {
      this.db.query('DELETE FROM agent_edits WHERE post = ?').run(id);
      for (const table of ['bodies', 'body_updates', 'versions', 'seen']) this.db.query(`DELETE FROM ${table} WHERE body = ?1 OR body LIKE ?1 || ':%'`).run(id);
    }
    this.db.query('DELETE FROM records WHERE model = ? AND id = ?').run(model, id);
    if (model === 'space') this.db.query('DELETE FROM sites WHERE space = ?').run(id);
    if (model !== 'post' && model !== 'remark') return [];
    return this.db.query<{ id: string }, [string, string]>("DELETE FROM records WHERE model = 'remark' AND fields ->> ? = ? RETURNING id").all(model === 'post' ? 'post' : 'parent', id)
      .map((remark) => this.log('delete', 'remark', remark.id, {}, by, null));
  }

  // --- Where things are kept -----------------------------------------------------

  private spaceTrouble(op: Op, space: Space | null, set: Fields, by: string): string | null {
    if (op === 'create' && !isPerson(by) && nameTaken({ ...NEW_SPACE, ...set as Partial<Space> }, this.list('space'))) return 'name';
    if (op === 'update' && space && typeof set.name === 'string') {
      if (!set.name.trim() && space.id !== MAIN) return 'nameless';
      if (nameTaken({ ...space, name: set.name }, this.list('space'))) {
        if (!isPerson(by)) return 'name';
        set.name = givenName({ ...space, name: set.name }, this.settings.languages[0]!, this.list('space').filter(({ id }) => id !== space.id));
      }
    }
    // What is in it was put there as one or the other.
    if (op === 'update') return 'kind' in set && space && set.kind !== space.kind ? 'kind' : null;
    if (op !== 'delete' || !space) return null;
    if (space.id === MAIN) return 'main';
    return this.list('post').some((post) => post.space === space.id) ? 'full' : null;
  }

  /** Its name is what texts call it by. */
  private blockTrouble(op: Op, id: string, set: Fields, by: string): string | null {
    if (op === 'create' && !set.name) return 'nameless';
    if (op === 'delete' || !('name' in set)) return null;
    const others = new Set(this.list('block').filter((block) => block.id !== id).map(({ name }) => name));
    if (!others.has(String(set.name))) return null;
    if (!isPerson(by)) return 'name';
    const name = String(set.name).slice(0, 27);
    for (let number = 2; others.has(String(set.name)); number += 1) set.name = `${name}-${number}`;
    return null;
  }

  private canLieUnder(id: string, under: string, space: string): boolean {
    if (!under) return true;
    const above = this.get('post', under);
    return this.kindOf({ space }) === 'notes' && above?.space === space && under !== id && !below(this.list('post'), id).some((post) => post.id === under);
  }

  /** One begun offline is taken in even if the place it was meant for is gone. */
  private house(id: string, post: Post): void {
    if (!this.get('space', post.space)) post.space = MAIN;
    if (!this.canLieUnder(id, post.under, post.space)) post.under = '';
  }

  /** Adds to `set` what a move brings with it, and moves what lies under the post. */
  private move(post: Post, set: Fields, by: string): { refused: string } | { along: SyncAction[] } {
    const space = String(set.space ?? post.space);
    if (space === post.space) return 'under' in set && !this.canLieUnder(post.id, String(set.under), space) ? { refused: 'under' } : { along: [] };
    if (!this.get('space', space)) return { refused: 'space' };
    if (post.live) return { refused: 'live' };
    if (!('under' in set) || !this.canLieUnder(post.id, String(set.under), space)) set.under = '';
    if (this.kindOf({ space }) === 'notes') {
      if (post.asked) set.asked = null;
      return { along: below(this.list('post'), post.id).map(({ id }) => this.change('post', id, { space }, by, null)) };
    }
    // On its way to readers now. What lay under it stays in, one step higher.
    if (post.shared) set.shared = null;
    if (!('slug' in set) && this.slugTaken('post', post.id, post.slug, space)) set.slug = this.freeSlug('post', post.id, post.slug, space);
    return { along: this.list('post').filter(({ under }) => under === post.id).map(({ id }) => this.change('post', id, { under: post.under }, by, null)) };
  }

  /** Where a remark stands and who said it are settled when it is made. */
  private remarkTrouble(op: Op, remark: Remark | null, set: Fields, by: string, all: boolean): string | null {
    if (op === 'create') {
      const { post, body, parent, text } = set as Partial<Remark>;
      if (!text) return 'text';
      if (!post || !this.get('post', post)) return 'gone';
      if (!body || postOfBody(body) !== post) return 'body';
      if (!parent) return null;
      const above = this.get('remark', parent);
      return above?.post === post && above.parent === null ? null : 'parent';
    }
    if (!remark) return null;
    if (op === 'delete') return all || remark.by === by ? null : 'by';
    const strange = Object.keys(set).find((key) => key !== 'text' && key !== 'closed');
    if (strange) return strange;
    if ('text' in set && remark.by !== by) return 'by';
    return 'closed' in set && remark.parent ? 'closed' : null;
  }

  /** Writes fields without asking whether a browser may: the server's own hand. */
  private change(model: ModelName, id: string, set: Fields, by: string, tx: string | null, sent?: Fields): SyncAction {
    const row = this.db.query<Row, [string, string]>('SELECT * FROM records WHERE model = ? AND id = ?').get(model, id)!;
    // The server's own notes on a post are not a change to it.
    const at = by === 'server' ? row.updated_at : this.now().toISOString();
    this.db.query('UPDATE records SET fields = ?, updated_at = ? WHERE model = ? AND id = ?')
      .run(JSON.stringify({ ...(JSON.parse(row.fields) as Fields), ...set }), at, model, id);
    return this.log('update', model, id, { ...set, updatedAt: at }, by, tx, pick(toRecord(row), Object.keys(set).filter((key) => isField(model, key))), sent);
  }

  /** Puts words that gave way in the margin, where a click brings them back. */
  private layBeside(post: string, field: string, words: string, by: string): SyncAction[] {
    if (by === 'server') return [];
    const lang = field.split(':')[1];
    const body = lang ? `${post}:${lang}` : post;
    const open = this.list('remark').filter((remark) => remark.post === post && remark.by === by && remark.wish?.field === field && !remark.closed);
    if (open.some(({ wish }) => holds(wish!.words, words))) return [];
    // Somebody who types on says all of it again.
    return [...open.filter(({ wish }) => holds(words, wish!.words)).map(({ id }) => this.change('remark', id, { closed: 'left' }, by, null)), this.insert('remark', crypto.randomUUID(), { ...NEW_REMARK, by, guest: null, heard: null, post, body, wish: { field, words } }, by)];
  }
  /** The same for an agent. */
  beside(post: string, field: string, words: string, by: string): void {
    this.tell(this.db.transaction(() => this.layBeside(post, field, words, by))());
  }

  set(model: ModelName, id: string, set: Fields, by = 'server'): void {
    this.tell([this.db.transaction(() => this.change(model, id, set, by, null))()]);
  }

  /** For a post brought in from elsewhere: it was last touched there, not now. */
  backdate(id: string, at: string): void {
    this.tell([this.db.transaction(() => {
      this.db.query("UPDATE records SET updated_at = ? WHERE model = 'post' AND id = ?").run(at, id);
      return this.change('post', id, {}, 'server', null);
    })()]);
  }

  add(model: ModelName, id: string, fields: Fields, by = 'server'): void {
    this.tell([this.db.transaction(() => this.insert(model, id, fields, by))()]);
  }
  private insert(model: ModelName, id: string, fields: Fields, by: string): SyncAction {
    const at = this.now().toISOString();
    this.db.query('INSERT INTO records (model, id, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(model, id, JSON.stringify(fields), at, at);
    return this.log('create', model, id, { ...fields, createdAt: at, updatedAt: at }, by, null);
  }

  private tell(actions: SyncAction[]): void {
    for (const listen of this.listeners) listen(actions);
  }

  // --- Who is at it -------------------------------------------------------------

  private hands = new Map<string, Map<string, number>>();
  private atWork(post: string, by: string): void {
    if (by === 'server') return;
    const hands = this.hands.get(post) ?? new Map<string, number>();
    this.hands.delete(post);
    this.hands.set(post, hands.set(by, this.now().getTime()));
    for (const old of [...this.hands.keys()].slice(0, -OPEN)) this.hands.delete(old);
  }
  /** Whether somebody else is in the middle of writing in a post. */
  busy(post: string, but: string): boolean {
    return [...this.hands.get(post) ?? []].some(([by, at]) => by !== but && this.now().getTime() - at < PAUSE_MS);
  }

  // --- Texts -----------------------------------------------------------------

  /** The newest revision of each text. */
  revisions(): Record<string, number> {
    const rows = this.db.query<{ body: string; rev: number }, []>(`
      SELECT body, MAX(rev) AS rev FROM (
        SELECT body, rev FROM bodies UNION ALL SELECT body, rev FROM body_updates
      ) GROUP BY body`).all();
    return Object.fromEntries(rows.map((row) => [row.body, row.rev]));
  }

  /** One text, whole. */
  body(body: string): { rev: number; state: Uint8Array } {
    const base = this.db.query<{ rev: number; state: Uint8Array }, [string]>('SELECT rev, state FROM bodies WHERE body = ?').get(body);
    const loose = this.db.query<{ rev: number; data: Uint8Array }, [string]>('SELECT rev, data FROM body_updates WHERE body = ? ORDER BY rev').all(body);
    const parts = [...(base ? [base.state] : []), ...loose.map((row) => row.data)];
    return {
      rev: loose.at(-1)?.rev ?? base?.rev ?? 0,
      state: parts.length === 1 ? parts[0]! : parts.length ? Y.mergeUpdates(parts) : Y.encodeStateAsUpdate(new Y.Doc()),
    };
  }

  /** One text as it stood at a revision, or null when that cannot be told any more. */
  bodyAt(body: string, rev: number): Uint8Array | null {
    const base = this.db.query<{ rev: number; state: Uint8Array }, [string]>('SELECT rev, state FROM bodies WHERE body = ?').get(body);
    if (base && base.rev > rev) return null;
    const loose = this.db.query<{ data: Uint8Array }, [string, number]>('SELECT data FROM body_updates WHERE body = ? AND rev <= ? ORDER BY rev').all(body, rev);
    const parts = [...(base ? [base.state] : []), ...loose.map(({ data }) => data)];
    return parts.length ? Y.mergeUpdates(parts) : null;
  }

  doc(body: string): Y.Doc {
    return this.docFrom(this.body(body).state);
  }

  docFrom(state: Uint8Array): Y.Doc {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    return doc;
  }

  /** Texts being written in now, so that not every letter has to read the whole of one. */
  private open = new Map<string, { rev: number; doc: Y.Doc }>();

  /**
   * The text with a change in it, and whether that took away words its writer
   * cannot have known of, as when a paragraph is turned into a heading while
   * somebody else goes on in it.
   */
  private bring(body: string, data: Uint8Array): { doc: Y.Doc | null; unseen: boolean } {
    const rev = this.revOf(body);
    const there = this.open.get(body);
    // Taken out first: a change that then does not reach the disk was never made.
    this.open.delete(body);
    const takes = rev > 0 && takesAway(data);
    const doc = there?.rev === rev ? there.doc : takes ? this.doc(body) : null;
    if (!doc) return { doc, unseen: false };
    const work = () => Y.applyUpdate(doc, data);
    if (takes) return { doc, unseen: overruledBy(doc, [data], work).gone };
    work();
    return { doc, unseen: false };
  }

  private revOf(body: string): number {
    return this.db.query<{ rev: number | null }, [string]>('SELECT MAX(rev) AS rev FROM (SELECT rev FROM bodies WHERE body = ?1 UNION ALL SELECT rev FROM body_updates WHERE body = ?1)').get(body)?.rev ?? 0;
  }

  /** Who wrote in a text latest, and when, as far as that was noted. */
  lastHand(body: string): { by: string; at: string } | null {
    return this.db.query<{ by: string; at: string }, [string]>(`
      SELECT by, at FROM (SELECT rev, by, at FROM bodies WHERE body = ?1 UNION ALL SELECT rev, by, at FROM body_updates WHERE body = ?1)
      WHERE at IS NOT NULL ORDER BY at DESC, rev DESC LIMIT 1`).get(body);
  }
  /** Whether something written at `at` is older than what the latest hand in a text wrote. Nothing an agent wrote stands over a person's words. */
  older(body: string, at: string): boolean {
    const last = this.lastHand(body);
    return last !== null && isPerson(last.by) && Date.parse(at) + AT_ONCE_MS < Date.parse(last.at);
  }

  /** Adds a change to a text and passes it on. Null when its post is gone. `at`: when it was written, if that was before now. */
  write(body: string, data: Uint8Array, by = OWNER, from: unknown = null, at = ''): number | null {
    const post = isBody(body) ? this.get('post', postOfBody(body)) : null;
    if (!post) return null;
    // Throws on bytes that are not an update, before they reach the disk.
    Y.decodeUpdate(data);
    let moved: SyncAction | null = null;
    const { doc, unseen } = this.bring(body, data);
    const rev = this.db.transaction(() => {
      const now = this.now();
      if (unseen) this.addVersion(body, post, this.body(body).state, by);
      try { this.keepVersion(body, post, by, now); } catch (error) { console.error('No version kept:', body, error); }
      const written = this.db.query<{ rev: number }, [string, Uint8Array, string | null, string | null]>(
        'INSERT INTO body_updates (body, data, by, at) VALUES (?, ?, ?, ?) RETURNING rev',
      ).get(body, data, by === 'server' ? null : by, by === 'server' ? null : new Date(Math.min(Date.parse(at) || Infinity, now.getTime())).toISOString())!.rev;
      const loose = this.db.query<{ n: number }, [string]>('SELECT COUNT(*) AS n FROM body_updates WHERE body = ?').get(body)!.n;
      // Where one row may only be so large, a text that outgrew it stays in its parts.
      if (loose >= FOLD_AFTER) try { this.fold(body); } catch (error) { console.error('Not folded:', body, error); }
      // The log only hears that the post moved, at most once a minute.
      if (now.getTime() - Date.parse(post.updatedAt) > 60_000) moved = this.change('post', post.id, {}, by, null);
      return written;
    })();
    if (doc) this.open.set(body, { rev, doc });
    this.atWork(post.id, by);
    for (const old of [...this.open.keys()].slice(0, -OPEN)) this.open.delete(old);
    if (moved) this.tell([moved]);
    for (const listen of this.bodyListeners) listen({ body, rev, by, data, from });
    return rev;
  }

  /**
   * The same text said another way, as when markup from an import becomes
   * blocks. Only if nobody wrote in the meantime, and readers who had what was
   * there have what is there now.
   */
  restate(body: string, data: Uint8Array, rev: number): boolean {
    const post = this.get('post', postOfBody(body));
    if (!post || (this.revisions()[body] ?? 0) !== rev) return false;
    const next = this.write(body, data, 'server');
    if (next === null) return false;
    if (post.live?.bodies[body] === rev) this.set('post', post.id, { live: { ...post.live, bodies: { ...post.live.bodies, [body]: next } } });
    return true;
  }

  private fold(body: string): void {
    const { rev } = this.db.query<{ rev: number }, [string, number]>('SELECT rev FROM body_updates WHERE body = ? ORDER BY rev DESC LIMIT 1 OFFSET ?').get(body, STAY_LOOSE)!;
    const state = this.bodyAt(body, rev)!;
    const last = this.lastHand(body);
    // Through a document, which drops what was typed and deleted again.
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    this.db.query('INSERT INTO bodies (body, rev, state, by, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (body) DO UPDATE SET rev = excluded.rev, state = excluded.state, by = excluded.by, at = excluded.at')
      .run(body, rev, Y.encodeStateAsUpdate(doc), last?.by ?? null, last?.at ?? null);
    this.db.query('DELETE FROM body_updates WHERE body = ? AND rev <= ?').run(body, rev);
    doc.destroy();
  }

  /** Before a new spell of writing, or another writer, puts by how the text stood. */
  private keepVersion(body: string, post: Post, by: string, now: Date): void {
    const late = this.db.query<{ at: string; before: string }, [string, string]>(
      'SELECT at, before FROM versions WHERE body = ? AND at > ? ORDER BY id DESC LIMIT 50',
    ).all(body, new Date(now.getTime() - VERSION_EVERY_MS).toISOString());
    // People who write at the same time take turns by the letter, and are one spell each.
    const others = late.findIndex(({ before }) => before !== by && !(isPerson(by) && isPerson(before)));
    if (late.slice(0, others < 0 ? undefined : others).some(({ before }) => before === by)) return;
    const { rev, state } = this.body(body);
    if (!rev) return;
    const lang = body.split(':')[1];
    const title = (lang ? post[`title:${lang}`] : post.title) ?? '';
    this.db.query('INSERT INTO versions (body, title, state, before, at) VALUES (?, ?, ?, ?, ?)').run(body, title, state, by, now.toISOString());
  }

  /**
   * Two sides wrote apart and one threw out what the other was at work on. Both
   * go among the versions, first the one here and then the one given. Asked
   * twice, as after a lost answer, it is done once.
   */
  keepBoth(body: string, state: Uint8Array, by = OWNER): void {
    const post = isBody(body) ? this.get('post', postOfBody(body)) : null;
    if (!post) return;
    Y.decodeUpdate(state);
    this.db.transaction(() => {
      const here = this.body(body);
      if (here.rev) this.addVersion(body, post, here.state, by);
      this.addVersion(body, post, state, 'merge');
    })();
  }

  /** A version, unless one just like it was put by lately. */
  private addVersion(body: string, post: Post, state: Uint8Array, before: string): void {
    const looks = (of: Uint8Array) => { const doc = this.docFrom(of); const seen = Y.snapshot(doc); doc.destroy(); return seen; };
    const it = looks(state);
    const latest = this.db.query<{ state: Uint8Array }, [string]>('SELECT state FROM versions WHERE body = ? ORDER BY id DESC LIMIT 8').all(body);
    if (latest.some((version) => Y.equalSnapshots(looks(version.state), it))) return;
    const lang = body.split(':')[1];
    this.db.query('INSERT INTO versions (body, title, state, before, at) VALUES (?, ?, ?, ?, ?)').run(body, (lang ? post[`title:${lang}`] : post.title) ?? '', state, before, this.now().toISOString());
  }

  versions(body: string): VersionInfo[] {
    return this.db.query<VersionInfo, [string]>('SELECT id, title, before, at FROM versions WHERE body = ? ORDER BY id DESC LIMIT 200').all(body);
  }

  version(id: number): { body: string; state: Uint8Array } | null {
    return this.db.query<{ body: string; state: Uint8Array }, [number]>('SELECT body, state FROM versions WHERE id = ?').get(id);
  }
}
