// What of one board is not as it is in another, for whoever is to see what was
// changed on it: which things came, which went, which are other than they were,
// and which of their words.

import { turned } from './board-routes.ts';
import type { Board, Item, Node } from './board.ts';

export interface BoardChanges {
  added: string[];
  /** As they were. */
  removed: Item[];
  /** Those that are on both and not the same, each as it was. */
  changed: Item[];
}

const same = (was: Item, now: Item): boolean => {
  const [a, b] = [was, now] as unknown as Record<string, unknown>[];
  return [...new Set([...Object.keys(a!), ...Object.keys(b!)])].every((key) => JSON.stringify(a![key]) === JSON.stringify(b![key]));
};

const meet = (a: Node, b: Node) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const covers = (a: Node, b: Node) => meet(turned(a, a.rotate), turned(b, b.rotate));

export function boardChanges(was: Board, now: Board): BoardChanges {
  const before = new Map(was.items.map((item) => [item.id, item]));
  const there = new Set(now.items.map((item) => item.id));
  // One a board brings looks other than it did where what it is made of does.
  const redrawn = (kind: string) => Object.hasOwn(now.parts ?? {}, kind) && JSON.stringify(was.parts?.[kind]) !== JSON.stringify(now.parts![kind]);
  // What lies on what is seen where two cover each other: the one of them that now lies on top is other than it was.
  // Frames lie under all else, whatever their place in the list.
  const place = new Map(was.items.map((item, at) => [item.id, at]));
  const stay = now.items.filter((item): item is Node => item.kind !== 'line' && place.has(item.id));
  const raised = new Set(stay.filter((item, at) => stay.slice(0, at).some((under) => place.get(under.id)! > place.get(item.id)! && (under.kind === 'frame') === (item.kind === 'frame') && covers(under, item))).map((item) => item.id));
  return {
    added: now.items.filter((item) => !before.has(item.id)).map((item) => item.id),
    removed: was.items.filter((item) => !there.has(item.id)),
    changed: now.items.flatMap((item) => { const old = before.get(item.id); return old && (!same(old, item) || redrawn(item.kind) || raised.has(item.id)) ? [old] : []; }),
  };
}

/** Beyond this, finding the lines in common costs more than it tells. */
const MOST = 250_000;

/** The lines of `a` that `b` does not have in the same order, and those of `b`. */
function apart(a: string[], b: string[]): [string[], string[]] {
  if (a.length * b.length > MOST) {
    const [one, other] = [new Set(a), new Set(b)];
    return [a.filter((line) => !other.has(line)), b.filter((line) => !one.has(line))];
  }
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) lengths[i]![j] = a[i] === b[j] ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
  }
  const [gone, come]: [string[], string[]] = [[], []];
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i += 1; j += 1; } else if (j >= b.length || (i < a.length && lengths[i + 1]![j]! >= lengths[i]![j + 1]!)) gone.push(a[i++]!);
    else come.push(b[j++]!);
  }
  return [gone, come];
}

/**
 * The words that are to stand beside a thing whose words changed: the lines that
 * went, and where there are several, as in a list or a column, those that came.
 * One line that came in place of one is read on the thing itself.
 */
export function wordChanges(was = '', now = ''): { gone: string[]; come: string[] } {
  const [a, b] = [was, now].map((text) => text.split('\n').filter((line) => line.trim())) as [string[], string[]];
  const [gone, come] = apart(a, b);
  return { gone, come: a.length > 1 || b.length > 1 ? come : [] };
}
