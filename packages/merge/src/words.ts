// Two that wrote in one line or one text. Words count whole, so nothing is put
// together that neither of them wrote.

import { align } from './align.ts';

/** What stands in place of the pieces from `from` up to `to`. */
interface Spot { from: number; to: number; put: string[]; mine: boolean }

function spots(was: string[], now: string[], mine: boolean): Spot[] {
  const kept = align(was, now);
  const all: Spot[] = [];
  for (let from = 0, at = 0; from <= was.length;) {
    let to = from;
    while (to < was.length && kept[to] === null) to += 1;
    const until = to < was.length ? kept[to]! : now.length;
    if (to > from || until > at) all.push({ from, to, put: now.slice(at, until), mine });
    at = until + 1;
    from = to + 1;
  }
  return all;
}

export const LETTER = /[\p{L}\p{N}\p{M}]/u;
/** Whether two that end and begin at one spot would run into each other there, and make a word nobody wrote. */
const runInto = (was: string[], left: Spot, right: Spot) =>
  left.to === right.from && LETTER.test([...left.put.at(-1) ?? was[left.to - 1] ?? ''].at(-1) ?? '') && LETTER.test([...right.put[0] ?? was[right.from] ?? ''][0] ?? '');

/** `beside`: whole lines, where two may both put something in at one spot. */
function mixed(was: string[], mine: string[], now: string[], beside: boolean): string | null {
  const theirs = spots(was, now, false);
  const all = [...theirs, ...spots(was, mine, true).filter((spot) => !theirs.some(({ from, to, put }) => from === spot.from && to === spot.to && JSON.stringify(put) === JSON.stringify(spot.put)))]
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const out: string[] = [];
  let at = 0;
  let last: Spot | null = null;
  for (const spot of all) {
    if (last && last.mine !== spot.mine) {
      if (spot.from < last.to) return null;
      if (!beside && ((spot.from === last.from && spot.to === last.to) || runInto(was, last, spot))) return null;
    }
    out.push(...was.slice(at, spot.from), ...spot.put);
    at = spot.to;
    if (!last || spot.to >= last.to) last = spot;
  }
  return [...out, ...was.slice(at)].join('');
}

/** Words where a script has spaces, single letters where it has none. A flag or a family is one sign made of several. */
const inWords = (text: string) => text.match(/\p{RI}{2}|\p{Extended_Pictographic}[\p{EMod}\uFE0F]*(?:\u200D\p{Extended_Pictographic}[\p{EMod}\uFE0F]*)*|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}\p{M}'’_]+|\s+|[\s\S]/gu) ?? [];
const inLines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/gu) ?? [];

/** Every line has its end while they are put together, or two behind the last one would run into each other. */
function mixedLines(was: string, mine: string, theirs: string): string | null {
  const isOpen = (text: string) => text !== '' && !text.endsWith('\n');
  const closed = (text: string) => inLines(isOpen(text) ? `${text}\n` : text);
  const both = mixed(closed(was), closed(mine), closed(theirs), true);
  return both !== null && isOpen(isOpen(mine) === isOpen(was) ? theirs : mine) ? both.replace(/\n$/u, '') : both;
}

/**
 * What two made of the same words, or null where both rewrote the same ones.
 * `lines`: where whole lines stand by themselves, as in code, and two may both add some at one place.
 */
export function mergeText(was: string, mine: string, theirs: string, { lines = false }: { lines?: boolean } = {}): string | null {
  if (mine === theirs || was === mine) return theirs;
  if (was === theirs) return mine;
  return (lines ? mixedLines(was, mine, theirs) : null) ?? mixed(inWords(was), inWords(mine), inWords(theirs), false);
}

/** Whether all of `part` is in there, in its order. */
export const contains = (whole: string, part: string): boolean => whole.includes(part.trim()) || align(inWords(part.trim()), inWords(whole)).every((at) => at !== null);
