// What one board has that another had not, in the words on it, for whoever is
// asked to keep the change or take it back.

import type { Board, Item, Line, Node } from './board.ts';

/**
 * `words`: what is new, or what went. `was`: what stood there before. `on`: the
 * thing it stands on, where that is a line of one. `to`: where it went to.
 */
export interface BoardChange { kind: 'added' | 'removed' | 'changed' | 'went' | 'moved'; words: string; was?: string; on?: string; to?: string }

const linesOf = (item: Item) => (item.text ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
function named(item: Item, board: Board): string {
  const [first] = linesOf(item);
  if (first) return first;
  if (item.kind !== 'line') return item.kind;
  const { from, to } = item as Line;
  const [a, b] = [from, to].map((end) => { const at = board.items.find((one) => one.id === end); return at && at.kind !== 'line' ? named(at, board) : '·'; });
  return `${a} → ${b}`;
}
/** Those of `all` that `others` has not as often. */
function beyond(all: string[], others: string[]): string[] {
  const left = [...others];
  return all.filter((one) => { const at = left.indexOf(one); if (at < 0) return true; left.splice(at, 1); return false; });
}

export function boardSaid(before: Board, after: Board): BoardChange[] {
  const was = new Map(before.items.map((item) => [item.id, item]));
  const is = new Map(after.items.map((item) => [item.id, item]));
  const out: BoardChange[] = [];
  /** Lines of words that went from a thing that is still there, or came to one. */
  const [went, came]: [{ words: string; id: string; on: string }[], { words: string; id: string; on: string }[]] = [[], []];
  for (const item of after.items) {
    const old = was.get(item.id);
    if (!old) { out.push({ kind: 'added', words: named(item, after) }); continue; }
    const [then, now] = [linesOf(old), linesOf(item)];
    const [gone, fresh] = [beyond(then, now), beyond(now, then)];
    const on = named(item, after);
    went.push(...gone.map((words) => ({ words, id: item.id, on })));
    came.push(...fresh.map((words) => ({ words, id: item.id, on })));
    if (gone.length || fresh.length) continue;
    const [{ x, y, w, h }, { x: nx, y: ny, w: nw, h: nh }] = [old as Node, item as Node];
    if (x !== nx || y !== ny || w !== nw || h !== nh) out.push({ kind: 'moved', words: on });
    else if (JSON.stringify(old) !== JSON.stringify(item)) out.push({ kind: 'changed', words: on });
  }
  for (const item of before.items) if (!is.has(item.id)) out.push({ kind: 'removed', words: named(item, before) });
  // A line of one that now stands on another went there. No thing has one line both among those that went from it and those that came.
  const waiting = new Map<string, number[]>();
  came.forEach(({ words }, at) => waiting.set(words, [...(waiting.get(words) ?? []), at]));
  const paired = new Set<object>();
  for (const one of went) {
    const at = waiting.get(one.words)?.shift();
    if (at === undefined) continue;
    out.push({ kind: 'went', words: one.words, on: one.on, to: came[at]!.on });
    paired.add(one).add(came[at]!);
  }
  // One line for one line, on one thing, was written over.
  const alone = (lines: typeof went) => {
    const by = new Map<string, typeof went>();
    for (const one of lines) if (!paired.has(one)) by.set(one.id, [...(by.get(one.id) ?? []), one]);
    return by;
  };
  const [lost, got] = [alone(went), alone(came)];
  for (const [id, gone] of lost) {
    const fresh = got.get(id) ?? [];
    if (gone.length !== 1 || fresh.length !== 1) continue;
    const on = fresh[0]!.on === fresh[0]!.words ? {} : { on: fresh[0]!.on };
    out.push({ kind: 'changed', words: fresh[0]!.words, was: gone[0]!.words, ...on });
    paired.add(gone[0]!).add(fresh[0]!);
  }
  for (const one of went) if (!paired.has(one)) out.push({ kind: 'removed', words: one.words, on: one.on });
  for (const one of came) if (!paired.has(one)) out.push({ kind: 'added', words: one.words, on: one.on });
  return out;
}
