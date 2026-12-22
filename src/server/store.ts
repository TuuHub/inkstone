// The records and the texts, and the log every browser catches up from.

import type { Database } from 'bun:sqlite';
import * as Y from 'yjs';

import { ID, isBody, isWritable, NEW_POST, NEW_REMARK, NEW_SETTINGS, postOfBody, readFields, SETTINGS, type ModelName, type Models, type Post, type Remark, type Settings } from '../shared/model.ts';
import type { Op, Snapshot, SyncAction, Tx } from '../shared/protocol.ts';

type Fields = Record<string, unknown>;

/** Loose updates of one text before they are folded into a single state. */
const FOLD_AFTER = 200;
/** One writer's changes this close together are one version. */
const VERSION_EVERY_MS = 10 * 60_000;

interface Row { model: ModelName; id: string; fields: string; created_at: string; updated_at: string }
interface LogRow { sync: number; tx: string | null; model: ModelName; record: string; op: Op; fields: string; by: string }

const DEFAULTS: Record<ModelName, Fields> = { post: { ...NEW_POST, live: null, asked: null, unread: null, madeBy: null }, tag: { slug: '', name: '' }, release: {}, settings: { ...NEW_SETTINGS }, remark: { ...NEW_REMARK, by: 'owner' } };
const toRecord = (row: Row): Fields & { id: string } => ({
  ...DEFAULTS[row.model], ...(JSON.parse(row.fields) as Fields), id: row.id, createdAt: row.created_at, updatedAt: row.updated_at,
});
const toAction = ({ fields, ...row }: LogRow): SyncAction => ({ ...row, set: JSON.parse(fields) as Fields });

export interface VersionInfo { id: number; title: string; before: string; at: string }
export class Store {
  private listeners = new Set<(actions: SyncAction[]) => void>();
  private bodyListeners = new Set<(change: { body: string; rev: number; by: string; data: Uint8Array; from: unknown }) => void>();

  constructor(readonly db: Database, private now: () => Date = () => new Date()) {
    if (!this.get('settings', SETTINGS)) this.add('settings', SETTINGS, { ...NEW_SETTINGS });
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

  postBySlug(slug: string): Post | null {
    const row = this.db.query<Row, [string]>("SELECT * FROM records WHERE model = 'post' AND fields ->> 'slug' = ?").get(slug);
    return row ? (toRecord(row) as unknown as Post) : null;
  }

  since(sync: number): SyncAction[] {
    return this.db.query<LogRow, [number]>('SELECT * FROM log WHERE sync > ? ORDER BY sync').all(sync).map(toAction);
  }

  private log(op: Op, model: ModelName, record: string, set: Fields, by: string, tx: string | null): SyncAction {
    const { sync } = this.db.query<{ sync: number }, [string | null, string, string, string, string, string]>(
      'INSERT INTO log (tx, model, record, op, fields, by) VALUES (?, ?, ?, ?, ?, ?) RETURNING sync',
    ).get(tx, model, record, op, JSON.stringify(set), by)!;
    return { sync, tx, model, record, op, set, by };
  }

  private slugTaken(model: string, id: string, slug: unknown): boolean {
    return typeof slug === 'string' && slug !== '' && this.db.query<{ id: string }, [string, string, string]>(
      "SELECT id FROM records WHERE model = ? AND fields ->> 'slug' = ? AND id <> ?",
    ).get(model, slug, id) !== null;
  }

  /** Takes a browser's or an agent's change, once however often it is sent. */
  apply(tx: Tx, by = 'owner'): SyncAction | { refused: string } {
    if (!ID.test(tx.id) || !ID.test(tx.record) || !isWritable(tx.model)) return { refused: 'id' };
    if (tx.model === 'settings' && tx.op !== 'update') return { refused: 'op' };
    const known = this.db.query<LogRow, [string]>('SELECT * FROM log WHERE tx = ?').get(tx.id);
    if (known) return toAction(known);
    const read = readFields(tx.model, tx.set);
    if ('bad' in read) return { refused: read.bad };
    const set = read.fields;

    // What goes along with it, such as the answers under a remark.
    const along: SyncAction[] = [];
    const done = this.db.transaction((): SyncAction | { refused: string } => {
      const at = this.now().toISOString();
      const record = this.get(tx.model, tx.record);
      const trouble = tx.model === 'remark' ? this.remarkTrouble(tx.op, record as Remark | null, set, by) : null;
      if (trouble) return { refused: trouble };
      if (tx.op === 'create') {
        if (record) return { refused: 'exists' };
        // The writer's clock, so a post begun offline keeps its own hour.
        const made = Number.isNaN(Date.parse(tx.at)) || Date.parse(tx.at) > Date.parse(at) ? at : new Date(tx.at).toISOString();
        const fields: Fields = { ...DEFAULTS[tx.model], ...set, ...(tx.model === 'post' && by !== 'owner' ? { madeBy: by } : {}), ...(tx.model === 'remark' ? { by } : {}) };
        if (this.slugTaken(tx.model, tx.record, fields.slug)) fields.slug = '';
        this.db.query('INSERT INTO records (model, id, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
          .run(tx.model, tx.record, JSON.stringify(fields), made, made);
        return this.log('create', tx.model, tx.record, { ...fields, createdAt: made, updatedAt: made }, by, tx.id);
      }
      if (!record) return { refused: 'gone' };
      if (tx.op === 'delete') {
        if (tx.model === 'post') {
          if ((record as Post).live) return { refused: 'live' };
          this.db.query('DELETE FROM agent_edits WHERE post = ?').run(tx.record);
          for (const table of ['bodies', 'body_updates', 'versions']) {
            this.db.query(`DELETE FROM ${table} WHERE body = ?1 OR body LIKE ?1 || ':%'`).run(tx.record);
          }
        }
        if (tx.model === 'post' || tx.model === 'remark') {
          const theirs = this.db.query<{ id: string }, [string, string]>("DELETE FROM records WHERE model = 'remark' AND fields ->> ? = ? RETURNING id").all(tx.model === 'post' ? 'post' : 'parent', tx.record);
          for (const { id } of theirs) along.push(this.log('delete', 'remark', id, {}, by, null));
        }
        this.db.query('DELETE FROM records WHERE model = ? AND id = ?').run(tx.model, tx.record);
        return this.log('delete', tx.model, tx.record, {}, by, tx.id);
      }
      if (this.slugTaken(tx.model, tx.record, set.slug)) return { refused: 'slug' };
      return this.change(tx.model, tx.record, set, by, tx.id);
    })();
    if (!('refused' in done)) this.tell([...along, done]);
    return done;
  }

  /** Where a remark stands and who said it are settled when it is made. */
  private remarkTrouble(op: Op, remark: Remark | null, set: Fields, by: string): string | null {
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
    if (op === 'delete') return by === 'owner' || remark.by === by ? null : 'by';
    const strange = Object.keys(set).find((key) => key !== 'text' && key !== 'closed');
    if (strange) return strange;
    if ('text' in set && remark.by !== by) return 'by';
    return 'closed' in set && remark.parent ? 'closed' : null;
  }

  /** Writes fields without asking whether a browser may: the server's own hand. */
  private change(model: ModelName, id: string, set: Fields, by: string, tx: string | null): SyncAction {
    const row = this.db.query<Row, [string, string]>('SELECT * FROM records WHERE model = ? AND id = ?').get(model, id)!;
    // The server's own notes on a post are not a change to it.
    const at = by === 'server' ? row.updated_at : this.now().toISOString();
    this.db.query('UPDATE records SET fields = ?, updated_at = ? WHERE model = ? AND id = ?')
      .run(JSON.stringify({ ...(JSON.parse(row.fields) as Fields), ...set }), at, model, id);
    return this.log('update', model, id, { ...set, updatedAt: at }, by, tx);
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
    const at = this.now().toISOString();
    this.tell([this.db.transaction(() => {
      this.db.query('INSERT INTO records (model, id, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(model, id, JSON.stringify(fields), at, at);
      return this.log('create', model, id, { ...fields, createdAt: at, updatedAt: at }, by, null);
    })()]);
  }

  private tell(actions: SyncAction[]): void {
    for (const listen of this.listeners) listen(actions);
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

  doc(body: string): Y.Doc {
    return this.docFrom(this.body(body).state);
  }

  docFrom(state: Uint8Array): Y.Doc {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    return doc;
  }

  /** Adds a change to a text and passes it on. Null when its post is gone. */
  write(body: string, data: Uint8Array, by = 'owner', from: unknown = null): number | null {
    const post = isBody(body) ? this.get('post', postOfBody(body)) : null;
    if (!post) return null;
    // Throws on bytes that are not an update, before they reach the disk.
    Y.decodeUpdate(data);
    let moved: SyncAction | null = null;
    const rev = this.db.transaction(() => {
      const now = this.now();
      this.keepVersion(body, post, by, now);
      const written = this.db.query<{ rev: number }, [string, Uint8Array]>(
        'INSERT INTO body_updates (body, data) VALUES (?, ?) RETURNING rev',
      ).get(body, data)!.rev;
      const loose = this.db.query<{ n: number }, [string]>('SELECT COUNT(*) AS n FROM body_updates WHERE body = ?').get(body)!.n;
      if (loose >= FOLD_AFTER) this.fold(body);
      // The log only hears that the post moved, at most once a minute.
      if (now.getTime() - Date.parse(post.updatedAt) > 60_000) moved = this.change('post', post.id, {}, by, null);
      return written;
    })();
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
    const { rev, state } = this.body(body);
    // Through a document, which drops what was typed and deleted again.
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    this.db.query('INSERT INTO bodies (body, rev, state) VALUES (?, ?, ?) ON CONFLICT (body) DO UPDATE SET rev = excluded.rev, state = excluded.state')
      .run(body, rev, Y.encodeStateAsUpdate(doc));
    this.db.query('DELETE FROM body_updates WHERE body = ?').run(body);
    doc.destroy();
  }

  /** Before a new spell of writing, or another writer, puts by how the text stood. */
  private keepVersion(body: string, post: Post, by: string, now: Date): void {
    const last = this.db.query<{ at: string; before: string }, [string]>(
      'SELECT at, before FROM versions WHERE body = ? ORDER BY id DESC LIMIT 1',
    ).get(body);
    if (last && last.before === by && now.getTime() - Date.parse(last.at) < VERSION_EVERY_MS) return;
    const { rev, state } = this.body(body);
    if (!rev) return;
    const lang = body.split(':')[1];
    const title = (lang ? post[`title:${lang}`] : post.title) ?? '';
    this.db.query('INSERT INTO versions (body, title, state, before, at) VALUES (?, ?, ?, ?, ?)').run(body, title, state, by, now.toISOString());
  }

  versions(body: string): VersionInfo[] {
    return this.db.query<VersionInfo, [string]>('SELECT id, title, before, at FROM versions WHERE body = ? ORDER BY id DESC LIMIT 200').all(body);
  }

  version(id: number): { body: string; state: Uint8Array } | null {
    return this.db.query<{ body: string; state: Uint8Array }, [number]>('SELECT body, state FROM versions WHERE id = ?').get(id);
  }
}
