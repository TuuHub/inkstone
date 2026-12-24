// Two that change one record. A change is what its writer made of what they had
// before them, so it is not the new value that counts but the difference, and
// that is brought to what stands there now. Nobody's tag, author or word goes
// because somebody else put in theirs.

import { contains, mergeText } from './words.ts';

export type Fields = Record<string, unknown>;
/** `list`: put in and taken out thing by thing. `text`: written word by word. `lines`: written line by line. */
export type Kind = 'list' | 'text' | 'lines';

export interface MergeOptions {
  /** How a field is written. One without a kind is a single choice. Also asked for the fields of what is in a list. */
  kindOf: (field: string) => Kind | undefined;
  /** What a thing in a list goes by, to know it again when it has changed. Its `id` or its `key` by itself. */
  nameOf?: (thing: Fields) => string | undefined;
}
export interface Merged {
  /** What to write. */
  set: Fields;
  /** The words that had to give way, and whether they were mine. */
  over: Record<string, { words: string; mine: boolean }>;
  /** The fields in which something of mine did not come through, since theirs stands. */
  kept: string[];
}
export interface Merge {
  /**
   * What a change comes to on a record that others changed since.
   * `was`: the values its writer had before them. One that is not known counts as what stands there.
   * `gives`: whether this writer gives way where both chose, or rewrote the same words. Otherwise mine stands.
   */
  mergeRecord(was: Fields, mine: Fields, theirs: Fields, gives?: (field: string) => boolean): Merged;
  /**
   * What a change was made of whose writer went on with it, once an earlier part of it is there: that part as they
   * `made` it, and what they had seen of others by then.
   */
  rebase(made: { was: Fields; set: Fields }, was: Fields): Fields;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

/** How records of one shape are brought together. */
export function createMerge({ kindOf, nameOf = ({ id, key }) => (id ?? key) as string | undefined }: MergeOptions): Merge {
  /** The second of one name is not the first. */
  function named(list: readonly unknown[]): Map<string, unknown> {
    const all = new Map<string, unknown>();
    for (const thing of list) {
      let name = String(typeof thing === 'object' && thing !== null ? nameOf(thing as Fields) ?? JSON.stringify(thing) : thing);
      while (all.has(name)) name += '+';
      all.set(name, thing);
    }
    return all;
  }

  /** `gave`: whether something of mine in there gave way to theirs. `lost`: the words that had to. */
  function mixLists(before: readonly unknown[], my: readonly unknown[], there: readonly unknown[], gives: () => boolean): { list: unknown[]; gave: boolean; lost: string[] } {
    const [was, mine, theirs] = [named(before), named(my), named(there)];
    let gave = false;
    const lost: string[] = [];
    const stay = (name: string) => {
      if (!was.has(name)) return mine.has(name) || theirs.has(name);
      if (mine.has(name) === theirs.has(name)) return mine.has(name);
      // Thrown out by one, while the other was at work on it.
      if (same(was.get(name), (mine.has(name) ? mine : theirs).get(name))) return false;
      if (!gives()) return mine.has(name);
      gave = true;
      return theirs.has(name);
    };
    // The order is mine if I changed it, and else theirs. What only the other one has goes after what it stood after there.
    const both = (list: Map<string, unknown>) => [...list.keys()].filter((name) => was.has(name) && mine.has(name));
    const [lead, other] = same(both(was), both(mine)) ? [theirs, mine] : [mine, theirs];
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
      const [first, second, third] = [was.get(name), mine.get(name), theirs.get(name)];
      if (third === undefined) return second;
      if (second === undefined || typeof third !== 'object') return third;
      // Where both put in one of this name, neither had anything before them.
      const before = (first ?? Object.fromEntries(Object.keys(second as Fields).map((key) => [key, undefined]))) as Fields;
      const { set, over, kept } = mergeRecord(before, second as Fields, third as Fields, gives);
      if (kept.some((key) => !same((second as Fields)[key], before[key]))) gave = true;
      lost.push(...Object.values(over).map(({ words }) => words));
      return { ...third, ...set };
    });
    return { list, gave, lost };
  }

  function mergeRecord(was: Fields, mine: Fields, theirs: Fields, gives: (field: string) => boolean = () => false): Merged {
    const set: Fields = {};
    const over: Merged['over'] = {};
    const kept: string[] = [];
    for (const [key, my] of Object.entries(mine)) {
      const [before, there] = [was[key], theirs[key]];
      if (!(key in was) || same(before, there) || same(my, there)) { set[key] = my; continue; }
      // Not touched here, though it was sent along.
      if (same(my, before)) { set[key] = there; kept.push(key); continue; }
      const kind = kindOf(key);
      if (kind === 'list' && [before ?? [], my, there ?? []].every(Array.isArray)) {
        const { list, gave, lost } = mixLists((before ?? []) as unknown[], my as unknown[], (there ?? []) as unknown[], () => gives(key));
        set[key] = list;
        if (gave) kept.push(key);
        if (lost.length) over[key] = { words: lost.join('\n'), mine: gives(key) };
        continue;
      }
      const written = kind === 'text' || kind === 'lines';
      const both = written && [before ?? '', my, there ?? ''].every((value) => typeof value === 'string')
        ? mergeText(String(before ?? ''), String(my), String(there ?? ''), { lines: kind === 'lines' }) : null;
      if (both !== null) { set[key] = both; continue; }
      const yields = gives(key);
      set[key] = yields ? there : my;
      if (yields) kept.push(key);
      const lost = String((yields ? my : there) ?? '');
      // Half of a word that stands there whole is no loss.
      if (written && lost.trim() && !contains(String(set[key] ?? ''), lost)) over[key] = { words: lost, mine: yields };
    }
    return { set, over, kept };
  }

  return {
    mergeRecord,
    rebase: (made, was) => ({ ...made.set, ...was, ...mergeRecord(made.was, Object.fromEntries(Object.entries(made.set).filter(([key]) => key in was)), was).set }),
  };
}
