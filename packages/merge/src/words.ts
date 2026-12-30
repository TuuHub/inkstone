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

/** At `at`, `gone` UTF-16 units give way to `put`. */
export interface Edit { at: number; gone: number; put: string }

/** Whether so much of a line stayed that it is that line, written on. Else it is another one in its place. */
function alike(was: string[], now: string[]): boolean {
  const at = align(was, now);
  // Blanks weigh nothing, however many there are.
  const weight = (words: string[]) => words.reduce((sum, word) => sum + word.trim().length, 0);
  const kept = weight(was.filter((_, index) => at[index] !== null));
  return kept * 2 >= Math.min(weight(was), weight(now));
}

/**
 * What makes `was` into `now`, touching no line that stays and, within one that
 * was only written on, no word that stays: what others do to those meanwhile,
 * or take back of their own, finds them where they were. The last comes first, so
 * that each can be done as it is said.
 */
export function edits(was: string, now: string): Edit[] {
  if (was === now) return [];
  // Every line with the end before it, the first one too, so that lines moved about never run into one another.
  const lines = (text: string) => `\n${text}`.split(/(?=\n)/u);
  const [a, b] = [lines(was), lines(now)];
  const found: Edit[] = [];
  let [line, at] = [0, 0];
  const upTo = (to: number) => { while (line < to) at += a[line++]!.length; return at; };
  for (const { from, to, put } of spots(a, b, false)) {
    const start = upTo(from);
    const words = to - from === put.length ? put.map((next, index) => [inWords(a[from + index]!), inWords(next)] as const) : null;
    if (words) {
      // Each pair by itself: one that is another line now says nothing about the one beside it.
      let begin = start;
      for (const [index, [old, next]] of words.entries()) {
        const long = a[from + index]!.length;
        if (!alike(old, next)) found.push({ at: begin, gone: long, put: put[index]! });
        else {
          let [token, offset] = [0, begin];
          for (const spot of spots(old, next, false)) {
            while (token < spot.from) offset += old[token++]!.length;
            found.push({ at: offset, gone: old.slice(spot.from, spot.to).join('').length, put: spot.put.join('') });
          }
        }
        begin += long;
      }
    } else found.push({ at: start, gone: upTo(to) - start, put: put.join('') });
  }
  // Said of the text with that end before it: here without it.
  return found.map(({ at: place, gone, put }) => {
    if (place > 0) return { at: place - 1, gone, put };
    // Put before the first line, which now has one before it.
    if (!gone) return { at: 0, gone: 0, put: `${put.slice(1)}\n` };
    return put ? { at: 0, gone: gone - 1, put: put.slice(1) } : { at: 0, gone: Math.min(gone, was.length), put: '' };
  }).reverse();
}

/** What `side` made of the lines from `from` up to `to`. */
function made(base: string[], side: Spot[], from: number, to: number): string[] {
  const out: string[] = [];
  let at = from;
  for (const spot of side) {
    out.push(...base.slice(at, spot.from), ...spot.put);
    at = spot.to;
  }
  return [...out, ...base.slice(at, to)];
}

/**
 * What two made of the same words, where neither may lose any: as `mergeText`,
 * line by line, and where both rewrote the same ones, both stand, mine first.
 * `both`: that this happened, and somebody should look.
 */
export function mergeKept(was: string, mine: string, theirs: string): { text: string; both: boolean } {
  if (mine === theirs || was === theirs) return { text: mine, both: false };
  if (was === mine) return { text: theirs, both: false };
  const [base, a, b] = [was.split('\n'), mine.split('\n'), theirs.split('\n')];
  const all = [...spots(base, a, true), ...spots(base, b, false)].sort((x, y) => x.from - y.from || x.to - y.to);
  const out: string[] = [];
  let [at, both] = [0, false];
  const same = (x: string[], y: string[]) => x.length === y.length && x.every((line, index) => line === y[index]);
  for (let next = 0; next < all.length;) {
    const { from } = all[next]!;
    let { to } = all[next]!;
    const together = [all[next++]!];
    // What lies on the same lines, or is put in at the same place.
    while (next < all.length && (all[next]!.from < to || (all[next]!.from === from && to === from && all[next]!.to === from))) {
      to = Math.max(to, all[next]!.to);
      together.push(all[next++]!);
    }
    const slice = base.slice(from, to);
    let [my, their] = [true, false].map((side) => made(base, together.filter((spot) => spot.mine === side), from, to)) as [string[], string[]];
    out.push(...base.slice(at, from));
    at = to;
    // A line that both put in stands once, and one that either put in again stands again.
    const added = () => {
      const unmatched = [...my];
      return [...my, ...their.filter((line) => { const found = unmatched.indexOf(line); if (found < 0) return true; unmatched.splice(found, 1); return false; })];
    };
    if (same(my, their) || same(their, slice)) out.push(...my);
    else if (same(my, slice)) out.push(...their);
    else if (!slice.length) out.push(...added());
    else if (my.length === slice.length && their.length === slice.length) {
      for (const [index, line] of slice.entries()) {
        const merged = mergeText(line, my[index]!, their[index]!);
        if (merged !== null) out.push(merged);
        else { both = true; out.push(my[index]!, their[index]!); }
      }
    } else {
      // Taking lines away gives way to writing in them, and one that the other left as it was goes.
      const [mine, others] = [align(slice, my), align(slice, their)];
      const without = (side: string[], at: (number | null)[], other: (number | null)[]) => { const gone = new Set(at.filter((_, index) => other[index] === null)); return side.filter((_, index) => !gone.has(index)); };
      [my, their] = [without(my, mine, others), without(their, others, mine)];
      both ||= my.length > 0 && their.length > 0 && !same(my, their);
      out.push(...added());
    }
  }
  return { text: [...out, ...base.slice(at)].join('\n'), both };
}
