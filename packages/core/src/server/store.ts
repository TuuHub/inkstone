// The records and the texts, and the log every browser catches up from.

import { deflateRawSync, inflateRawSync } from 'node:zlib';

import * as Y from 'yjs';

import { contains } from '../../../merge/src/index.ts';
import { changeIn, lostIn, overruledBy, takesAway } from '../../../merge/src/yjs.ts';
import { below, hasSteps, ID, isBody, isByHand, isField, isPerson, isWritable, LENT, MAIN, NEW, NEW_REMARK, NEW_SETTINGS, NEW_SPACE, onlyMoves, OWNER, postOfBody, readFields, SETTINGS, TRASH_DAYS, TX, type ModelName, type Models, type Post, type Remark, type Settings, type Space } from '../shared/model.ts';
import { mergeRecord, pick, rebase } from '../shared/merge.ts';
import { givenName, nameTaken } from '../shared/spaces.ts';
import { pastOf, SPELL_MS, type Past } from '../shared/past.ts';
import { blanksFor, followed, rulesOf } from '../shared/templates.ts';
import { changeOf, isOp, partOf, type Op, type Snapshot, type SyncAction, type Thrown, type Tx } from '../shared/protocol.ts';
import { BESIDE, watch, type Database, type Watched } from './db.ts';
import { Heads } from './heads.ts';
import { Kept, Records, type Row } from './held.ts';
import type { Change } from './lines.ts';
import { Mistake } from './mistake.ts';
import { packedIn } from './packed.ts';
import { Away, type Missed } from './missed.ts';

type Fields = Record<string, unknown>;

/** Loose updates of one text before they are folded into a single state. */
const FOLD_AFTER = 200;
/** The latest stay loose: somebody publishing may be a few letters behind whoever writes. */
const STAY_LOOSE = 50;
/** How many texts are held ready. */
const OPEN = 4;
/** A post, and what is said beside it. */
const WITH_POST = "((model = 'post' AND id = ?1) OR (model = 'remark' AND fields ->> 'post' = ?1))";
/**
 * The texts of a post: its own, and that in each other language, `id:lang`. A
 * range, as `;` comes right after `:`. With LIKE an `_` in an id would stand for
 * any letter and a capital for a small one, and at the edge it takes no pattern
 * longer than 50 bytes.
 */
export const TEXTS_OF = "(body = ?1 OR (body > ?1 || ':' AND body < ?1 || ';'))";
const plainly = (name: string) => name.normalize('NFKC').trim().toLowerCase();
/** Once they are this old, versions put by only because time had passed are thinned out to one in so long. */
const FRESH_MS = 24 * 60 * 60_000;
const THINNED_MS = 10 * 60_000;
/** For so long a yes to what an agent did can be taken back. */
const KEPT_MS = 24 * 60 * 60_000;
/** The name of a version is a few words. */
const NAME_LENGTH = 80;
/** Whoever takes out this much at once has a version from just before, however new the last one is. */
const MUCH = 100;
/** Two that chose this close together did so at once, whatever their clocks say. */
const AT_ONCE_MS = 5000;
/** After this long without a letter, a sentence is taken for finished. */
const PAUSE_MS = 20_000;
/** Fields that take a while to write. */
const WRITTEN = /title|excerpt|seo|Alt|Caption/iu;

interface LogRow { sync: number; tx: string | null; model: ModelName; record: string; op: Op; fields: string; by: string; was: string | null; sent: string | null; had: string | null }

const LOGGED = 'sync, tx, model, record, op, fields, by, was, sent, had';
/** What a change came with: what was `sent` where it came to something else, and what its writer `had` before them. */
interface Said { sent?: Fields; had?: Fields }
const fieldsIn = (fields: string | null) => JSON.parse(fields ?? '{}') as Fields;
function toAction({ sync, tx, model, record, op, by, ...row }: LogRow): SyncAction {
  const set = fieldsIn(row.fields);
  if (!tx || op !== 'update') return { sync, tx, model, record, op, set, by };
  const was = { ...fieldsIn(row.was), ...fieldsIn(row.had) };
  return { sync, tx, model, record, op, set, by, made: { was, set: { ...pick(set, Object.keys(was)), ...fieldsIn(row.sent) } } };
}

/** How a space is sorted and whether it has steps, said outright. */
const mannerOf = (space: Space) => ({ sort: isByHand(space) ? 'hand' : 'date', steps: hasSteps(space) });
/** Where a post stays nobody can ask to publish it. */
const settle = ({ asked, due }: Post, goesOut: boolean): Fields => (goesOut ? {} : { ...(asked ? { asked: null } : {}), ...(due ? { due: null } : {}) });

const unpacked = ({ state, packed }: { state: Uint8Array; packed: number | null }) => (packed ? new Uint8Array(inflateRawSync(state)) : state);

/** A deleted post. */
interface Laid extends Omit<Thrown, 'along'> { top: string }

export interface VersionInfo { id: number; title: string; before: string; at: string; wrote: string | null; name: string | null; /** It is how the text is now. */ still: boolean }
export class Store {
  private listeners = new Set<(actions: SyncAction[]) => void>();
  private trashListeners = new Set<() => void>();
  /** What is done now is nobody's to hear. */
  private hush = false;
  private bodyListeners = new Set<(change: Change) => void>();

  readonly db: Watched;
  private records: Records;
  private away: Away;

  constructor(db: Database, private now: () => Date = () => new Date()) {
    this.db = watch(db);
    this.db.onUndone(() => this.loose.clear());
    this.records = new Records(this.db);
    this.heads = new Heads(this.db);
    this.away = new Away(this.db);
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

  /**
   * Goes on with a life that did not end: at the edge the object sleeps while its lines stay open. As another
   * one, it would take what they hear meanwhile for changes that were never made here. Not one that this copy
   * of the library knows nothing of.
   */
  goOn(run: string): void {
    if (this.db.query('SELECT 1 FROM runs WHERE id = ?').get(run)) this.begun ??= run;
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

  /** The last there ever was, also when its text went for good with its post: a page may still know of it. */
  private lastRev(): number {
    // No text is ever further than this, and there is one row of it.
    const { rev } = this.db.query<{ rev: number }, []>("SELECT seq AS rev FROM sqlite_sequence WHERE name = 'body_updates'").get() ?? {};
    return rev ?? this.db.query<{ rev: number | null }, []>("SELECT MAX(rev) AS rev FROM (SELECT rev FROM bodies UNION ALL SELECT seq FROM sqlite_sequence WHERE name = 'body_updates')").get()?.rev ?? 0;
  }

  onActions(listen: (actions: SyncAction[]) => void): void { this.listeners.add(listen); }
  /** What was deleted and can be had back is not what it was. */
  onTrash(listen: () => void): void { this.trashListeners.add(listen); }
  onBody(listen: (change: Change) => void): void { this.bodyListeners.add(listen); }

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

  // Whoever asks for one is given what all the others are given, so it is not to be written in.

  all(): Snapshot[] { return this.records.all(); }
  list<M extends ModelName>(model: M): Models[M][] { return this.records.list(model); }
  by<M extends ModelName>(model: M, field: keyof Models[M] & string, value: string): readonly Models[M][] { return this.records.by(model, field, value); }
  get<M extends ModelName>(model: M, id: string): Models[M] | null { return this.records.get(model, id); }
  has(model: ModelName, id: string): boolean { return this.records.has(model, id); }
  /** Another number each time that one of these kinds is not what it was. */
  changed(...kinds: Parameters<Records['changed']>): number { return this.records.changed(...kinds); }

  /** What a post is there for. One whose space is nowhere to be found stays in, and so does what is kept to be used again. */
  kindOf(post: Pick<Post, 'space' | 'keptAs'>): Space['kind'] {
    if (post.keptAs) return 'notes';
    return post.space === LENT.site ? 'site' : this.get('space', post.space)?.kind ?? 'notes';
  }

  private isByHand(space: string): boolean {
    return isByHand(this.get('space', space) ?? NEW_SPACE);
  }

  postsBySlug(slug: string): Post[] {
    return this.by('post', 'slug', slug).filter((post) => this.kindOf(post) === 'site');
  }

  since(sync: number): SyncAction[] {
    return this.db.query<LogRow, [number]>(`SELECT ${LOGGED} FROM log WHERE sync > ? ORDER BY sync`).all(sync).map(toAction);
  }
  /** The same where it is not more than so many, or null. */
  fewSince(sync: number, most: number): SyncAction[] | null {
    const rows = this.db.query<LogRow, [number, number]>(`SELECT ${LOGGED} FROM log WHERE sync > ? ORDER BY sync LIMIT ?`).all(sync, most + 1);
    return rows.length > most ? null : rows.map(toAction);
  }
  /** What came of all that happened since, for whoever was away. */
  missed(sync: number): Missed { return this.away.since(sync); }
  /** Some of what happened, by its numbers. */
  acted(numbers: readonly number[]): SyncAction[] {
    if (!numbers.length) return [];
    return this.db.query<LogRow, [string]>(`SELECT ${LOGGED} FROM log WHERE sync IN (SELECT value FROM json_each(?)) ORDER BY sync`).all(JSON.stringify(numbers)).map(toAction);
  }

  private log(op: Op, model: ModelName, record: string, set: Fields, by: string, tx: string | null, was: Fields = {}, { sent = {}, had = {} }: Said = {}): SyncAction {
    const kept = (fields: Fields) => (Object.keys(fields).length ? JSON.stringify(fields) : null);
    const row = { tx, model, record, op, fields: JSON.stringify(set), by, was: kept(was), sent: kept(sent), had: kept(had) };
    const { sync } = this.db.query<{ sync: number }, [string | null, string, string, string, string, string, string | null, string | null, string | null]>(
      'INSERT INTO log (tx, model, record, op, fields, by, was, sent, had) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING sync',
    ).get(row.tx, row.model, row.record, row.op, row.fields, row.by, row.was, row.sent, row.had)!;
    return toAction({ sync, ...row });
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
  private slugTaken(model: ModelName, id: string, slug: unknown, space: string): boolean {
    if (typeof slug !== 'string' || slug === '') return false;
    if (model === 'post') return this.kindOf({ space }) === 'site' && this.postsBySlug(slug).some((post) => post.id !== id && post.space === space);
    return this.list(model as ModelName).some((one) => one.id !== id && (one as { slug?: string }).slug === slug);
  }
  /** This one, or with a number behind it when somebody was there first. */
  private freeSlug(model: ModelName, id: string, slug: string, space: string, taken: ReadonlySet<string> = new Set()): string {
    let next = slug;
    for (let number = 2; taken.has(next) || this.slugTaken(model, id, next, space); number += 1) next = `${slug.slice(0, 180)}-${number}`;
    return next;
  }
  /** The addresses of several that come to a site together, one after the other. */
  private slugsFor(space: string): (post: Post) => Fields {
    const taken = new Set<string>();
    return ({ id, slug }) => {
      if (!slug) return {};
      const free = this.freeSlug('post', id, slug, space, taken);
      taken.add(free);
      return free === slug ? {} : { slug: free };
    };
  }

  /** Tags by the ids they go by here: one that two made at once is one. */
  private oneOfEach(tags: string[]): string[] {
    const known = new Set(this.list('tag').map(({ id }) => id));
    return [...new Set(tags.map((tag) => (known.has(tag) ? tag
      : this.db.query<{ one: string | null }, [string]>("SELECT fields ->> 'is' AS one FROM log WHERE model = 'tag' AND record = ? AND op = 'delete' ORDER BY sync DESC LIMIT 1").get(tag)?.one ?? tag)))];
  }

  /** What a change comes to, when others changed the same since its writer looked. */
  private brought(tx: Tx, mine: Fields, record: Fields | null): Pick<ReturnType<typeof mergeRecord>, 'set' | 'over'> {
    if (tx.op !== 'update' || !record || typeof tx.was !== 'object' || tx.was === null) return { set: mine, over: {} };
    // Written offline long before what stands here now, it gives way.
    const older = (field: string) => { const { at } = this.lastWord(tx.model, tx.record, field) ?? {}; return Boolean(at) && Date.parse(tx.at) + AT_ONCE_MS < Date.parse(at!); };
    const both = mergeRecord(tx.was, mine, record, older);
    // Two that will do can make one that is too long. Then one of them stands, and the other is not gone.
    for (let read = readFields(tx.model, both.set); 'bad' in read; read = readFields(tx.model, both.set)) {
      const { bad } = read;
      const yields = both.set[bad] !== record[bad] && older(bad);
      const lost = yields ? mine[bad] : record[bad];
      both.set[bad] = yields ? record[bad] : mine[bad];
      if (typeof lost === 'string' && lost.trim() && !contains(String(both.set[bad]), lost)) both.over[bad] = { words: lost, mine: yields };
    }
    return both;
  }

  /** The same change as it came in last, before its writer went on with it. */
  private earlier(id: string): (LogRow & { late: number; part: number }) | null {
    const such = "tx = ?1 OR (tx > ?1 || '.' AND tx < ?1 || '/')";
    return this.db.query<LogRow & { late: number }, [string]>(`SELECT ${LOGGED}, 0 AS late FROM log WHERE ${such}
      UNION ALL SELECT 0, tx, 'post', post, 'update', fields, '', was, sent, had, 1 FROM late WHERE ${such}`).all(changeOf(id))
      .map((row) => ({ ...row, part: partOf(row.tx!) })).sort((a, b) => b.part - a.part)[0] ?? null;
  }

  /**
   * Takes a browser's or an agent's change, once however often it is sent.
   * Nothing is refused because somebody else was there first.
   * `all`: it may clear away what others said, as the owner may.
   */
  apply(tx: Tx, by = OWNER, all = by === OWNER): SyncAction | { refused: string } {
    if (!TX.test(tx.id) || !ID.test(tx.record) || !isWritable(tx.model)) return { refused: 'id' };
    if (!isOp(tx.op) || (tx.model === 'settings' && tx.op !== 'update')) return { refused: 'op' };
    const known = this.db.query<LogRow, [string]>(`SELECT ${LOGGED} FROM log WHERE tx = ?`).get(tx.id);
    if (known) return toAction(known);
    const before = this.earlier(tx.id);
    // It is in what was deleted, and came back with that if that came back.
    if (before?.late && before.part >= partOf(tx.id)) return { refused: 'gone' };
    // A tab that was behind sent it as it was before its writer went on.
    if (before && before.part > partOf(tx.id)) {
      const { made: _, ...later } = toAction(before);
      return { ...later, tx: tx.id };
    }
    const had = tx.was ?? {};
    const made = before && before.part > (tx.from ?? -1) ? toAction(before).made : null;
    if (made) tx = { ...tx, was: rebase(made, had) };
    const read = readFields(tx.model, tx.set);
    if ('bad' in read) return { refused: read.bad };
    if (tx.model === 'post' && read.fields.tags) read.fields.tags = this.oneOfEach(read.fields.tags as string[]);
    const lies = this.lies(tx);
    if (lies !== null) {
      this.whereItLies(lies, () => this.apply(tx, by, all));
      return { refused: 'gone' };
    }

    // What goes along with it, such as the answers under a remark.
    const along: SyncAction[] = [];
    let back = false;
    const done = this.db.transaction((): SyncAction | { refused: string } => {
      const at = this.now().toISOString();
      let mine = read.fields;
      if (tx.op === 'create' && tx.model === 'post' && this.inTrash(tx.record)) {
        // Somebody wrote in it without knowing that it was deleted. It comes back as it was, and what they wrote is a change to that.
        along.push(...this.outOfTrash(tx.record, by));
        const { was = {} } = tx;
        mine = Object.fromEntries(Object.entries(mine).filter(([key, value]) => key !== 'space' && key !== 'under' && JSON.stringify(value) !== JSON.stringify(was[key])));
        tx = { ...tx, op: 'update' };
        back = true;
      }
      const record = this.get(tx.model, tx.record);
      const sent = { ...mine };
      const { set, over } = this.brought(tx, mine, record as Fields | null);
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
        if (tx.model === 'space') Object.assign(fields, { name: givenName(fields as unknown as Space, this.settings.languages[0]!, this.list('space')), ...mannerOf(fields as unknown as Space) });
        if (typeof fields.slug === 'string') fields.slug = this.freeSlug(tx.model, tx.record, fields.slug, String(fields.space));
        this.records.insert({ model: tx.model, id: tx.record, fields: JSON.stringify(fields), created_at: made, updated_at: made });
        return this.log('create', tx.model, tx.record, { ...fields, createdAt: made, updatedAt: made }, by, tx.id);
      }
      if (!record) return { refused: 'gone' };
      if (tx.op === 'delete') {
        const inside = tx.model === 'post' ? below(this.list('post'), tx.record) : [];
        if (tx.model === 'post' && [record as Post, ...inside].some((post) => post.live)) return { refused: 'live' };
        // With nothing in any of it, nobody will want it back.
        const kept = tx.model === 'post' && ![tx.record, ...inside.map(({ id }) => id)].every((id) => this.isBlank(id));
        for (const { id } of inside) along.push(...this.drop('post', id, by, kept ? tx.record : null), this.log('delete', 'post', id, {}, by, null));
        along.push(...this.drop(tx.model, tx.record, by, kept ? tx.record : null));
        return this.log('delete', tx.model, tx.record, {}, by, tx.id);
      }
      if (tx.model === 'post') {
        const moved = this.move(record as Post, set, by);
        if ('refused' in moved) return moved;
        along.push(...moved.along);
      }
      if (tx.model === 'space' && 'kind' in set && set.kind !== (record as Space).kind) {
        // It is sorted, and its steps are said, as they were.
        Object.assign(set, { ...mannerOf(record as Space), ...set });
        along.push(...this.turn(tx.record, set.kind === 'site', by));
      }
      const space = String(set.space ?? (record as Partial<Post>).space);
      if (typeof set.slug === 'string') set.slug = this.freeSlug(tx.model, tx.record, set.slug, space);
      // Said before the change is, or whose words those were is not to be found any more.
      if (tx.model === 'post') for (const [field, { words, mine }] of Object.entries(over)) if (!Array.isArray(set[field])) along.push(...this.layBeside(tx.record, field, words, mine ? by : this.lastWord('post', tx.record, field)?.by ?? by));
      for (const key of Object.keys(sent)) if (JSON.stringify(sent[key]) === JSON.stringify(set[key])) delete sent[key];
      if (tx.model === 'post' && (record as Post).keptAs === 'template') along.push(...this.follow(record as Post, { ...record, ...set } as Post));
      return this.change(tx.model, tx.record, set, by, tx.id, { sent, had: tx.op === 'update' ? had : {} });
    })();
    if ('refused' in done) return done;
    if (tx.model === 'post' && tx.op === 'update' && WRITTEN.test(Object.keys(done.set).join(' '))) this.atWork(tx.record, by);
    this.tell([...along, done]);
    if (back) this.retell(along);
    if (back || (tx.model === 'post' && tx.op === 'delete')) this.sweep(true);
    return done;
  }

  /** Takes a record out, and gives back what else went with it. A post goes to the trash with the one at the `top`, or for good without one. */
  private drop(model: ModelName, id: string, by: string, top: string | null = null): SyncAction[] {
    if (model === 'post') {
      if (top === null) this.wipe(id);
      else this.lay(id, top, by, this.now().toISOString());
    }
    this.records.remove(model, [id]);
    if (model === 'space') for (const table of ['sites', 'listeners']) this.db.query(`DELETE FROM ${table} WHERE space = ?`).run(id);
    if (model !== 'post' && model !== 'remark') return [];
    const said = this.by('remark', model === 'post' ? 'post' : 'parent', id).map((remark) => remark.id);
    this.records.remove('remark', said);
    return said.map((remark) => this.log('delete', 'remark', remark, {}, by, null));
  }

  // --- What was deleted ----------------------------------------------------------

  /** Whether nothing is in it or beside it. */
  private isBlank(id: string): boolean {
    const text = (body: string) => { const doc = this.doc(body); const is = doc.getXmlFragment('default').toString(); doc.destroy(); return is; };
    return !Object.entries(this.get('post', id)!).some(([key, value]) => (WRITTEN.test(key) || key === 'cover' || key === 'shareImage') && value)
      && !this.db.query(`SELECT 1 FROM versions WHERE ${TEXTS_OF}`).get(id)
      && !this.by('remark', 'post', id).length
      && Object.keys(this.newest(id)).every((body) => !text(body).replace(/<\/?paragraph>/gu, ''));
  }

  /** Puts a post into the trash as it stands, with what was said beside it. */
  private lay(id: string, top: string, by: string, at: string): void {
    this.db.query(`INSERT OR REPLACE INTO trash (model, id, fields, created_at, updated_at, top, by, at) SELECT model, id, fields, created_at, updated_at, ?2, ?3, ?4 FROM records WHERE ${WITH_POST}`).run(id, top, by, at);
  }

  /** The deleted post that a change is about. One that would make it anew brings it back instead. */
  lies({ model, record, op, set }: Pick<Tx, 'model' | 'record' | 'op' | 'set'>): string | null {
    const id = model === 'post' ? (op === 'update' ? record : null) : model !== 'remark' ? null : op === 'create' ? String(set.post)
      : this.db.query<{ post: string }, [string]>("SELECT fields ->> 'post' AS post FROM trash WHERE model = 'remark' AND id = ?").get(record)?.post ?? null;
    return id !== null && this.inTrash(id) ? id : null;
  }
  /**
   * Does something to a post, also to one that was deleted before whoever does it heard of that: it is done
   * to it where it lies, as if it had come a moment sooner. Nobody is told, as nobody has it.
   */
  whereItLies<T>(id: string, make: () => T): T {
    if (!this.inTrash(id)) return make();
    return this.db.transaction(() => {
      const { top, by, at } = this.db.query<{ top: string; by: string; at: string }, [string]>("SELECT top, by, at FROM trash WHERE model = 'post' AND id = ?").get(id)!;
      const last = this.last();
      this.records.insert(...this.db.query<Row, [string]>(`SELECT model, id, fields, created_at, updated_at FROM trash WHERE ${WITH_POST}`).all(id));
      this.db.query(`DELETE FROM trash WHERE ${WITH_POST}`).run(id);
      this.hush = true;
      try { return make(); } finally {
        this.hush = false;
        this.db.query('INSERT OR REPLACE INTO late (tx, post, fields, was, sent, had, model, record, op, by) SELECT tx, ?, fields, was, sent, had, model, record, op, by FROM log WHERE sync > ? AND tx IS NOT NULL').run(id, last);
        this.db.query('DELETE FROM log WHERE sync > ?').run(last);
        this.lay(id, top, by, at);
        this.records.remove('remark', this.by('remark', 'post', id).map((remark) => remark.id));
        this.records.remove('post', [id]);
      }
    })();
  }

  /** All that there is of a post besides its record. */
  private wipe(id: string): void {
    this.db.query('DELETE FROM agent_edits WHERE post = ?').run(id);
    this.db.query('DELETE FROM addresses WHERE post = ?').run(id);
    this.db.query('DELETE FROM late WHERE post = ?').run(id);
    for (const table of ['taken', 'taken_pieces']) this.db.query(`DELETE FROM ${table} WHERE post = ?`).run(id);
    for (const table of ['bodies', 'body_updates', 'versions', 'seen', 'words', 'leads']) this.db.query(`DELETE FROM ${table} WHERE ${TEXTS_OF}`).run(id);
    this.loose.clear();
    packedIn(this.db).drop('heads');
  }

  /** The deleted posts that can be had back, the latest first, each with those it took along. */
  trash(): Thrown[] {
    const old = this.tooOld();
    const all = this.thrown().filter(({ at }) => at > old);
    const along = new Map<string, number>();
    for (const { id, top } of all) if (id !== top) along.set(top, (along.get(top) ?? 0) + 1);
    return all.flatMap(({ id, top, by, at, title, space }) => (id === top ? [{ id, by, at, along: along.get(id) ?? 0, title, space }] : []));
  }
  /** Every deleted post, the latest first, in as few words as whoever opens a page needs. Of one that another took along, only which that was. */
  private thrown(): readonly Laid[] {
    return this.laid.of('', String(this.db.turn('trash')), () => {
      const packed = packedIn(this.db);
      const kept = packed.get<Laid[]>('thrown');
      if (kept) return kept.it;
      const all = this.db.query<{ id: string; top: string; fields: string | null; by: string; at: string }, []>(`
        SELECT id, top, CASE WHEN id = top THEN fields END AS fields, by, at FROM trash WHERE model = 'post' ORDER BY at DESC, rowid DESC`).all().map(({ fields, ...one }): Laid => {
        const { title, space, ...post } = JSON.parse(fields ?? '{}') as Post;
        return { ...one, title: title || Object.entries(post).find(([key, value]) => key.startsWith('title:') && value)?.[1] as string || '', space };
      });
      packed.put('thrown', 0, all);
      return all;
    });
  }
  private laid = new Kept<readonly Laid[]>(1);
  private tooOld = () => new Date(this.now().getTime() - TRASH_DAYS * 24 * 60 * 60_000).toISOString();
  inTrash(id: string): boolean {
    return this.db.query("SELECT 1 FROM trash WHERE model = 'post' AND id = ? AND at > ?").get(id, this.tooOld()) !== null;
  }
  /** Where a deleted post was. */
  wasIn(id: string): string | null {
    return this.db.query<{ space: string }, [string]>("SELECT fields ->> 'space' AS space FROM trash WHERE model = 'post' AND id = ?").get(id)?.space ?? null;
  }

  /** Brings a deleted post back where it was, with those it took along. False when it is not there any more. */
  restore(id: string, by: string): boolean {
    if (!this.inTrash(id)) return false;
    const back = this.db.transaction(() => this.outOfTrash(id, by))();
    this.tell(back);
    this.retell(back);
    this.sweep(true);
    return true;
  }
  /** The texts of posts that are here again. Whoever had them let go of them. */
  private retell(back: SyncAction[]): void {
    for (const { model, record } of back) if (model === 'post') for (const [body, rev] of Object.entries(this.newest(record))) {
      const doc = this.doc(body);
      for (const listen of this.bodyListeners) listen({ body, rev, by: 'server', data: Y.encodeStateAsUpdate(doc), all: true, from: null });
      doc.destroy();
    }
  }

  private outOfTrash(id: string, by: string): SyncAction[] {
    const rows = this.db.query<Row, [string]>("SELECT * FROM trash WHERE model = 'post' AND (id = ?1 OR top = ?1)").all(id);
    const under = (row: Row) => String((JSON.parse(row.fields) as Fields).under ?? '');
    const back: SyncAction[] = [];
    // The one above first, or there is nothing yet to lie under.
    for (let next = rows.filter((row) => row.id === id); next.length; next = rows.filter((row) => row.id !== id && next.some((above) => above.id === under(row)))) for (const row of next) back.push(...this.putBack(row, by));
    // What lay under one that came back before them.
    const left = (row: Row) => this.db.query("SELECT 1 FROM trash WHERE model = 'post' AND id = ?").get(row.id) !== null;
    for (const row of rows) if (left(row)) back.push(...this.putBack(row, by));
    return back;
  }
  private putBack(row: Row, by: string): SyncAction[] {
    const insert = ({ model, id, created_at: made, updated_at: changed }: Row, fields: Fields, who = by): SyncAction => {
      this.records.insert({ model, id, fields: JSON.stringify(fields), created_at: made, updated_at: changed });
      this.db.query('DELETE FROM trash WHERE model = ? AND id = ?').run(model, id);
      return this.log('create', model, id, { ...fields, createdAt: made, updatedAt: changed }, who, null);
    };
    // One that was never heard of may still be on its way.
    const gone = (tag: string) => this.db.query("SELECT 1 FROM log WHERE model = 'tag' AND record = ? AND op = 'delete'").get(tag) !== null && !this.has('tag', tag);
    const post = { ...NEW.post, ...JSON.parse(row.fields) as Fields } as unknown as Post;
    this.house(row.id, post);
    // What was to happen to it is not asked for any more, and its time may have passed.
    Object.assign(post, { asked: null, due: null, tags: this.oneOfEach(post.tags).filter((tag) => !gone(tag)) });
    if (this.kindOf(post) === 'site') post.slug = this.freeSlug('post', row.id, post.slug, post.space);
    const said = this.db.query<Row, [string]>("SELECT * FROM trash WHERE model = 'remark' AND fields ->> 'post' = ? ORDER BY created_at").all(row.id);
    // Nobody says it now, so no agent is to hear of it as something new.
    return [insert(row, post as unknown as Fields), ...said.map((remark) => insert(remark, JSON.parse(remark.fields) as Fields, 'server')), ...this.cameLate(row.id)];
  }
  /**
   * What came to a post while it was deleted is in it, and is said now to have come. Another browser tab of its writer
   * may still have it as not sent, and would lay it over the post once more.
   */
  private cameLate(id: string): SyncAction[] {
    const came = this.db.query<LogRow, [string]>("SELECT 0 AS sync, tx, model, record, op, fields, by, was, sent, had FROM late WHERE post = ? AND op = 'update' AND by IS NOT NULL ORDER BY rowid").all(id);
    return came.map((row) => {
      this.db.query('DELETE FROM late WHERE tx = ?').run(row.tx);
      const { set, was } = toAction(row).made!;
      return this.log('update', row.model, row.record, {}, row.by, row.tx, {}, { sent: set, had: was });
    });
  }

  /** Deletes for good: this one with what went with it, or whatever has been there too long. */
  forget(id: string): boolean {
    if (!this.inTrash(id)) return false;
    this.db.transaction(() => this.clear("id = ?1 OR top = ?1", id))();
    this.sweep(true);
    return true;
  }
  sweep(changed = false): void {
    this.letGoKept();
    const old = this.db.transaction(() => this.clear('at <= ?1', this.tooOld()))();
    if (changed || old) for (const listen of this.trashListeners) listen();
  }
  /** What agents did and somebody kept, once nobody will take that yes back any more. */
  letGoKept(): void { this.db.query("DELETE FROM agent_edits WHERE kept <> '' AND kept < ?").run(new Date(this.now().getTime() - KEPT_MS).toISOString()); }
  private clear(which: string, value: string): number {
    const posts = this.db.query<{ id: string; top: string }, [string]>(`SELECT id, top FROM trash WHERE model = 'post' AND (${which})`).all(value);
    for (const { id, top } of posts) {
      this.wipe(id);
      // What was said beside it lies under the same one.
      this.db.query("DELETE FROM trash WHERE top = ?2 AND (id = ?1 OR (model = 'remark' AND fields ->> 'post' = ?1))").run(id, top);
    }
    return posts.length;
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
    if (op === 'create' || !space) return null;
    if (op === 'update' && !('kind' in set && set.kind !== space.kind)) return null;
    // The first is the site all of this was set up for.
    if (space.id === MAIN) return 'main';
    // Nothing is taken from readers by the way.
    if (op === 'update') return this.list('post').some((post) => post.space === space.id && post.live) ? 'live' : null;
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

  /** What is in a space goes out from now on, or stays. Nothing is published by it: what stood there is a draft. */
  private turn(space: string, goesOut: boolean, by: string): SyncAction[] {
    const slug = this.slugsFor(space);
    return this.list('post').filter((post) => post.space === space).flatMap((post) => {
      const set = { ...settle(post, goesOut), ...(goesOut ? slug(post) : {}) };
      return Object.keys(set).length ? [this.change('post', post.id, set, by, null)] : [];
    });
  }

  private canLieUnder(id: string, under: string, space: string): boolean {
    if (!under) return true;
    const above = this.get('post', under);
    if (above?.keptAs) return false;
    return this.isByHand(space) && above?.space === space && under !== id && !below(this.list('post'), id).some((post) => post.id === under);
  }

  /** One begun offline is taken in even if the place it was meant for is gone. */
  private house(id: string, post: Post): void {
    if (!this.get('space', post.space)) post.space = MAIN;
    if (post.keptAs || !this.canLieUnder(id, post.under, post.space)) post.under = '';
  }

  /** Adds to `set` what a move brings with it, and moves what lies under the post. */
  private move(post: Post, set: Fields, by: string): { refused: string } | { along: SyncAction[] } {
    const space = String(set.space ?? post.space);
    // What it is was said when it was begun: a post that others lie under or readers have cannot turn into something else.
    if ('keptAs' in set && set.keptAs !== post.keptAs) return { refused: 'keptAs' };
    if (post.keptAs && set.under) return { refused: 'under' };
    if (space === post.space) return 'under' in set && !this.canLieUnder(post.id, String(set.under), space) ? { refused: 'under' } : { along: [] };
    if (!this.get('space', space)) return { refused: 'space' };
    const inside = this.isByHand(space) ? below(this.list('post'), post.id) : [];
    if ([post, ...inside].some(({ live }) => live)) return { refused: 'live' };
    if (!('under' in set) || !this.canLieUnder(post.id, String(set.under), space)) set.under = '';
    const goesOut = this.kindOf({ ...post, space }) === 'site';
    const slug = goesOut ? this.slugsFor(space) : () => ({});
    Object.assign(set, settle(post, goesOut), slug({ ...post, ...set } as Post));
    if (this.isByHand(space)) return { along: inside.map((one) => this.change('post', one.id, { space, ...settle(one, goesOut), ...slug(one) }, by, null)) };
    // Nothing lies under another there. What lay under it stays behind, one step higher.
    return { along: this.list('post').filter(({ under }) => under === post.id).map(({ id }) => this.change('post', id, { under: post.under }, by, null)) };
  }

  /** The drafts that were begun as this template go along with its rules. That is no work on them, so they stay where they are in a list. */
  private follow(was: Post, now: Post): SyncAction[] {
    const [before, after] = [rulesOf(was), rulesOf(now)];
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return this.list('post').filter((post) => post.follows === was.id && !post.keptAs && !post.live && !post.archivedAt).flatMap((post) => {
      const set = followed(rulesOf(post), before, after, blanksFor(post, this.settings, post.lang));
      return Object.keys(set).length ? [this.change('post', post.id, set, 'server', null)] : [];
    });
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
    if (op === 'delete') {
      if (all) return null;
      // The answers go with it, and they are somebody else's words.
      return remark.by !== by ? 'by' : this.by('remark', 'parent', remark.id).some((answer) => answer.by !== by) ? 'answered' : null;
    }
    const strange = Object.keys(set).find((key) => key !== 'text' && key !== 'closed');
    if (strange) return strange;
    if ('text' in set && remark.by !== by) return 'by';
    return 'closed' in set && remark.parent ? 'closed' : null;
  }

  /** Writes fields without asking whether a browser may: the server's own hand. */
  private change(model: ModelName, id: string, set: Fields, by: string, tx: string | null, { sent, had = {} }: Said = {}): SyncAction {
    const [row, before] = [this.records.row(model, id)!, this.records.get(model, id)!];
    // The server's own notes on a post are not a change to it.
    const at = by === 'server' || (model === 'post' && onlyMoves(set)) ? row.updated_at : this.now().toISOString();
    this.records.update({ ...row, fields: JSON.stringify({ ...(JSON.parse(row.fields) as Fields), ...set }), updated_at: at });
    const was = pick(before as unknown as Fields, Object.keys(set).filter((key) => isField(model, key)));
    const other = Object.fromEntries(Object.entries(had).filter(([key, value]) => key in was && JSON.stringify(value) !== JSON.stringify(was[key])));
    return this.log('update', model, id, { ...set, updatedAt: at }, by, tx, was, { sent, had: other });
  }

  /** Puts words that gave way in the margin, where a click brings them back. */
  private layBeside(post: string, field: string, words: string, by: string): SyncAction[] {
    if (by === 'server') return [];
    const [name, part] = field.split(':');
    const lang = name === 'own' ? undefined : part;
    const body = lang ? `${post}:${lang}` : post;
    const open = this.by('remark', 'post', post).filter((remark) => remark.by === by && remark.wish?.field === field && !remark.closed);
    if (open.some(({ wish }) => contains(wish!.words, words))) return [];
    // Somebody who types on says all of it again.
    return [...open.filter(({ wish }) => contains(words, wish!.words)).map(({ id }) => this.change('remark', id, { closed: 'left' }, by, null)), this.insert('remark', crypto.randomUUID(), { ...NEW_REMARK, by, guest: null, heard: null, post, body, wish: { field, words } }, by)];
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
      this.records.update({ ...this.records.row('post', id)!, updated_at: at });
      return this.change('post', id, {}, 'server', null);
    })()]);
  }

  add(model: ModelName, id: string, fields: Fields, by = 'server'): void {
    this.tell([this.db.transaction(() => this.insert(model, id, fields, by))()]);
  }
  private insert(model: ModelName, id: string, fields: Fields, by: string): SyncAction {
    const at = this.now().toISOString();
    this.records.insert({ model, id, fields: JSON.stringify(fields), created_at: at, updated_at: at });
    return this.log('create', model, id, { ...fields, createdAt: at, updatedAt: at }, by, null);
  }

  private tell(actions: SyncAction[]): void {
    if (this.hush) return;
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

  /** The newest revision of each text there is, as they are held here. */
  readonly heads: Heads;
  /** The same to have, or of each text of one post. */
  newest(of?: string): Record<string, number> {
    const { all } = this.heads;
    return Object.fromEntries(of === undefined ? all : this.heads.of(of).map((body) => [body, all.get(body)!]));
  }
  /** The same, without a word of those in the trash. */
  revisions(): Record<string, number> { return JSON.parse(this.saidRevisions()) as Record<string, number>; }
  /** As JSON, of those posts that `isOne` says yes to, and of all texts or only of these. */
  saidRevisions(isOne: (post: string) => boolean = () => true, some?: ReadonlySet<string>): string {
    const thrown = new Set(this.thrown().map(({ id }) => id));
    const theirs: string[] = [];
    const { all } = this.heads;
    for (const body of some ?? all.keys()) {
      const post = postOfBody(body);
      if (all.has(body) && !thrown.has(post) && isOne(post)) theirs.push(`${JSON.stringify(body)}:${all.get(body)}`);
    }
    return `{${theirs.join(',')}}`;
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

  /** When two took out the same letters, what both had and who changed it. */
  commonText(body: string, rev: number, data: Uint8Array) {
    let { ds } = Y.decodeUpdate(data);
    if (!ds.clients.size) return null;
    const since = this.db.query<{ data: Uint8Array; by: string; at: string }, [string, number]>(
      'SELECT data, by, at FROM body_updates WHERE body = ? AND rev > ? AND at IS NOT NULL ORDER BY rev',
    ).all(body, rev);
    // When two stretches overlap, one begins within the other.
    const beginsIn = (a: typeof ds, b: typeof ds) => [...a.clients].some(([client, cuts]) => cuts.some(({ clock }) => Y.isDeleted(b, Y.createID(client, clock))));
    const meets = (other: typeof ds) => beginsIn(ds, other) || beginsIn(other, ds);
    let state: Uint8Array | null = null;
    for (const change of since) {
      const other = Y.decodeUpdate(change.data).ds;
      if (!meets(other)) continue;
      if (!state) {
        state = this.bodyAt(body, rev);
        if (!state) return null;
        // An answer may be followed by every deletion there ever was. Count only those new since then.
        const doc = this.docFrom(state);
        try {
          const added = changeIn(doc, () => Y.applyUpdate(doc, data));
          if (!added) return null;
          ds = Y.decodeUpdate(added).ds;
        } finally { doc.destroy(); }
        if (!meets(other)) continue;
      }
      // A later writer can replace the replacement without deleting any of the original letters.
      // Match the letters still visible in each conflict to the update that introduced them.
      const written = new Map<number, { from: number; to: number; by: string; at: string; order: number }[]>();
      for (const [order, row] of since.entries()) {
        for (const item of Y.decodeUpdate(row.data).structs) {
          if (!(item instanceof Y.Item) || !(item.content instanceof Y.ContentString)) continue;
          const { client, clock } = item.id;
          const ranges = written.get(client) ?? [];
          ranges.push({ from: clock, to: clock + item.length, by: row.by, at: row.at, order });
          written.set(client, ranges);
        }
      }
      const writer = (letters: Y.ID[]) => {
        let latest;
        for (const { client, clock } of letters) {
          const row = written.get(client)?.find(({ from, to }) => from <= clock && clock < to);
          if (row && (!latest || row.order > latest.order)) latest = row;
        }
        return latest ?? change;
      };
      return { state, by: change.by, at: change.at, writer };
    }
    return null;
  }

  doc(body: string): Y.Doc {
    return this.docFrom(this.body(body).state);
  }

  docFrom(state: Uint8Array): Y.Doc {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    return doc;
  }

  /** How many updates of a text lie loose, of those that were written in since this began. */
  private loose = new Map<string, number>();

  /** Texts being written in now, so that not every letter has to read the whole of one. */
  private open = new Map<string, { rev: number; doc: Y.Doc }>();
  /** How often something was undone. What was undone may be in those that are held. */
  private undone = 0;

  /**
   * Which line took something out of a text, or that several did, since this began to run. Only what others took out can
   * have been the place of what comes, so whoever writes alone never has the whole text read for a letter. What went before
   * that, everybody has heard of by the time they write again.
   */
  private cutBy = new Map<string, number>();
  private lines = new WeakMap<object, number>();
  /** Nobody in particular, such as an agent, is never the same one twice. */
  private lineNo(from: unknown): number {
    if (typeof from !== 'object' || from === null) return 0;
    if (!this.lines.has(from)) this.lines.set(from, this.lineCount += 1);
    return this.lines.get(from)!;
  }
  private lineCount = 0;
  private isCut(body: string, from: unknown): boolean {
    const by = this.cutBy.get(body);
    return by !== undefined && (by === 0 || by !== this.lineNo(from));
  }
  private noteCut(body: string, from: unknown): void { this.cutBy.set(body, this.isCut(body, from) ? 0 : this.lineNo(from)); }

  /**
   * The text with a change in it, and whether that took away words its writer
   * cannot have known of, as when a paragraph is turned into a heading while
   * somebody else goes on in it. `lost`: how it stood with words in it whose
   * place was gone before they came. Their writer would notice, but may have closed the page and never come back.
   */
  private bring(body: string, data: Uint8Array, from: unknown): { doc: Y.Doc | null; unseen: boolean; lost: Uint8Array[] } {
    const rev = this.revOf(body);
    if (this.undone !== this.db.turn()) { this.undone = this.db.turn(); this.open.clear(); }
    const there = this.open.get(body);
    // Taken out first: a change that then does not reach the disk was never made.
    this.open.delete(body);
    const cuts = takesAway(data);
    const takes = rev > 0 && (this.hush || cuts || this.isCut(body, from));
    if (cuts) this.noteCut(body, from);
    const doc = there?.rev === rev ? there.doc : takes ? this.doc(body) : null;
    if (!doc) return { doc, unseen: false, lost: [] };
    const work = () => Y.applyUpdate(doc, data);
    if (takes) {
      const { gone, unborn, late } = overruledBy(doc, [data], work);
      return { doc, unseen: gone, lost: unborn || late.length ? lostIn([this.body(body).state, data]) : [] };
    }
    work();
    return { doc, unseen: false, lost: [] };
  }

  revOf(body: string): number { return this.heads.all.get(body) ?? 0; }

  /** Who wrote in a text latest, and when, as far as that was noted. */
  lastHand(body: string): { by: string; at: string } | null {
    return this.db.query<{ by: string; at: string }, [string]>(`
      SELECT by, at FROM (SELECT rev, by, at FROM bodies WHERE body = ?1 UNION ALL SELECT rev, by, at FROM body_updates WHERE body = ?1)
      WHERE at IS NOT NULL ORDER BY at DESC, rev DESC LIMIT 1`).get(body);
  }
  /** Whether something written at `at` is older than what the latest hand in a text wrote. Nothing an agent wrote stands over a person's words. */
  older(body: string, at: string, last = this.lastHand(body)): boolean {
    return last !== null && isPerson(last.by) && Date.parse(at) + AT_ONCE_MS < Date.parse(last.at);
  }

  /** Throws where so much would not fit into a row, before anything is done with it. */
  room(bytes: number): void {
    const { most } = this.db;
    if (most && bytes > most - BESIDE) throw new Mistake(`That is ${(bytes / 1024 / 1024).toFixed(1)} MB in one change, and here one can be ${most / 1024 / 1024} MB at most. Make it in several smaller ones.`);
  }

  /** Adds a change to a text and passes it on. Null when its post is gone. `at`: when it was written, if that was before now. */
  write(body: string, data: Uint8Array, by = OWNER, from: unknown = null, at = ''): number | null {
    const post = isBody(body) ? this.get('post', postOfBody(body)) : null;
    if (!post) return null;
    this.room(data.length);
    // Throws on bytes that are not an update, before they reach the disk.
    const { ds } = Y.decodeUpdate(data);
    const takesMuch = by !== 'server' && [...ds.clients.values()].flat().reduce((sum, { len }) => sum + len, 0) >= MUCH;
    let moved: SyncAction | null = null;
    const { doc, unseen, lost } = this.bring(body, data, from);
    const all = !this.revOf(body);
    const rev = this.heads.then(body, this.db.transaction(() => {
      const now = this.now();
      if (unseen || takesMuch) this.addVersion(body, post, this.body(body).state, by);
      for (const state of lost) this.addVersion(body, post, state, 'merge');
      try { this.keepVersion(body, post, by, now); } catch (error) { console.error('No version kept:', body, error); }
      const written = this.db.query<{ rev: number }, [string, Uint8Array, string | null, string | null]>(
        'INSERT INTO body_updates (body, data, by, at) VALUES (?, ?, ?, ?) RETURNING rev',
      ).get(body, data, by === 'server' ? null : by, by === 'server' ? null : new Date(Math.min(Date.parse(at) || Infinity, now.getTime())).toISOString())!.rev;
      // Counted once, or every letter would go through all those before it.
      const loose = (this.loose.get(body) ?? this.db.query<{ n: number }, [string, number]>('SELECT COUNT(*) AS n FROM body_updates WHERE body = ? AND rev <> ?').get(body, written)!.n) + 1;
      this.loose.set(body, loose);
      // Where one row may only be so large, a text that outgrew it stays in its parts.
      if (loose >= FOLD_AFTER) try { this.fold(body); } catch (error) { console.error('Not folded:', body, error); }
      // The log only hears that the post moved, at most once a minute.
      if (now.getTime() - Date.parse(post.updatedAt) > 60_000) moved = this.change('post', post.id, {}, by, null);
      return written;
    }));
    if (doc) this.open.set(body, { rev, doc });
    this.atWork(post.id, by);
    for (const old of [...this.open.keys()].slice(0, -OPEN)) this.open.delete(old);
    if (moved) this.tell([moved]);
    if (!this.hush) for (const listen of this.bodyListeners) listen({ body, rev, by, data, all, from });
    return rev;
  }

  /**
   * Takes a change only if nobody wrote in the meantime. Only a restatement
   * made by the server can stand in for a revision already out.
   */
  restate(body: string, data: Uint8Array, rev: number, by: string): boolean {
    const post = this.get('post', postOfBody(body));
    if (!post || this.revOf(body) !== rev) return false;
    const next = this.write(body, data, by);
    if (next === null) return false;
    if (by === 'server' && post.live?.bodies[body] === rev) this.set('post', post.id, { live: { ...post.live, bodies: { ...post.live.bodies, [body]: next } } });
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
    this.loose.delete(body);
    doc.destroy();
  }

  /** Until when what somebody writes in a text belongs to the spell they are in, unless another version is kept meanwhile. */
  private spells = new Kept<number>(1000);
  /** Before a new spell of writing, or another writer, puts by how the text stood. */
  private keepVersion(body: string, post: Post, by: string, now: Date): void {
    const spell = `${body} ${by}`;
    if (now.getTime() < this.spells.of(spell, String(this.db.turn('versions')), () => 0)) return;
    const late = this.db.query<{ at: string; before: string }, [string, string]>(
      'SELECT at, before FROM versions WHERE body = ? AND at > ? ORDER BY id DESC LIMIT 50',
    ).all(body, new Date(now.getTime() - SPELL_MS).toISOString());
    // People who write at the same time take turns by the letter, and are one spell each.
    const others = late.findIndex(({ before }) => before !== by && !(isPerson(by) && isPerson(before)));
    const theirs = late.slice(0, others < 0 ? undefined : others).find(({ before }) => before === by);
    if (theirs) {
      this.spells.put(spell, String(this.db.turn('versions')), Date.parse(theirs.at) + SPELL_MS);
      return;
    }
    const { rev, state } = this.body(body);
    if (!rev) return;
    // Put by as it is now, to be named or before it was restored: that one is from just before this too.
    const last = this.db.query<{ id: number; rev: number | null }, [string]>('SELECT id, rev FROM versions WHERE body = ? ORDER BY id DESC LIMIT 1').get(body);
    if (last?.rev === rev) {
      this.db.query('UPDATE versions SET before = ?, at = ? WHERE id = ?').run(by, now.toISOString(), last.id);
      return;
    }
    this.layBy(body, post, state, by, now, { rev, timed: true });
    this.thin(body, now);
  }

  private layBy(body: string, post: Post, state: Uint8Array, before: string, now: Date, { rev = null, timed = false }: { rev?: number | null; timed?: boolean } = {}): number {
    const lang = body.split(':')[1];
    const title = String((lang ? post[`title:${lang}`] : post.title) ?? '');
    // What was written apart is no text that anybody finished here.
    const wrote = before === 'merge' ? null : this.lastHand(body)?.at ?? null;
    return this.db.query<{ id: number }, [string, string, Uint8Array, string, string, string | null, number | null, number | null]>(
      'INSERT INTO versions (body, title, state, before, at, wrote, timed, rev, packed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1) RETURNING id',
    ).get(body, title, new Uint8Array(deflateRawSync(state)), before, now.toISOString(), wrote, timed ? 1 : null, rev)!.id;
  }

  /** Keeps every version of the last day, and of those before it no more than are of use. */
  private thin(body: string, now: Date): void {
    const old = this.db.query<{ id: number; before: string; at: string; timed: number | null; name: string | null }, [string, string]>(
      'SELECT id, before, at, timed, name FROM versions WHERE body = ? AND at < ? ORDER BY id',
    ).all(body, new Date(now.getTime() - FRESH_MS).toISOString());
    let kept: (typeof old)[number] | null = null;
    for (const version of old) {
      // Where the writer changes stays, or the words of one would pass for another's.
      if (version.timed && !version.name && kept?.before === version.before && Date.parse(version.at) - Date.parse(kept.at) < THINNED_MS) this.db.query('DELETE FROM versions WHERE id = ?').run(version.id);
      else kept = version;
    }
    // Those from before they were packed, some at a time.
    for (const { id, state } of this.db.query<{ id: number; state: Uint8Array }, [string]>('SELECT id, state FROM versions WHERE body = ? AND packed IS NULL LIMIT 20').all(body)) this.repack(id, state);
  }

  private repack(id: number, state: Uint8Array): void {
    this.db.query('UPDATE versions SET state = ?, packed = 1 WHERE id = ?').run(new Uint8Array(deflateRawSync(state)), id);
  }

  /** Puts something else in the place of every version that `change` gives something for. */
  restateVersions(change: (state: Uint8Array) => Uint8Array | null): void {
    for (const { id } of this.db.query<{ id: number }, []>('SELECT id FROM versions').all()) {
      const next = change(this.version(id)!.state);
      if (next) this.repack(id, next);
    }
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

  /** Puts by how a text stands before all of it is changed. */
  putBy(body: string, by: string): number | null {
    const post = this.get('post', postOfBody(body));
    const { rev, state } = this.body(body);
    return post && rev ? this.addVersion(body, post, state, by, rev) : null;
  }

  /** A version, unless one just like it was put by lately. Gives the one there is then. */
  private addVersion(body: string, post: Post, state: Uint8Array, before: string, rev: number | null = null): number {
    const looks = (of: Uint8Array) => { const doc = this.docFrom(of); const seen = Y.snapshot(doc); doc.destroy(); return seen; };
    const it = looks(state);
    const latest = this.db.query<{ id: number; state: Uint8Array; packed: number | null }, [string]>('SELECT id, state, packed FROM versions WHERE body = ? ORDER BY id DESC LIMIT 8').all(body);
    const like = latest.find((version) => Y.equalSnapshots(looks(unpacked(version)), it));
    if (like) {
      if (rev !== null) this.db.query('UPDATE versions SET rev = ? WHERE id = ?').run(rev, like.id);
      return like.id;
    }
    return this.layBy(body, post, state, before, this.now(), { rev });
  }

  /** The latest, and whatever has a name. */
  versions(body: string): VersionInfo[] {
    const now = this.revOf(body);
    return this.db.query<Omit<VersionInfo, 'still'> & { rev: number | null }, [string]>(
      'SELECT id, title, before, at, wrote, name, rev FROM versions WHERE body = ?1 AND (name IS NOT NULL OR id IN (SELECT id FROM versions WHERE body = ?1 ORDER BY id DESC LIMIT 400)) ORDER BY id DESC',
    ).all(body).map(({ rev, ...version }, index) => ({ ...version, still: index === 0 && rev === now }));
  }

  /** Calls a version something, or nothing any more. */
  nameVersion(id: number, name: string): void {
    this.db.query('UPDATE versions SET name = ? WHERE id = ?').run(name.normalize('NFC').replace(/\s+/gu, ' ').trim().slice(0, NAME_LENGTH) || null, id);
  }

  /** What stood in the fields beside a text before each change to them. */
  past(body: string): Past[] {
    const post = this.get('post', postOfBody(body));
    if (!post) return [];
    const steps = this.db.query<{ sync: number; by: string; at: string | null; was: string }, [string]>(
      "SELECT sync, by, fields ->> 'updatedAt' AS at, was FROM log WHERE model = 'post' AND record = ? AND was IS NOT NULL ORDER BY sync DESC",
    ).all(post.id);
    return pastOf(post, body, steps.map(({ at, was, ...step }) => ({ ...step, at: at ?? post.createdAt, was: fieldsIn(was) })));
  }

  version(id: number): { body: string; at: string; state: Uint8Array; name: string | null } | null {
    const row = this.db.query<{ body: string; at: string; state: Uint8Array; packed: number | null; name: string | null }, [number]>('SELECT body, at, state, packed, name FROM versions WHERE id = ?').get(id);
    return row && { body: row.body, at: row.at, name: row.name, state: unpacked(row) };
  }
}
