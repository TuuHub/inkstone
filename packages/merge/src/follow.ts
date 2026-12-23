// Which paragraph is still which after somebody has written on, so that what
// belongs to one, as a comment or a recording, can stay with it.

import { align } from './align.ts';

/** By how many pairs of letters two are the same, from 0 to 1. */
function alike(a: string, b: string): number {
  const pairs = (said: string) => new Set(Array.from({ length: Math.max(1, said.length - 1) }, (_, at) => said.slice(at, at + 2)));
  const [one, other] = [pairs(a), pairs(b)];
  return 2 * [...one].filter((pair) => other.has(pair)).length / (one.size + other.size);
}

/** For each of `now` which of `was` it goes on from: the same, moved, or changed but still most like it. */
export function follow(was: readonly string[], now: readonly string[]): (number | null)[] {
  const from = new Array<number | null>(now.length).fill(null);
  align(was, now).forEach((at, index) => { if (at !== null) from[at] = index; });
  // One that moved is still itself, and one that was changed is most like what it was.
  const free = new Set(was.keys().filter((index) => !from.includes(index)));
  for (const least of [1, 0.3]) {
    now.forEach((said, at) => {
      if (from[at] !== null) return;
      const [best] = [...free].map((index) => ({ index, like: was[index] === said ? 1 : least === 1 ? 0 : alike(was[index]!, said) })).filter(({ like }) => like >= least).sort((a, b) => b.like - a.like);
      if (best) { from[at] = best.index; free.delete(best.index); }
    });
  }
  return from;
}
