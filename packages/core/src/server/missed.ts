// What whoever was away has to hear. A record may have been changed over and
// over since, and all that counts is what came of it, so that is said once.
// When the server was gone for a moment all of its browsers come back at the
// same time: what was worked out for one of them is held for the next.

import type { ModelName } from '../shared/model.ts';
import type { Op, SyncAction } from '../shared/protocol.ts';
import type { Watched } from './db.ts';
import { Kept } from './held.ts';

type Fields = Record<string, unknown>;
interface Row { sync: number; model: ModelName; record: string; op: Op; fields: string; by: string; sent: number }

/** So many are read at a time. Somebody may have been away for a year. */
const AT_ONCE = 5000;
/** What comes to more than this is worked out each time. */
const HELD = 5000;

/** All that happened after one moment, in as few actions as say it. */
export class Missed {
  private told = new Set<SyncAction>();
  /** The last that is told of each record. */
  private latest = new Map<string, SyncAction>();
  /** The numbers of those that were sent under a name, by who sent them. */
  private sent = new Map<string, number[]>();
  private words: string | null = null;

  constructor(private upTo: number) {}

  add({ sync, model, record, op, fields, by, sent }: Row): void {
    const key = `${model}/${record}`;
    const before = this.latest.get(key);
    let set = JSON.parse(fields) as Fields;
    // One that was made and then put elsewhere may have gone out of somebody's sight that way.
    const isMore = op === 'update' && before && before.op !== 'delete' && !(before.op === 'create' && 'space' in set);
    if (isMore) {
      this.told.delete(before);
      set = { ...before.set, ...set };
    }
    const now: SyncAction = { sync, tx: null, model, record, op: isMore ? before.op : op, set, by };
    this.told.add(now);
    this.latest.set(key, now);
    if (sent) { const theirs = this.sent.get(by); if (theirs) theirs.push(sync); else this.sent.set(by, [sync]); }
    this.upTo = sync;
    this.words = null;
  }

  get last(): number { return this.upTo; }
  get size(): number { return this.told.size; }
  get actions(): SyncAction[] { return [...this.told]; }
  /** The same as JSON. */
  get said(): string { return this.words ??= JSON.stringify(this.actions); }
  sentBy(person: string): readonly number[] { return this.sent.get(person) ?? []; }
}

export class Away {
  private kept = new Kept<Missed>(8);
  constructor(private db: Watched) {}

  since(sync: number): Missed {
    // Whatever was undone may be in what is held.
    const [key, turn] = [String(sync), String(this.db.turn())];
    const it = this.kept.get(key, turn) ?? new Missed(sync);
    const query = this.db.query<Row, [number, number]>('SELECT sync, model, record, op, fields, by, tx IS NOT NULL AS sent FROM log WHERE sync > ? ORDER BY sync LIMIT ?');
    for (let more = true; more;) {
      const rows = query.all(it.last, AT_ONCE);
      for (const row of rows) it.add(row);
      more = rows.length === AT_ONCE;
    }
    if (it.size <= HELD) this.kept.put(key, turn, it);
    return it;
  }
}
