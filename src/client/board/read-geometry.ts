// Points, boxes and outlines, in the units of the board.

export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }
export type Shape = 'rectangle' | 'ellipse' | 'diamond';

export const distance = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const centre = (box: Box): Pt => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
export const area = (box: Box) => box.w * box.h;

export function boxOf(points: Pt[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export const union = (boxes: Box[]) => boxOf(boxes.flatMap((b) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]));

export const contains = (outer: Box, inner: Box, slack = 1) =>
  inner.x >= outer.x - slack && inner.y >= outer.y - slack
  && inner.x + inner.w <= outer.x + outer.w + slack && inner.y + inner.h <= outer.y + outer.h + slack;

/** How far a point is from a box, nothing when it is in it. */
export const away = (p: Pt, box: Box) => Math.hypot(Math.max(box.x - p.x, 0, p.x - box.x - box.w), Math.max(box.y - p.y, 0, p.y - box.y - box.h));

export function toSegment(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

export const corners = (shape: Shape, { x, y, w, h }: Box): Pt[] => shape === 'diamond'
  ? [{ x: x + w / 2, y }, { x: x + w, y: y + h / 2 }, { x: x + w / 2, y: y + h }, { x, y: y + h / 2 }]
  : [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];

export function inside(p: Pt, shape: Shape, box: Box): boolean {
  const c = centre(box);
  const [u, v] = [Math.abs(p.x - c.x) / (box.w / 2 || 1), Math.abs(p.y - c.y) / (box.h / 2 || 1)];
  return shape === 'ellipse' ? u * u + v * v <= 1 : shape === 'diamond' ? u + v <= 1 : u <= 1 && v <= 1;
}

/** From a point to the outline of a shape, below zero when the point is in it. */
export function toOutline(p: Pt, shape: Shape, box: Box): number {
  let far: number;
  if (shape === 'ellipse') {
    const c = centre(box);
    const [dx, dy] = [p.x - c.x, p.y - c.y];
    const k = Math.hypot(dx / (box.w / 2 || 1), dy / (box.h / 2 || 1));
    far = k ? Math.abs(Math.hypot(dx, dy) * (1 - 1 / k)) : Math.min(box.w, box.h) / 2;
  } else {
    const at = corners(shape, box);
    far = Math.min(...at.map((a, i) => toSegment(p, a, at[(i + 1) % at.length]!)));
  }
  return inside(p, shape, box) ? -far : far;
}

/** Where the way from a point inside a shape to one outside it crosses the outline. */
export function crossing(from: Pt, to: Pt, shape: Shape, box: Box): Pt {
  let [a, b] = [from, to];
  for (let i = 0; i < 20; i++) {
    const half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (inside(half, shape, box)) a = half;
    else b = half;
  }
  return b;
}

/** Halfway along. */
export function halfway(points: Pt[]): Pt {
  let left = points.slice(1).reduce((sum, p, i) => sum + distance(p, points[i]!), 0) / 2;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const long = distance(a, b);
    if (long >= left && long) return { x: a.x + (b.x - a.x) * (left / long), y: a.y + (b.y - a.y) * (left / long) };
    left -= long;
  }
  return points[0]!;
}

/** The place on a line closest to a point: in which piece, and how far along the whole. */
export function nearest(points: Pt[], p: Pt): { on: Pt; piece: number; share: number } {
  const total = points.slice(1).reduce((sum, b, i) => sum + distance(b, points[i]!), 0) || 1;
  let best = { on: points[0]!, piece: 0, share: 0 };
  let [done, closest] = [0, Infinity];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i]!, points[i + 1]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = Math.hypot(dx, dy);
    const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (long * long))) : 0;
    const on = { x: a.x + t * dx, y: a.y + t * dy };
    const far = distance(p, on);
    if (far < closest) [closest, best] = [far, { on, piece: i, share: (done + t * long) / total }];
    done += long;
  }
  return best;
}

/** Leaves out the points that a line does without (Ramer, Douglas and Peucker). */
export function thin(points: Pt[], slack: number): Pt[] {
  if (points.length < 3) return points;
  const [first, last] = [points[0]!, points.at(-1)!];
  let [worst, at] = [0, 0];
  for (let i = 1; i < points.length - 1; i++) {
    const off = toSegment(points[i]!, first, last);
    if (off > worst) [worst, at] = [off, i];
  }
  if (worst <= slack) return [first, last];
  return [...thin(points.slice(0, at + 1), slack).slice(0, -1), ...thin(points.slice(at), slack)];
}

export const areaWithin = (points: Pt[]) => Math.abs(points.reduce((sum, a, i) => {
  const b = points[(i + 1) % points.length]!;
  return sum + a.x * b.y - b.x * a.y;
}, 0)) / 2;
