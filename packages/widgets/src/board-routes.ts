// Where the lines of a board take hold and where their words stand, so that no
// two that go different ways lie on each other and no words lie under a thing.
// Only numbers, so that it can be asked where there is no browser.

import type { End, Line, Side } from './board.ts';

export interface Box { x: number; y: number; w: number; h: number; kind?: string }
export interface Point { x: number; y: number }
/** By which side an end takes hold, and how far along it from the middle. */
export interface Hold { side: Side; by: number }
export interface Holds { from?: Hold; to?: Hold }

const across = (side: Side) => side === 'left' || side === 'right';
const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const middle = ({ x, y, w, h }: Box): Point => ({ x: x + w / 2, y: y + h / 2 });

/** The room between two, sideways and up: below nothing where they overlap that way. */
export const gaps = (a: Box, b: Box): [number, number] => [Math.max(b.x - a.x - a.w, a.x - b.x - b.w), Math.max(b.y - a.y - a.h, a.y - b.y - b.h)];

const boxOf = (end: End, boxes: Map<string, Box>): Box | undefined => (typeof end === 'string' ? boxes.get(end) : { x: end[0], y: end[1], w: 0, h: 0 });

/** The side of `a` that faces `b`, where one of them plainly does. A figure is taken hold of at a hand wherever it can be, for its name is under it. */
export function facing(a: Box, b: Box): Side | null {
  const [sideways, up] = gaps(a, b);
  const [from, to] = [middle(a), middle(b)];
  if (sideways >= 0 && (up < 0 || a.kind === 'actor')) return to.x > from.x ? 'right' : 'left';
  if (up >= 0 && sideways < 0) return to.y > from.y ? 'bottom' : 'top';
  return null;
}

interface Taken { line: number; end: 'from' | 'to'; side: Side; off: number; other: string }

/**
 * What has to be said of the ends that would not do by themselves. Where one
 * side of a thing has lines that come and lines that go, or two of one pair,
 * they would read as a single line with two heads: one stays in the middle and
 * the others move along the side.
 */
export function holds(lines: readonly Line[], boxes: Map<string, Box>): Map<string, Holds> {
  const groups = new Map<string, Taken[]>();
  const sides = lines.map((line) => Object.fromEntries((['from', 'to'] as const).map((end) => {
    const [own, other] = [line[end], line[end === 'from' ? 'to' : 'from']];
    const [a, b] = [boxOf(own, boxes), boxOf(other, boxes)];
    const side = typeof own !== 'string' || !a || !b ? null : line[`${end}Side`] ?? facing(a, b);
    return [end, side];
  })) as Record<'from' | 'to', Side | null>);
  lines.forEach((line, at) => {
    for (const end of ['from', 'to'] as const) {
      const side = sides[at]![end];
      if (!side) continue;
      const [a, b] = [middle(boxOf(line[end], boxes)!), middle(boxOf(line[end === 'from' ? 'to' : 'from'], boxes)!)];
      const key = `${String(line[end])}\u001f${side}`;
      const group = groups.get(key) ?? [];
      group.push({ line: at, end, side, off: across(side) ? b.y - a.y : b.x - a.x, other: String(line[end === 'from' ? 'to' : 'from']) });
      groups.set(key, group);
    }
  });

  const moved = new Map<string, number>();
  for (const group of groups.values()) {
    const mixed = group.some(({ end }) => end === 'from') && group.some(({ end }) => end === 'to');
    if (group.length < 2 || (!mixed && new Set(group.map(({ other }) => other)).size === group.length)) continue;
    const box = boxOf(lines[group[0]!.line]![group[0]!.end], boxes)!;
    const step = Math.min(24, (across(group[0]!.side) ? box.h : box.w) / 4);
    const [first, ...rest] = group.toSorted((a, b) => Math.abs(a.off) - Math.abs(b.off) || a.line - b.line);
    let [after, before] = [0, 0];
    for (const one of rest.toSorted((a, b) => Math.abs(a.off - first!.off) - Math.abs(b.off - first!.off) || a.line - b.line)) {
      const by = one.off >= first!.off ? (after += 1) * step : -(before += 1) * step;
      moved.set(`${one.line} ${one.end}`, by);
    }
  }

  const out = new Map<string, Holds>();
  lines.forEach((line, at) => {
    const held: Holds = {};
    for (const end of ['from', 'to'] as const) {
      const other = end === 'from' ? 'to' : 'from';
      const side = sides[at]![end];
      if (!side) continue;
      let by = moved.get(`${at} ${end}`);
      // A straight line stays straight: its other end moves as far.
      const straight = !line[`${end}Side`] && sides[at]![other] === OPPOSITE[side] && gaps(boxOf(line.from, boxes)!, boxOf(line.to, boxes)!)[across(side) ? 1 : 0] < 0;
      if (by === undefined && straight) by = moved.get(`${at} ${other}`);
      const figure = !line[`${end}Side`] && across(side) && boxOf(line[end], boxes)!.kind === 'actor';
      if (by !== undefined || figure) held[end] = { side, by: by ?? 0 };
    }
    if (held.from || held.to) out.set(line.id, held);
  });
  return out;
}

/** About how much room the words of a line take: they are 12 high. */
export const labelSize = (text: string): [number, number] => {
  const lines = text.split('\n');
  const long = (line: string) => [...line].reduce((sum, letter) => sum + (/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/u.test(letter) ? 12 : 6.5), 0);
  return [Math.ceil(Math.max(...lines.map(long))) + 6, lines.length * 15 + 2];
};

const meets = (at: Point, [w, h]: [number, number], boxes: readonly Box[]) =>
  boxes.some((box) => at.x + w / 2 > box.x && at.x - w / 2 < box.x + box.w && at.y + h / 2 > box.y && at.y - h / 2 < box.y + box.h);

/** Along the line, the middle first. */
const ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78, 0.14, 0.86];

/** Where the words of a line are clear of every thing: along it, or else beside its middle. `point`: the place so far along it. */
export function labelPlace(point: (ratio: number) => Point, size: [number, number], boxes: readonly Box[]): { distance: number; offset?: Point } {
  for (const distance of ALONG) if (!meets(point(distance), size, boxes)) return { distance };
  const [w, h] = size;
  for (const distance of ALONG) {
    const at = point(distance);
    for (const offset of [{ x: -(w / 2 + 4), y: 0 }, { x: w / 2 + 4, y: 0 }, { x: 0, y: -(h / 2 + 4) }, { x: 0, y: h / 2 + 4 }]) {
      if (!meets({ x: at.x + offset.x, y: at.y + offset.y }, size, boxes)) return { distance, offset };
    }
  }
  return { distance: 0.5 };
}
