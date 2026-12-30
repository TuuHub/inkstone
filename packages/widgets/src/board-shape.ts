// Things of a board sized and turned as one, and the points an outline goes
// through, to be moved one by one. Reckoned here and drawn elsewhere, so that it
// is the same for whoever does it.

import { Path } from '@antv/x6/es/geometry/index.js';

import type { Looks } from './board-looks.ts';
import type { Area, Item, Line, Node } from './board.ts';

export type Point = [x: number, y: number];
// Never a -0, which is another number to whoever compares.
const round = (value: number) => Math.round(value * 100) / 100 + 0;
const within = (value: number, least: number, most: number) => round(Math.max(least, Math.min(most, value)));

// --- All of them as one ----------------------------------------------------------------------------

/** How large the words of these are where nothing is said of it: the others size themselves by what is in them. */
const LETTERS: Record<string, number> = { heading: 20, text: 14, box: 14, oval: 14, rect: 14, rounded: 14, terminal: 14, ellipse: 14, diamond: 14, parallelogram: 14, hexagon: 14, cylinder: 14, document: 14, note: 14, actor: 14 };

/** What of its looks grows with it, `by` so much. */
function grown(item: Item, by: number): Looks {
  const { fontSize = item.text ? LETTERS[item.kind] : undefined, radius, strokeDash, shadow } = item as Node;
  // An outline has an edge without its being said (board-kinds/outline.ts).
  const strokeWidth = item.strokeWidth ?? (item.kind === 'path' && ((item as Node).fill ?? 'none') === 'none' ? 2 : item.stroke && item.kind === 'path' ? 1 : undefined);
  const [x, y, blur, ...colour] = shadow?.split(' ') ?? [];
  return {
    ...(fontSize === undefined ? {} : { fontSize: within(fontSize * by, 1, 1000) }),
    ...(strokeWidth === undefined ? {} : { strokeWidth: within(strokeWidth * by, 0, 200) }),
    ...(radius === undefined ? {} : { radius: within(radius * by, 0, 10_000) }),
    ...(strokeDash ? { strokeDash: strokeDash.split(/[ ,]+/u).map((one) => within(Number(one) * by, 0, 10_000)).join(' ') } : {}),
    ...(shadow ? { shadow: [...[x, y, blur].map((one) => round(Number(one) * by)), ...colour].join(' ') } : {}),
  };
}

/**
 * What lay in `from`, laid into `to`. Where it is as much wider as it is higher,
 * its edges and letters grow with it, as those of a picture do; pulled out one
 * way alone it only gets the room.
 */
export function scaled(items: readonly Item[], from: Area, to: Area): Item[] {
  const [sx, sy] = [to.w / Math.max(1e-6, from.w), to.h / Math.max(1e-6, from.h)];
  const even = Math.abs(sx - sy) < 1e-3 * Math.max(sx, sy);
  const put = ([x, y]: Point): Point => [round(to.x + (x - from.x) * sx), round(to.y + (y - from.y) * sy)];
  return items.map((item) => {
    const looks = even ? grown(item, sx) : {};
    if (item.kind === 'line') {
      const { from: begins, to: ends, ...rest } = item as Line;
      return { ...rest, from: typeof begins === 'string' ? begins : put(begins), to: typeof ends === 'string' ? ends : put(ends), ...looks };
    }
    const { x, y, w, h, rotate = 0 } = item as Node;
    // One that lies on its side grows higher where the rest grows wider.
    const lies = Math.abs(((rotate % 180) + 180) % 180 - 90) < 45;
    const [wide, high] = [Math.max(1, round(w * (lies ? sy : sx))), Math.max(1, round(h * (lies ? sx : sy)))];
    const [cx, cy] = put([x + w / 2, y + h / 2]);
    return { ...item, x: round(cx - wide / 2), y: round(cy - high / 2), w: wide, h: high, ...looks };
  });
}

const about = ([x, y]: Point, [cx, cy]: Point, degrees: number): Point => {
  const turn = (degrees * Math.PI) / 180;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  return [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
};

/** All of them turned about one point, as if they were one. */
export function turned(items: readonly Item[], middle: Point, degrees: number): Item[] {
  return items.map((item) => {
    if (item.kind === 'line') {
      const { from, to, ...rest } = item as Line;
      const put = (end: Line['from']) => (typeof end === 'string' ? end : about(end, middle, degrees).map(round) as Point);
      return { ...rest, from: put(from), to: put(to) };
    }
    const { x, y, w, h, rotate = 0, ...rest } = item as Node;
    const [cx, cy] = about([x + w / 2, y + h / 2], middle, degrees);
    const next = round((rotate + degrees) % 360);
    return { ...rest, x: round(cx - w / 2), y: round(cy - h / 2), w, h, ...(next ? { rotate: next } : {}) } as Node;
  });
}

// --- The points of an outline ----------------------------------------------------------------------

/** One point, and what the line is drawn towards on its way to it and from it. Without them it goes straight. All of it on the board. */
export interface Anchor { at: Point; into?: Point; out?: Point }
/** One line without a break. */
export interface Stroke { points: Anchor[]; closed: boolean }

const near = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02;

/** The points of an outline, where they lie on the board, also where it is turned or was sized since. */
export function strokesOf({ d = '', view, x, y, w, h, rotate = 0 }: Node): Stroke[] {
  const [wide, high] = view ?? [w, h];
  const middle: Point = [x + w / 2, y + h / 2];
  const put = (px: number, py: number): Point => about([x + (px * w) / wide, y + (py * h) / high], middle, rotate);
  // Of straight lines and curves alone, whatever it was written with.
  const said = Path.parse(d).serialize() ?? '';
  const strokes: Stroke[] = [];
  for (const [, letter, rest] of said.matchAll(/([MLCZ])([^MLCZ]*)/giu)) {
    const all = (rest!.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu) ?? []).map(Number);
    const points = Array.from({ length: all.length >> 1 }, (_, at) => put(all[at * 2]!, all[at * 2 + 1]!));
    const now = strokes.at(-1);
    if (letter === 'M') { strokes.push({ points: [{ at: points[0]! }], closed: false }); continue; }
    if (!now) continue;
    if (letter === 'Z') { now.closed = true; continue; }
    const last = now.points.at(-1)!;
    if (letter === 'L') { now.points.push({ at: points[0]! }); continue; }
    const [out, into, at] = points as [Point, Point, Point];
    if (!near(out, last.at)) last.out = out;
    now.points.push({ at, ...(near(into, at) ? {} : { into }) });
  }
  for (const stroke of strokes) {
    const [first, last] = [stroke.points[0]!, stroke.points.at(-1)!];
    // Drawn back to where it began, that is one point and not two.
    if (stroke.points.length > 2 && near(first.at, last.at) && stroke.closed) { stroke.points.pop(); if (last.into) first.into = last.into; }
  }
  return strokes.filter(({ points }) => points.length > 1);
}

/** The outline that goes through these, from its own corner, and where that is. Null where nothing is left to be drawn. */
export function outlineThrough(strokes: readonly Stroke[]): Pick<Node, 'x' | 'y' | 'w' | 'h'> & { d: string; view: [number, number] } | null {
  const drawn = strokes.filter(({ points }) => points.length > 1);
  if (!drawn.length) return null;
  const write = (cx: number, cy: number) => {
    const one = ([x, y]: Point) => `${round(x - cx)} ${round(y - cy)}`;
    return drawn.map(({ points, closed }) => {
      const to = (from: Anchor, next: Anchor) => (from.out || next.into ? `C${one(from.out ?? from.at)} ${one(next.into ?? next.at)} ${one(next.at)}` : `L${one(next.at)}`);
      const [first, last] = [points[0]!, points.at(-1)!];
      return `M${one(first.at)}${points.slice(1).map((next, at) => to(points[at]!, next)).join('')}${closed ? `${last.out || first.into ? to(last, first) : ''}Z` : ''}`;
    }).join('');
  };
  const box = Path.parse(write(0, 0)).bbox() ?? { x: drawn[0]!.points[0]!.at[0], y: drawn[0]!.points[0]!.at[1], width: 0, height: 0 };
  // A line that lies level has no height: it gets as much as can be taken hold of.
  const [w, h] = [Math.max(1, round(box.width)), Math.max(1, round(box.height))];
  return { x: round(box.x), y: round(box.y), w, h, d: write(round(box.x), round(box.y)), view: [w, h] };
}

/** An outline that goes through these instead. What it was turned by is in the points by now. */
export function bent(item: Node, strokes: readonly Stroke[]): Node | null {
  const outline = outlineThrough(strokes);
  if (!outline) return null;
  const { rotate: _, ...rest } = item;
  return { ...rest, ...outline };
}

const change = (strokes: readonly Stroke[], stroke: number, does: (points: Anchor[]) => Anchor[]): Stroke[] => strokes.map((one, at) => (at === stroke ? { ...one, points: does(one.points) } : one));
const by = (point: Point | undefined, dx: number, dy: number): Point | undefined => point && [point[0] + dx, point[1] + dy];

/** One point somewhere else, with what the line is drawn towards beside it. */
export const pointMoved = (strokes: readonly Stroke[], stroke: number, index: number, to: Point): Stroke[] => change(strokes, stroke, (points) => points.map((point, at) => {
  if (at !== index) return point;
  const [dx, dy] = [to[0] - point.at[0], to[1] - point.at[1]];
  const [into, out] = [by(point.into, dx, dy), by(point.out, dx, dy)];
  return { at: to, ...(into ? { into } : {}), ...(out ? { out } : {}) };
}));

/** What the line is drawn towards at a point. The other side turns with it, so that it stays round there, unless `alone`. */
export const handleMoved = (strokes: readonly Stroke[], stroke: number, index: number, side: 'into' | 'out', to: Point, alone = false): Stroke[] => change(strokes, stroke, (points) => points.map((point, at) => {
  if (at !== index) return point;
  const other = side === 'into' ? 'out' : 'into';
  const next: Anchor = { ...point, [side]: to };
  const [long, far] = [Math.hypot(to[0] - point.at[0], to[1] - point.at[1]), point[other] && Math.hypot(point[other][0] - point.at[0], point[other][1] - point.at[1])];
  if (!alone && far && long > 0.01) next[other] = [point.at[0] - ((to[0] - point.at[0]) * far) / long, point.at[1] - ((to[1] - point.at[1]) * far) / long];
  return next;
}));

/** A corner made round, and a round one made a corner. */
export const cornered = (strokes: readonly Stroke[], stroke: number, index: number): Stroke[] => {
  const { points, closed } = strokes[stroke]!;
  return change(strokes, stroke, () => points.map((point, at) => {
    if (at !== index) return point;
    if (point.into || point.out) return { at: point.at };
    const [before, after] = [points[at - 1] ?? (closed ? points.at(-1) : undefined), points[at + 1] ?? (closed ? points[0] : undefined)];
    const [a, b] = [before?.at ?? point.at, after?.at ?? point.at];
    // Along the way from the one before to the one after, as a line of the hand is drawn.
    const [dx, dy] = [(b[0] - a[0]) / 6, (b[1] - a[1]) / 6];
    return { at: point.at, ...(before ? { into: [point.at[0] - dx, point.at[1] - dy] as Point } : {}), ...(after ? { out: [point.at[0] + dx, point.at[1] + dy] as Point } : {}) };
  }));
};

export const pointGone = (strokes: readonly Stroke[], stroke: number, index: number): Stroke[] => change(strokes, stroke, (points) => points.filter((_, at) => at !== index)).filter(({ points }) => points.length > 1);

const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** A new point on the line, where it is nearest to `spot`: the line itself stays as it is. And which one that is. */
export function pointAdded(strokes: readonly Stroke[], spot: Point): { strokes: Stroke[]; stroke: number; index: number } {
  let best = { far: Infinity, stroke: 0, index: 0, t: 0 };
  for (const [stroke, { points, closed }] of strokes.entries()) {
    for (let index = 0; index < points.length - (closed ? 0 : 1); index += 1) {
      const [a, b] = [points[index]!, points[(index + 1) % points.length]!];
      const [p, q, r, s] = [a.at, a.out ?? a.at, b.into ?? b.at, b.at];
      for (let step = 1; step < 64; step += 1) {
        const t = step / 64;
        const at = a.out || b.into ? mix(mix(mix(p, q, t), mix(q, r, t), t), mix(mix(q, r, t), mix(r, s, t), t), t) : mix(p, s, t);
        const far = Math.hypot(at[0] - spot[0], at[1] - spot[1]);
        if (far < best.far) best = { far, stroke, index, t };
      }
    }
  }
  const { stroke, index, t } = best;
  return {
    stroke, index: index + 1,
    strokes: change(strokes, stroke, (points) => {
      const [a, b] = [points[index]!, points[(index + 1) % points.length]!];
      const [p, q, r, s] = [a.at, a.out ?? a.at, b.into ?? b.at, b.at];
      const next = points.map((point) => ({ ...point }));
      if (!a.out && !b.into) return next.toSpliced(index + 1, 0, { at: mix(p, s, t) });
      // Cut in two after de Casteljau.
      const [pq, qr, rs] = [mix(p, q, t), mix(q, r, t), mix(r, s, t)];
      const [into, out] = [mix(pq, qr, t), mix(qr, rs, t)];
      next[index]!.out = pq;
      next[(index + 1) % points.length]!.into = rs;
      return next.toSpliced(index + 1, 0, { at: mix(into, out, t), into, out });
    }),
  };
}
