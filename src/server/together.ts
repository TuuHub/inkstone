// Two that write in one text. An agent sends all of it back, and since it was
// read somebody else wrote there too. Both hold on to what they did, block by
// block, as long as they did not do it to the same one.

import { createHash } from 'node:crypto';

import type { Database } from './db.ts';

/** Both did something to the same place. */
export class Clash extends Error {
  constructor(readonly blocks: string[]) { super('clash'); }
}

/** Pairs of blocks beyond which nobody looks which one is which. */
const MOST = 9_000_000;

/** For each of `was`, which of `now` it still is. */
function stays(was: string[], now: string[]): (number | null)[] {
  let start = 0;
  while (start < was.length && start < now.length && was[start] === now[start]) start += 1;
  let end = 0;
  while (end < was.length - start && end < now.length - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end += 1;
  const [a, b] = [was.slice(start, was.length - end), now.slice(start, now.length - end)];
  if (a.length * b.length > MOST) return was.map((_, index) => (index < start ? index : index >= was.length - end ? index - was.length + now.length : null));
  const longest = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) longest[i]![j] = a[i] === b[j] ? longest[i + 1]![j + 1]! + 1 : Math.max(longest[i + 1]![j]!, longest[i]![j + 1]!);
  const found: (number | null)[] = was.map((_, index) => (index < start ? index : index >= was.length - end ? index - was.length + now.length : null));
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { found[start + i] = start + j; i += 1; j += 1; } else if (longest[i + 1]![j]! >= longest[i]![j + 1]!) i += 1; else j += 1;
  }
  return found;
}

interface Script {
  /** What stands where each block did, or null for the block itself. */
  becomes: (string[] | null)[];
  /** What came in before each of them, and at the end. */
  before: string[][];
  /** Blocks that were made into others together: the first of them and the last. */
  runs: [number, number][];
}

function script(was: string[], now: string[]): Script {
  const kept = stays(was, now);
  const becomes: Script['becomes'] = was.map(() => null);
  const before: string[][] = Array.from({ length: was.length + 1 }, () => []);
  const runs: Script['runs'] = [];
  for (let from = 0, at = 0; from <= was.length;) {
    let to = from;
    while (to < was.length && kept[to] === null) to += 1;
    const until = to < was.length ? kept[to]! : now.length;
    const [gone, came] = [to - from, now.slice(at, until)];
    if (!gone) before[from] = came;
    // One for one, each is taken for the one it was. Otherwise nobody can say which became which.
    else if (gone === came.length || !came.length) for (let i = 0; i < gone; i += 1) becomes[from + i] = came.length ? [came[i]!] : [];
    else { becomes.fill([], from, to); becomes[from] = came; runs.push([from, to - 1]); }
    at = until + 1;
    from = to + 1;
  }
  return { becomes, before, runs };
}

const same = (a: string[] | null, b: string[] | null) => JSON.stringify(a) === JSON.stringify(b);

/** `was` with what both made of it. Throws a Clash. */
export function together(was: string[], mine: string[], theirs: string[]): string[] {
  if (same(was, theirs) || same(mine, theirs)) return mine;
  const [a, b] = [script(was, mine), script(was, theirs)];
  const clash = new Set<number>();
  was.forEach((_, index) => { if (a.becomes[index] && b.becomes[index] && !same(a.becomes[index]!, b.becomes[index]!)) clash.add(index); });
  for (const [one, other] of [[a, b], [b, a]] as const) for (const [from, to] of one.runs) {
    if (other.runs.some(([start, end]) => start === from && end === to) && same(one.becomes[from]!, other.becomes[from]!)) continue;
    const again = (index: number) => other.before[index]!.some((block) => one.becomes[from]!.includes(block));
    for (let index = from; index <= to; index += 1) if (other.becomes[index] || (index > from ? other.before[index]!.length : again(from) || again(to + 1))) clash.add(index);
  }
  if (clash.size) throw new Clash([...clash].map((index) => was[index]!));
  return [...was, null].flatMap((block, index) => [
    ...b.before[index]!, ...(same(a.before[index]!, b.before[index]!) ? [] : a.before[index]!),
    ...(block === null ? [] : a.becomes[index] ?? b.becomes[index] ?? [block]),
  ]);
}

const KEPT = 20;
const DAYS = 14;

/** What each agent last had before it of a text. */
export class Seen {
  constructor(private db: Database) {}

  /** Gives the name it goes by, for the agent to come back with. */
  note(agent: string, body: string, blocks: string[]): string {
    const text = JSON.stringify(blocks);
    const version = createHash('sha256').update(text).digest('hex').slice(0, 10);
    this.db.query('INSERT INTO seen (agent, body, version, blocks, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET at = excluded.at').run(agent, body, version, text, new Date().toISOString());
    this.db.query('DELETE FROM seen WHERE at < ? OR (agent = ? AND body = ? AND version NOT IN (SELECT version FROM seen WHERE agent = ? AND body = ? ORDER BY at DESC, rowid DESC LIMIT ?))')
      .run(new Date(Date.now() - DAYS * 86_400_000).toISOString(), agent, body, agent, body, KEPT);
    return version;
  }

  /** By its name, or the last one. */
  find(agent: string, body: string, version?: string): string[] | null {
    const row = this.db.query<{ blocks: string }, [string, string, string | null]>('SELECT blocks FROM seen WHERE agent = ?1 AND body = ?2 AND (?3 IS NULL OR version = ?3) ORDER BY at DESC, rowid DESC LIMIT 1').get(agent, body, version ?? null);
    return row && JSON.parse(row.blocks) as string[];
  }
}
