// What each agent last had before it. It sends all of a text back, and since it
// was read somebody else may have written there too.

import { createHash } from 'node:crypto';

import type { Known } from './boards.ts';
import { BESIDE, type Database } from './db.ts';

const KEPT = 20;
const DAYS = 14;

/** Of how many of each kind it is kept when an agent last saw them in a list. */
const LISTED = 1000;
/** `since`: the fields that it was shown later than the rest. */
interface Look { at: string; sync: number; since: Record<string, number> }
const of = (fields: string[], sync: number) => Object.fromEntries(fields.map((field) => [field, sync]));
/** Stands for words where they are not kept: enough to tell whether they are still the same. */
export const sumOf = (words: string) => ({ sum: createHash('sha256').update(words).digest('hex').slice(0, 16) });
const sums = (words: Known): Known => Object.fromEntries(Object.entries(words).map(([id, fields]) => [id, Object.fromEntries(Object.entries(fields).map(([field, had]) => [field, typeof had === 'string' ? sumOf(had) : had]))]));

/** What each agent last had before it of a text, and of the fields of a record. */
export class Seen {
  constructor(private db: Database) {}

  /** What it last had of a text says `to` where it said one of `from`: it made that change itself. */
  rename(agent: string, body: string, from: string[], to: string): void {
    const last = this.last(agent, body);
    if (!last) return;
    const blocks = last.blocks.map((block) => from.reduce((text, one) => text.replaceAll(one, to), block));
    // Read when it was read: this makes nothing of it newer.
    if (blocks.some((block, index) => block !== last.blocks[index])) this.note(agent, body, blocks, last.at);
  }

  /** Gives the name it goes by, for the agent to come back with. */
  note(agent: string, body: string, blocks: string[], at = new Date().toISOString()): string {
    const text = JSON.stringify(blocks);
    const version = createHash('sha256').update(text).digest('hex').slice(0, 10);
    // Put anew, not only dated: of two read at one time the one noted last is the last one.
    this.db.query('INSERT OR REPLACE INTO seen (agent, body, version, blocks, at) VALUES (?, ?, ?, ?, ?)').run(agent, body, version, text, at);
    this.db.query('DELETE FROM seen WHERE at < ? OR (agent = ? AND body = ? AND version NOT IN (SELECT version FROM seen WHERE agent = ? AND body = ? ORDER BY at DESC, rowid DESC LIMIT ?))')
      .run(new Date(Date.now() - DAYS * 86_400_000).toISOString(), agent, body, agent, body, KEPT);
    return version;
  }

  /** By its name, or the last one. */
  find(agent: string, body: string, version?: string): string[] | null {
    return this.last(agent, body, version)?.blocks ?? null;
  }
  last(agent: string, body: string, version?: string): { blocks: string[]; at: string } | null {
    const row = this.db.query<{ blocks: string; at: string }, [string, string, string | null]>('SELECT blocks, at FROM seen WHERE agent = ?1 AND body = ?2 AND (?3 IS NULL OR version = ?3) ORDER BY at DESC, rowid DESC LIMIT 1').get(agent, body, version ?? null);
    return row && { ...row, blocks: JSON.parse(row.blocks) as string[] };
  }

  // Fields are not kept twice: how long the log was when an agent was shown them says all.

  private put(agent: string, what: string, value: object): void {
    this.db.query("INSERT INTO seen (agent, body, version, blocks, at) VALUES (?, ?, 'fields', ?, ?) ON CONFLICT DO UPDATE SET blocks = excluded.blocks, at = excluded.at").run(agent, what, JSON.stringify(value), new Date().toISOString());
  }
  private kept<T>(agent: string, what: string): T | null {
    const row = this.db.query<{ blocks: string }, [string, string]>('SELECT blocks FROM seen WHERE agent = ? AND body = ?').get(agent, what);
    return row && JSON.parse(row.blocks) as T;
  }

  /** It was shown a record: these fields of it, or all. What it is not shown stays as it was the first time. */
  look(agent: string, id: string, sync: number, fields?: string[]): void {
    const last = fields && this.looked(agent, id);
    this.put(agent, `${id}:fields`, { at: new Date().toISOString(), ...(last ? { sync: last.sync, since: { ...last.since, ...of(fields, sync) } } : { sync, since: {} }) } satisfies Look);
  }
  /** It set these fields and knows how they stand now, and has seen no more than that. */
  touch(agent: string, id: string, sync: number, fields: string[]): void {
    const last = this.looked(agent, id);
    this.put(agent, `${id}:fields`, last ? { ...last, since: { ...last.since, ...of(fields, sync) } } : { at: '', sync, since: {} } satisfies Look);
  }
  looked = (agent: string, id: string): Look | null => this.kept(agent, `${id}:fields`);

  /** The words it last had before it on each board of a text. */
  boards(agent: string, body: string): Map<string, Known | null> {
    const from = `${body}:board:`;
    // All that begin so: `;` comes right after `:`.
    const rows = this.db.query<{ body: string; blocks: string }, [string, string, string]>('SELECT body, blocks FROM seen WHERE agent = ? AND body >= ? AND body < ?').all(agent, from, `${body}:board;`);
    return new Map(rows.map((row) => [row.body.slice(from.length), JSON.parse(row.blocks) as Known | null]));
  }
  sawBoard(agent: string, body: string, board: string, words: Known): void {
    this.words(agent, `${body}:board:${board}`, words);
  }

  /** The words of each board whose code it wrote or read, by the file that code is kept in, as known now: what it reads later is not in this. */
  drawn(agent: string): (file: string) => Known | null {
    const rows = this.db.query<{ body: string; blocks: string }, [string]>("SELECT body, blocks FROM seen WHERE agent = ? AND body >= 'drawn:' AND body < 'drawn;'").all(agent);
    const all = new Map(rows.map((row) => [row.body, row.blocks]));
    return (file) => JSON.parse(all.get(`drawn:${file}`) ?? 'null') as Known | null;
  }
  drew(agent: string, file: string, words: Known): void {
    this.words(agent, `drawn:${file}`, words);
  }

  private words(agent: string, what: string, words: Known): void {
    // Where a row holds no more, sums stand for the words: a board that large can still be changed.
    const most = (this.db.most ?? Infinity) - BESIDE;
    const fits = (value: Known) => new TextEncoder().encode(JSON.stringify(value)).length <= most;
    const short = fits(words) ? words : sums(words);
    this.put(agent, what, fits(short) ? short : null as never);
  }

  /** These were in a list it was shown. */
  list(agent: string, model: string, ids: string[], sync: number): void {
    const known = Object.entries(this.kept<Record<string, number>>(agent, `${model}:listed`) ?? {}).filter(([id]) => !ids.includes(id));
    if (ids.length) this.put(agent, `${model}:listed`, Object.fromEntries([...known, ...ids.map((id) => [id, sync] as const)].slice(-LISTED)));
  }
  listed = (agent: string, model: string, id: string): number | null => this.kept<Record<string, number>>(agent, `${model}:listed`)?.[id] ?? null;
}
