// Where the lines of a board take hold and where their words stand, so that no
// two that go different ways lie on each other and no words lie under a thing.
// Only numbers, so that it can be asked where there is no browser.

import type { End, Line, Side } from './board.ts';

export interface Box { x: number; y: number; w: number; h: number; kind?: string; radius?: number | undefined }
export interface Point { x: number; y: number }
/** By which side an end takes hold, and how far along it from the middle. */
export interface Hold { side: Side; by: number }
export interface Holds { from?: Hold; to?: Hold }

const across = (side: Side) => side === 'left' || side === 'right';
const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const middle = ({ x, y, w, h }: Box): Point => ({ x: x + w / 2, y: y + h / 2 });

/** The room between two, sideways and up: below nothing where they overlap that way. */
export const gaps = (a: Box, b: Box): [number, number] => [Math.max(b.x - a.x - a.w, a.x - b.x - b.w), Math.max(b.y - a.y - a.h, a.y - b.y - b.h)];

/** The middle of a side of a box. */
export const hand = ({ x, y, w, h }: Box, side: Side): Point => ({ x: side === 'left' ? x : side === 'right' ? x + w : x + w / 2, y: side === 'top' ? y : side === 'bottom' ? y + h : y + h / 2 });

/** A line runs at least this far out from a side before it can turn. */
const STUB = 24;
const ahead = (side: Side, from: Point, to: Point): boolean => (side === 'right' ? to.x - from.x : side === 'left' ? from.x - to.x : side === 'top' ? from.y - to.y : to.y - from.y) >= STUB;

/** Whether a line can leave `a` by one side and reach `b` by the other without turning back on itself, as it may have to once one of the two was moved. */
export const fits = (a: Box, b: Box, from: Side, to: Side): boolean => from === to || (ahead(from, hand(a, from), hand(b, to)) && ahead(to, hand(b, to), hand(a, from)));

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
    const [first, ...rest] = group.toSorted((a, b) => Math.abs(a.off) - Math.abs(b.off) || a.line - b.line);
    const side = across(group[0]!.side) ? box.h : box.w;
    // The last of those on one hand of the middle is still on the side.
    const later = rest.filter((one) => one.off >= first!.off).length;
    const step = Math.min(24, side / 4, side / 2 / Math.max(1, later, rest.length - later));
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
      if (by === undefined && straight) {
        const theirs = moved.get(`${at} ${other}`);
        // Only where this side reaches that far.
        const box = boxOf(line[end], boxes)!;
        if (theirs !== undefined && Math.abs(theirs) <= (across(side) ? box.h : box.w) / 2) by = theirs;
      }
      const figure = !line[`${end}Side`] && across(side) && boxOf(line[end], boxes)!.kind === 'actor';
      if (by !== undefined || figure) held[end] = { side, by: by ?? 0 };
    }
    if (held.from || held.to) out.set(line.id, held);
  });
  return out;
}

/** Around a thing as it is seen, turned by so many degrees about its middle. */
export function turned<Held extends { x: number; y: number; w: number; h: number }>(box: Held, degrees = 0): Held {
  if (!(degrees % 360)) return box;
  const [sin, cos] = [Math.abs(Math.sin((degrees * Math.PI) / 180)), Math.abs(Math.cos((degrees * Math.PI) / 180))];
  // A hair off a whole number is that number: a quarter turn swaps the sides.
  const [w, h] = [box.w * cos + box.h * sin, box.w * sin + box.h * cos].map((side) => Math.round(side * 1000) / 1000) as [number, number];
  return { ...box, x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

// --- Words ----------------------------------------------------------------------------------------

const HAN = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/u;
const PICTURE = /\p{Extended_Pictographic}/u;
const FLAG = /\p{Regional_Indicator}/u;
const UNSEEN = /[\ufe0f\p{Emoji_Modifier}]/u;

/** About how long a line of words is, by what a Han letter, a space and any other take of it. A picture is as wide as a Han letter and a little more, however many code points make it. */
export function lengthOf(text: string, han: number, letter: number, space = letter): number {
  let sum = 0;
  for (const one of taking(text)) sum += HAN.test(one) ? han : one === ' ' ? space : FLAG.test(one) ? han * 0.6 : isPicture(one) ? han * 1.2 : letter;
  return sum;
}

export const isPicture = (one: string): boolean => PICTURE.test(one) && one > '\u2000';

/** The code points that take room of their own: not what only says how the one before looks, nor what is joined into one picture with it. */
export function* taking(text: string): Generator<string> {
  let joined = false;
  for (const one of text) {
    if (one === '\u200d') { joined = true; continue; }
    if (joined && PICTURE.test(one)) { joined = false; continue; }
    joined = false;
    if (!UNSEEN.test(one)) yield one;
  }
}

const said = (line: string) => lengthOf(line, 12, 6.5);
/** As long as the words on a line get before they go onto the next. */
const BROADEST = 220;
/** The words of a line of the board as they are written on it: a long one in several lines, broken between words or Han letters. */
export function wrapped(text: string): string {
  return text.split('\n').map((line) => {
    if (said(line) <= BROADEST) return line;
    const out = [''];
    for (const token of line.match(new RegExp(`${HAN.source}|\\s+|(?:(?!${HAN.source})\\S)+`, 'gu')) ?? []) {
      if (said(out.at(-1)! + token) <= BROADEST) out[out.length - 1] += token;
      else if (said(token) <= BROADEST) { if (token.trim()) out.push(token); }
      // Longer than a line by itself, it is broken wherever a line is full, though not within a sign made of several, as a flag is.
      else for (const { segment: letter } of new Intl.Segmenter().segment(token)) { if (said(out.at(-1)! + letter) > BROADEST) out.push(letter); else out[out.length - 1] += letter; }
    }
    return out.map((one) => one.trim()).filter(Boolean).join('\n');
  }).join('\n');
}

/** About how much room the words of a line take: they are 12 high. */
export const labelSize = (text: string): [number, number] => {
  const lines = wrapped(text).split('\n');
  return [Math.ceil(Math.max(...lines.map(said))) + 6, lines.length * 15 + 2];
};

const meets = (at: Point, [w, h]: [number, number], boxes: readonly Box[]) =>
  boxes.some((box) => at.x + w / 2 > box.x && at.x - w / 2 < box.x + box.w && at.y + h / 2 > box.y && at.y - h / 2 < box.y + box.h);
const under = (at: Point, [w, h]: [number, number], others: readonly Point[]) =>
  others.some((point) => Math.abs(point.x - at.x) < w / 2 && Math.abs(point.y - at.y) < h / 2);

/** As far apart as the points along a line are, and the most there are of them on one board: the words of each line are held against all of them. */
const [APART, MOST_POINTS] = [4, 25_000];
/** Into how many steps each line of these lengths is cut, or none where that would take too long. */
export function samplesOf(lengths: readonly number[]): number[] {
  const steps = lengths.map((length) => Math.max(1, Math.ceil(length / APART)));
  return steps.reduce((sum, one) => sum + one, 0) > MOST_POINTS ? [] : steps;
}

/** Along the line, the middle first. */
const ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78, 0.14, 0.86];

/**
 * Where the words of a line are clear of every thing and of the words of other
 * lines: along it, or else beside its middle. Where there is room, no other line
 * runs through them either. `point`: the place so far along it. `others`: points
 * along the other lines, close together.
 */
export function labelPlace(point: (ratio: number) => Point, size: [number, number], boxes: readonly Box[], others: readonly Point[] = []): { distance: number; offset?: Point } {
  const [w, h] = size;
  const tries = [
    ...ALONG.map((distance) => ({ distance, at: point(distance), offset: undefined as Point | undefined })),
    ...ALONG.flatMap((distance) => {
      const on = point(distance);
      return [{ x: -(w / 2 + 4), y: 0 }, { x: w / 2 + 4, y: 0 }, { x: 0, y: -(h / 2 + 4) }, { x: 0, y: h / 2 + 4 }].map((offset) => ({ distance, at: { x: on.x + offset.x, y: on.y + offset.y }, offset }));
    }),
  ];
  const free = tries.filter(({ at }) => !meets(at, size, boxes));
  const found = free.find(({ at }) => !under(at, size, others)) ?? free[0];
  return found ? { distance: found.distance, ...(found.offset ? { offset: found.offset } : {}) } : { distance: 0.5 };
}
