// Two that write in one text, each of whom has all of it. Block by block, both
// keep what they did. Where they did it to the same block, whoever asks says
// what becomes of it.

import { align } from '../../../merge/src/index.ts';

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
 * and theirs where they do; `wish` is the same with mine there, and `all` with
 * mine after theirs.
 */
export function together(was: string[], mine: string[], theirs: string[]): { text: string[]; wish: string[]; all: string[] } {
  if (same(was, theirs) || same(mine, theirs)) return { text: mine, wish: mine, all: mine };
  const [a, b] = [script(was, mine), script(was, theirs)];
  const [text, wish, all]: [string[], string[], string[]] = [[], [], []];
  const both = (blocks: string[]) => { for (const list of [text, wish, all]) list.push(...blocks); };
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
    else { text.push(...their); wish.push(...my); all.push(...their, ...my); }
    last = their;
    from = to;
  }
  return { text, wish, all };
}
