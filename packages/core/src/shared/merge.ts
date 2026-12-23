// Two that change one record. A change is what its writer made of what they had
// before them, so it is not the new value that counts but the difference, and
// that is brought to what stands there now. Nobody's tag, author or word goes
// because somebody else put in theirs.

type Fields = Record<string, unknown>;

/** Put in and taken out thing by thing. */
const LISTS = new Set(['tags', 'authors', 'langs', 'languages', 'credits', 'draws', 'fields', 'words', 'from', 'options']);
/** Written word by word. */
const WORDS = new Set(['title', 'excerpt', 'seoTitle', 'seoDescription', 'shareImageAlt', 'shareImageCaption', 'name', 'bio', 'label', 'about', 'note']);
/** Written line by line. */
const LINES = new Set(['template', 'css', 'plain', 'example']);
// All else is one choice.

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
const plain = (field: string) => field.split(':', 1)[0]!;

// --- Which is still which ----------------------------------------------------------

/** Pairs beyond which nobody looks which one is which. */
const MOST = 9_000_000;

/** For each of `was`, which of `now` it still is. */
export function stays(was: readonly string[], now: readonly string[]): (number | null)[] {
  let start = 0;
  while (start < was.length && start < now.length && was[start] === now[start]) start += 1;
  let end = 0;
  while (end < was.length - start && end < now.length - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end += 1;
  const [a, b] = [was.slice(start, was.length - end), now.slice(start, now.length - end)];
  const found: (number | null)[] = was.map((_, index) => (index < start ? index : index >= was.length - end ? index - was.length + now.length : null));
  if (a.length * b.length > MOST) return found;
  const longest = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) longest[i]![j] = a[i] === b[j] ? longest[i + 1]![j + 1]! + 1 : Math.max(longest[i + 1]![j]!, longest[i]![j + 1]!);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { found[start + i] = start + j; i += 1; j += 1; } else if (longest[i + 1]![j]! >= longest[i]![j + 1]!) i += 1; else j += 1;
  }
  return found;
}

// --- Words -----------------------------------------------------------------------------

/** What stands in place of the pieces from `from` up to `to`. */
interface Spot { from: number; to: number; put: string[]; mine: boolean }

function spots(was: string[], now: string[], mine: boolean): Spot[] {
  const kept = stays(was, now);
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
  left.to === right.from && LETTER.test((left.put.at(-1) ?? was[left.to - 1] ?? '').slice(-1)) && LETTER.test((right.put[0] ?? was[right.from] ?? '').slice(0, 1));

/** `beside`: whole lines, where two may both put something in at one spot. */
function mixed(was: string[], mine: string[], now: string[], beside: boolean): string | null {
  const theirs = spots(was, now, false);
  const all = [...theirs, ...spots(was, mine, true).filter((spot) => !theirs.some(({ from, to, put }) => from === spot.from && to === spot.to && same(put, spot.put)))]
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

/** Words where a script has spaces, single letters where it has none. */
const inWords = (text: string) => text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}\p{M}'’_]+|\s+|[\s\S]/gu) ?? [];
const inLines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/gu) ?? [];

/** What two made of the same words, or null where both rewrote the same ones. */
export function mixWords(was: string, mine: string, now: string, lines = false): string | null {
  if (mine === now || was === mine) return now;
  if (was === now) return mine;
  return (lines ? mixed(inLines(was), inLines(mine), inLines(now), true) : null) ?? mixed(inWords(was), inWords(mine), inWords(now), false);
}

/** Whether all of `part` is in there, in its order. */
export const holds = (whole: string, part: string): boolean => whole.includes(part.trim()) || stays(inWords(part.trim()), inWords(whole)).every((at) => at !== null);

// --- Lists -----------------------------------------------------------------------------

/** What a thing in a list goes by. */
const nameOf = (thing: unknown): string => {
  if (typeof thing !== 'object' || thing === null) return String(thing);
  const { id, key, ai, name } = thing as { id?: string; key?: string; ai?: string; name?: string };
  return id ?? key ?? ai ?? name ?? JSON.stringify(thing);
};
/** The second of one name is not the first. */
function named(list: readonly unknown[]): Map<string, unknown> {
  const all = new Map<string, unknown>();
  for (const thing of list) {
    let name = nameOf(thing);
    while (all.has(name)) name += '+';
    all.set(name, thing);
  }
  return all;
}

/** `gave`: whether something of mine in there gave way to theirs. */
function mixLists(before: readonly unknown[], my: readonly unknown[], there: readonly unknown[], gives: () => boolean): { list: unknown[]; gave: boolean } {
  const [was, mine, now] = [named(before), named(my), named(there)];
  let gave = false;
  const stay = (name: string) => {
    if (!was.has(name)) return mine.has(name) || now.has(name);
    if (mine.has(name) === now.has(name)) return mine.has(name);
    // Thrown out by one, while the other was at work on it.
    if (same(was.get(name), (mine.has(name) ? mine : now).get(name)) || !gives()) return false;
    gave = true;
    return now.has(name);
  };
  // The order is mine if I changed it, and else theirs. What only the other one has goes after what it stood after there.
  const both = (list: Map<string, unknown>) => [...list.keys()].filter((name) => was.has(name) && mine.has(name));
  const [lead, other] = same(both(was), both(mine)) ? [now, mine] : [mine, now];
  const order = [...lead.keys()].filter(stay);
  let after = -1;
  for (const name of other.keys()) {
    if (!stay(name)) continue;
    const at = order.indexOf(name);
    if (at >= 0) { after = at; continue; }
    after += 1;
    // Behind what the first of the two put in there.
    while (after < order.length && !was.has(order[after]!) && !other.has(order[after]!)) after += 1;
    order.splice(after, 0, name);
  }
  const list = order.map((name) => {
    const [first, second, third] = [was.get(name), mine.get(name), now.get(name)];
    if (third === undefined) return second;
    if (second === undefined || first === undefined || typeof third !== 'object') return third;
    const { set, kept } = bring(first as Fields, second as Fields, third as Fields, gives);
    if (kept.some((key) => !same((second as Fields)[key], (first as Fields)[key]))) gave = true;
    return { ...third, ...set };
  });
  return { list, gave };
}

// --- A record --------------------------------------------------------------------------

/**
 * What a change comes to on a record that others changed since.
 * `was`: the values its writer had before them. One that is not known counts as what stands there.
 * `gives`: whether this writer gives way where both chose, or rewrote the same words.
 * `over`: what somebody's words had to give way to the other's, and whose they were.
 */
export function bring(was: Fields, mine: Fields, now: Fields, gives: (field: string) => boolean = () => false): { set: Fields; over: Record<string, { words: string; mine: boolean }>; kept: string[] } {
  const set: Fields = {};
  const over: Record<string, { words: string; mine: boolean }> = {};
  const kept: string[] = [];
  for (const [key, my] of Object.entries(mine)) {
    const [before, there] = [was[key], now[key]];
    if (!(key in was) || same(before, there) || same(my, there)) { set[key] = my; continue; }
    // Not touched here, though it was sent along.
    if (same(my, before)) { set[key] = there; kept.push(key); continue; }
    const field = plain(key);
    if (LISTS.has(field) && [before ?? [], my, there ?? []].every(Array.isArray)) {
      const { list, gave } = mixLists((before ?? []) as unknown[], my as unknown[], (there ?? []) as unknown[], () => gives(key));
      set[key] = list;
      if (gave) kept.push(key);
      continue;
    }
    const written = WORDS.has(field) || LINES.has(field);
    const both = written && [before ?? '', my, there ?? ''].every((value) => typeof value === 'string')
      ? mixWords(String(before ?? ''), String(my), String(there ?? ''), LINES.has(field)) : null;
    if (both !== null) { set[key] = both; continue; }
    const yields = gives(key);
    set[key] = yields ? there : my;
    if (yields) kept.push(key);
    const lost = String((yields ? my : there) ?? '');
    // Half of a word that stands there whole is no loss.
    if (written && lost.trim() && !holds(String(set[key] ?? ''), lost)) over[key] = { words: lost, mine: yields };
  }
  return { set, over, kept };
}

/**
 * What a change was made of whose writer went on with it, once an earlier part of it is there: that part as they
 * `made` it, and what they had seen of others by then.
 */
export const wentOn = (made: { was: Fields; set: Fields }, was: Fields): Fields =>
  ({ ...made.set, ...was, ...bring(made.was, Object.fromEntries(Object.entries(made.set).filter(([key]) => key in was)), was).set });

/** Some of a record, by name. A translation nobody wrote yet is empty. */
export const pick = (record: Fields, keys: string[]): Fields => Object.fromEntries(keys.map((key) => [key, record[key] ?? (key.includes(':') ? '' : null)]));
