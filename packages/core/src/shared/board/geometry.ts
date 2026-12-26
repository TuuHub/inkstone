// Where things on a board are, worked out as Excalidraw does.

import type { Element } from './scene.ts';

export type Point = [number, number];
/** Left, top, right, bottom. */
export type Box = [number, number, number, number];
export type Curve = [Point, Point, Point, Point];

export const add = ([ax, ay]: Point, [bx, by]: Point): Point => [ax + bx, ay + by];
export const sub = ([ax, ay]: Point, [bx, by]: Point): Point => [ax - bx, ay - by];
export const times = ([x, y]: Point, by: number): Point => [x * by, y * by];
export const long = ([x, y]: Point) => Math.hypot(x, y);
export const mid = (a: Point, b: Point): Point => times(add(a, b), 0.5);
export const turned = (p: Point, around: Point, angle: number): Point => {
  if (!angle) return p;
  const [x, y] = sub(p, around);
  return add(around, [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]);
};

export const linear = (e: Element) => e.type === 'line' || e.type === 'arrow';
const byPoints = (e: Element) => linear(e) || e.type === 'freedraw';

export function boxOf(points: Point[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    if (x < left) left = x;
    if (y < top) top = y;
    if (x > right) right = x;
    if (y > bottom) bottom = y;
  }
  return left <= right ? [left, top, right, bottom] : [0, 0, 0, 0];
}

export const along = ([a, b, c, d]: Curve, t: number): Point => {
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * a[i]! + 3 * u * u * t * b[i]! + 3 * u * t * t * c[i]! + t * t * t * d[i]!) as Point;
};

/** A line or arrow piece by piece, from its own start. A rounded one goes through its points as rough.js draws it. */
export function curvesOf(e: Element): Curve[] {
  const p: Point[] = e.points ?? [];
  const rounded = !!e.roundness && !e.elbowed;
  return p.slice(1).map((end, i) => {
    const start = p[i]!;
    if (!rounded) return [start, add(start, times(sub(end, start), 1 / 3)), add(start, times(sub(end, start), 2 / 3)), end];
    return [start, add(start, times(sub(end, p[i - 1] ?? start), 1 / 6)), sub(end, times(sub(p[i + 2] ?? end, start), 1 / 6)), end];
  });
}

/** The box of an element before it is turned. */
export function ownBox(e: Element): Box {
  if (!byPoints(e)) return [e.x, e.y, e.x + e.width, e.y + e.height];
  const points = linear(e) && e.roundness && !e.elbowed
    ? curvesOf(e).flatMap((curve) => Array.from({ length: 21 }, (_, i) => along(curve, i / 20)))
    : e.points ?? [];
  const [left, top, right, bottom] = boxOf(points.length ? points : [[0, 0]]);
  return [e.x + left, e.y + top, e.x + right, e.y + bottom];
}

/** What it is turned around. */
export const centerOf = (e: Element): Point => {
  const [left, top, right, bottom] = ownBox(e);
  return [(left + right) / 2, (top + bottom) / 2];
};

/** The box of an element as it is seen. */
export function seenBox(e: Element): Box {
  const [left, top, right, bottom] = ownBox(e);
  const angle = e.angle ?? 0;
  if (!angle) return [left, top, right, bottom];
  const center = centerOf(e);
  if (e.type === 'ellipse') {
    const [a, b] = [(right - left) / 2, (bottom - top) / 2];
    const w = Math.hypot(a * Math.cos(angle), b * Math.sin(angle));
    const h = Math.hypot(a * Math.sin(angle), b * Math.cos(angle));
    return [center[0] - w, center[1] - h, center[0] + w, center[1] + h];
  }
  const corners: Point[] = byPoints(e) ? (e.points ?? []).map((p) => add([e.x, e.y], p))
    : e.type === 'diamond' ? [[center[0], top], [right, center[1]], [center[0], bottom], [left, center[1]]]
    : [[left, top], [right, top], [right, bottom], [left, bottom]];
  return boxOf(corners.map((p) => turned(p, center, angle)));
}

/** Where the line from the middle of a shape towards a point leaves it, `gap` further out. */
export function outline(shape: Element, towards: Point, gap: number): Point {
  const center = centerOf(shape);
  const angle = shape.angle ?? 0;
  const [dx, dy] = sub(turned(towards, center, -angle), center);
  const a = Math.abs(shape.width) / 2 + gap;
  const b = Math.abs(shape.height) / 2 + gap;
  const reach = shape.type === 'ellipse' ? Math.hypot(dx / a, dy / b)
    : shape.type === 'diamond' ? Math.abs(dx) / a + Math.abs(dy) / b
    : Math.max(Math.abs(dx) / a, Math.abs(dy) / b);
  return reach ? turned(add(center, [dx / reach, dy / reach]), center, angle) : center;
}

/** The middle of an arrow, which its label sits on. */
export function middleOf(e: Element): Point {
  const points: Point[] = e.points ?? [[0, 0]];
  const half = (points.length - 1) / 2;
  const at = Number.isInteger(half) ? points[half]! : curvesOf(e)[Math.floor(half)];
  if (!at) return [e.x, e.y];
  const local = typeof at[0] === 'number' ? at as Point : along(at as Curve, 0.5);
  return turned(add([e.x, e.y], local), centerOf(e), e.angle ?? 0);
}
