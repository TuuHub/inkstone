// The records, read once. After that they are looked up here, and every change
// to one goes to the database and into what is held in one step.

import { NEW, type ModelName, type Models } from '../shared/model.ts';
import type { Snapshot } from '../shared/protocol.ts';
import type { Watched } from './db.ts';
import { packedIn } from './packed.ts';

type Fields = Record<string, unknown>;
export interface Row { model: ModelName; id: string; fields: string; created_at: string; updated_at: string }
type Held = Snapshot['record'];

/** All that ask are given the same one, so nobody may write in it. */
function still<Of>(value: Of): Of {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const part of Object.values(value)) still(part);
  return Object.freeze(value);
}
for (const fresh of Object.values(NEW)) still(fresh);

export const toRecord = (row: Row): Held => still({
  ...NEW[row.model], ...(JSON.parse(row.fields) as Fields), id: row.id, createdAt: row.created_at, updatedAt: row.updated_at,
});

/** What says where a post lies. */
const PLACE = ['space', 'under', 'order', 'createdAt'];
/** Those of one kind, by their ids and in the order of these. */
interface Kind { byId: Map<string, Held>; inOrder: Held[]; /** By what they have in a field, for each that was asked for. */ by: Map<string, Map<string, Held[]>> }

export class Records {
  private kinds: Map<ModelName, Kind> | null = null;
  /** How often those of a kind, or where posts lie, changed. */
  private times = new Map<string, number>();
  private anew = 0;
  /** How far the table was when it was read. Behind once anybody else wrote in it, or something was undone. */
  private turn = -1;

  constructor(private db: Watched) {}

  private kind(model: ModelName): Kind {
    if (!this.kinds || this.turn !== this.db.turn('records')) {
      this.turn = this.db.turn('records');
      this.anew += 1;
      this.kinds = new Map();
      for (const row of this.anew === 1 ? this.first() : this.db.query<Row, []>('SELECT * FROM records').all()) this.of(this.kinds, row.model).byId.set(row.id, toRecord(row));
      for (const kind of this.kinds.values()) kind.inOrder = [...kind.byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    }
    return this.of(this.kinds, model);
  }
  /**
   * All of them, the first time: as they were put by, with what the log says was changed since. Every change to one
   * is in the log. Later on something may be half done.
   */
  private first(): Iterable<Row> {
    const all = () => this.db.query<Row, []>('SELECT * FROM records').all();
    const { counted } = this.db;
    if (!counted) return all();
    const packed = packedIn(this.db);
    const kept = packed.get<Row[]>('records');
    const upTo = this.db.query<{ sync: number | null }, []>('SELECT MAX(sync) AS sync FROM log').get()?.sync ?? 0;
    const late = kept && kept.upTo <= upTo ? this.db.query<{ model: ModelName; record: string; op: string }, [number]>('SELECT model, record, op FROM log WHERE sync > ? ORDER BY sync').all(kept.upTo) : null;
    const rows = new Map((late ? kept!.it : all()).map((row) => [`${row.model}/${row.id}`, row]));
    // One that was made again comes last, as it does in the table.
    for (const { model, record, op } of late ?? []) if (op !== 'update') rows.delete(`${model}/${record}`);
    for (const key of new Set(late?.map(({ model, record }) => `${model}/${record}`))) {
      const [model, id] = [key.slice(0, key.indexOf('/')) as ModelName, key.slice(key.indexOf('/') + 1)];
      const row = this.row(model, id);
      if (row) rows.set(key, row); else rows.delete(key);
    }
    packed.put('records', upTo, [...rows.values()], late?.length);
    return rows.values();
  }
  private of(kinds: Map<ModelName, Kind>, model: ModelName): Kind {
    const there = kinds.get(model);
    if (there) return there;
    const kind: Kind = { byId: new Map(), inOrder: [], by: new Map() };
    kinds.set(model, kind);
    return kind;
  }

  get<M extends ModelName>(model: M, id: string): Models[M] | null { return (this.kind(model).byId.get(id) as Models[M] | undefined) ?? null; }
  has(model: ModelName, id: string): boolean { return this.kind(model).byId.has(id); }
  /** Those of a kind that have this in a field, in the same order. */
  by<M extends ModelName>(model: M, field: keyof Models[M] & string, value: string): readonly Models[M][] {
    const { by, inOrder } = this.kind(model);
    const all = by.get(field) ?? Map.groupBy(inOrder, (record) => String(record[field]));
    by.set(field, all);
    return (all.get(value) ?? []) as unknown as Models[M][];
  }
  list<M extends ModelName>(model: M): Models[M][] { return this.kind(model).inOrder.slice() as unknown as Models[M][]; }
  /** Of every kind, each in the order they were made. */
  all(): Snapshot[] {
    this.kind('settings');
    return [...this.kinds!].flatMap(([model, { byId }]) => Array.from(byId.values(), (record) => ({ model, record })));
  }

  /** Another number each time that one of these kinds is not what it was. `place`: where posts lie, and in which order. */
  changed(...kinds: (ModelName | 'place')[]): number {
    this.kind('settings');
    return kinds.reduce((sum, kind) => sum + (this.times.get(kind) ?? 0), this.anew);
  }

  // --- Changes. What was read before one is still right after it. ---

  private then(write: () => void, held: () => void): void {
    // What is read for the first time after this may miss it.
    if (!this.kinds) this.kind('settings');
    const isCurrent = this.kinds !== null && this.turn === this.db.turn('records');
    write();
    if (!isCurrent) return;
    held();
    this.turn = this.db.turn('records');
  }
  private note(kind: ModelName | 'place'): void { this.times.set(kind, (this.times.get(kind) ?? 0) + 1); }
  private put(row: Row): void {
    const record = toRecord(row);
    const was = this.kinds!.get(row.model)?.byId.get(row.id);
    this.note(row.model);
    if (row.model === 'post' && PLACE.some((key) => was?.[key] !== record[key])) this.note('place');
    const { byId, inOrder, by } = this.of(this.kinds!, row.model);
    inOrder.splice(placeOf(inOrder, row.id), byId.has(row.id) ? 1 : 0, record);
    byId.set(row.id, record);
    this.move(by, was, record);
  }
  /** Whoever goes through one of these lists may change what is in it, so each change makes another. */
  private move(by: Kind['by'], was: Held | undefined, is: Held | undefined): void {
    for (const [field, all] of by) {
      const [from, to] = [was, is].map((record) => record && String(record[field]));
      const [there, next] = [from === undefined ? [] : all.get(from)!, to === undefined ? [] : all.get(to) ?? []];
      if (from !== undefined && from !== to) { if (there.length > 1) all.set(from, there.toSpliced(placeOf(there, was!.id), 1)); else all.delete(from); }
      if (to !== undefined) all.set(to, next.toSpliced(placeOf(next, is!.id), from === to ? 1 : 0, is!));
    }
  }
  private take(model: ModelName, id: string): void {
    const { byId, inOrder, by } = this.of(this.kinds!, model);
    const was = byId.get(id);
    if (!was) return;
    byId.delete(id);
    inOrder.splice(placeOf(inOrder, id), 1);
    this.move(by, was, undefined);
    this.note(model);
    if (model === 'post') this.note('place');
  }

  insert(...rows: Row[]): void {
    this.then(() => {
      for (const { model, id, fields, created_at: made, updated_at: changed } of rows) this.db.query('INSERT INTO records (model, id, fields, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(model, id, fields, made, changed);
    }, () => { for (const row of rows) this.put(row); });
  }

  /** As it lies in the database: without what is only assumed of one that does not say it. */
  row(model: ModelName, id: string): Row | null {
    return this.db.query<Row, [string, string]>('SELECT * FROM records WHERE model = ? AND id = ?').get(model, id);
  }
  update(row: Row): void {
    this.then(
      () => { this.db.query('UPDATE records SET fields = ?, updated_at = ? WHERE model = ? AND id = ?').run(row.fields, row.updated_at, row.model, row.id); },
      () => this.put(row),
    );
  }

  remove(model: ModelName, ids: string[]): void {
    this.then(
      () => { for (const id of ids) this.db.query('DELETE FROM records WHERE model = ? AND id = ?').run(model, id); },
      () => { for (const id of ids) this.take(model, id); },
    );
  }
}

/** Where one with that id is among them, or would be. */
function placeOf(all: Held[], id: string): number {
  let [from, to] = [0, all.length];
  while (from < to) {
    const middle = (from + to) >> 1;
    if (all[middle]!.id < id) from = middle + 1; else to = middle;
  }
  return from;
}

/** Something that was worked out for each of a few, for as long as nothing changed that it was made of. */
export class Kept<Of> {
  private all = new Map<string, { turn: string; value: Of }>();
  constructor(private most = 16) {}

  get(key: string, turn: string): Of | undefined {
    const there = this.all.get(key);
    return there?.turn === turn ? there.value : undefined;
  }
  of(key: string, turn: string, make: () => Of): Of {
    const there = this.all.get(key);
    const value = there?.turn === turn ? there.value : make();
    this.put(key, turn, value);
    return value;
  }
  /** Taken out and put back: those that nobody asked for lately go first. */
  put(key: string, turn: string, value: Of): void {
    this.all.delete(key);
    this.all.set(key, { turn, value });
    if (this.all.size > this.most) this.all.delete(this.all.keys().next().value!);
  }
}
