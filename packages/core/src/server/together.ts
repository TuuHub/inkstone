// Two that write in one text. An agent sends all of it back, and since it was
// read somebody else wrote there too. Block by block, both keep what they did.
// Where they did it to the same block, what stands there stays, and what the
// agent wanted is laid beside it for the owner to take or leave.

import { createHash } from 'node:crypto';

import { align } from '../../../merge/src/index.ts';
import type { Words } from './boards.ts';
import { BESIDE, type Database } from './db.ts';

interface Script {
  /** What stands where each block did, or null for the block itself. */
  becomes: (string[] | null)[];
  /** What came in before each of them, and at the end. */
  before: string[][];
  /** Whether a block was made into others together with the one before it. */
  tied: boolean[];
}

function script(was: string[], now: string[]): Script {
  const kept = align(was, now);
  const becomes: Script['becomes'] = was.map(() => null);
  const before: string[][] = Array.from({ length: was.length + 1 }, () => []);
  const tied = was.map(() => false);
  for (let from = 0, at = 0; from <= was.length;) {
    let to = from;
    while (to < was.length && kept[to] === null) to += 1;
    const until = to < was.length ? kept[to]! : now.length;
    const [gone, came] = [to - from, now.slice(at, until)];
    if (!gone) before[from] = came;
    // One for one, each is taken for the one it was. Otherwise nobody can say which became which.
    else if (gone === came.length || !came.length) for (let i = 0; i < gone; i += 1) becomes[from + i] = came.length ? [came[i]!] : [];
    else { becomes.fill([], from, to); becomes[from] = came; tied.fill(true, from + 1, to); }
    at = until + 1;
    from = to + 1;
  }
  return { becomes, before, tied };
}

const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What `was` is now that both changed it. `text` holds what nobody disagrees on,
 * and theirs where they do; `wish` is the same with mine there.
 */
export function together(was: string[], mine: string[], theirs: string[]): { text: string[]; wish: string[] } {
  if (same(was, theirs) || same(mine, theirs)) return { text: mine, wish: mine };
  const [a, b] = [script(was, mine), script(was, theirs)];
  const [text, wish]: [string[], string[]] = [[], []];
  const both = (blocks: string[]) => { text.push(...blocks); wish.push(...blocks); };
  let last: string[] = [];
  for (let from = 0; from <= was.length;) {
    let to = from + 1;
    while (to < was.length && (a.tied[to] || b.tied[to])) to += 1;
    const blocks = was.slice(from, to);
    const made = ({ becomes, before }: Script) => blocks.flatMap((block, index) => [...(index ? before[from + index]! : []), ...becomes[from + index] ?? [block]]);
    // What they put in as well is there once, also when one of us made it out of what stands beside it.
    const without = (list: string[], ...there: string[][]) => list.filter((block) => blocks.includes(block) || !there.flat().includes(block));
    const their = made(b);
    const my = without(made(a), b.before[from]!, b.before[to] ?? []);
    both(b.before[from]!);
    both(without(a.before[from]!, b.before[from]!, their, last));
    if (same(my, their) || same(my, blocks)) both(their);
    else if (same(their, blocks)) both(my);
    else { text.push(...their); wish.push(...my); }
    last = their;
    from = to;
  }
  return { text, wish };
}

const KEPT = 20;
const DAYS = 14;

/** Of how many of each kind it is kept when an agent last saw them in a list. */
const LISTED = 1000;
/** `since`: the fields that it was shown later than the rest. */
interface Look { at: string; sync: number; since: Record<string, number> }
const of = (fields: string[], sync: number) => Object.fromEntries(fields.map((field) => [field, sync]));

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
    this.db.query('INSERT INTO seen (agent, body, version, blocks, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET at = excluded.at').run(agent, body, version, text, at);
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

  /** The words it last had before it on a board of a text. */
  board = (agent: string, body: string, board: string): Words | null => this.kept(agent, `${body}:board:${board}`);
  sawBoard(agent: string, body: string, board: string, words: Words): void {
    // Where a row holds no more, the board is taken as never read.
    const most = (this.db.most ?? Infinity) - BESIDE;
    this.put(agent, `${body}:board:${board}`, new TextEncoder().encode(JSON.stringify(words)).length > most ? null as never : words);
  }

  /** These were in a list it was shown. */
  list(agent: string, model: string, ids: string[], sync: number): void {
    const known = Object.entries(this.kept<Record<string, number>>(agent, `${model}:listed`) ?? {}).filter(([id]) => !ids.includes(id));
    if (ids.length) this.put(agent, `${model}:listed`, Object.fromEntries([...known, ...ids.map((id) => [id, sync] as const)].slice(-LISTED)));
  }
  listed = (agent: string, model: string, id: string): number | null => this.kept<Record<string, number>>(agent, `${model}:listed`)?.[id] ?? null;
}
