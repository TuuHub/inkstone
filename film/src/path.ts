// A line of the hand through some points, and where along it a moment is.

export type Point = [number, number];

/** Dense enough to be drawn as it is (Catmull and Rom, as the board itself does). */
export function through(points: Point[], steps = 16): Point[] {
  const at = (i: number): Point => points[Math.max(0, Math.min(points.length - 1, i))]!;
  const out: Point[] = [points[0]!];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 1; s <= steps; s += 1) {
      const u = s / steps;
      const one = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
      out.push([one(0), one(1)]);
    }
  }
  return out;
}

export const written = (line: Point[]): string => line.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** The part of a line that is drawn by now, and where its end is. */
export function upTo(line: Point[], part: number): { shown: Point[]; end: Point } {
  const lengths = line.map((p, i) => (i ? Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0));
  let left = lengths.reduce((sum, l) => sum + l, 0) * Math.max(0, Math.min(1, part));
  const shown: Point[] = [line[0]!];
  for (let i = 1; i < line.length; i += 1) {
    const l = lengths[i]!;
    const p = line[i]!;
    if (l >= left) {
      const q = line[i - 1]!;
      const u = l ? left / l : 0;
      const end: Point = [q[0] + (p[0] - q[0]) * u, q[1] + (p[1] - q[1]) * u];
      shown.push(end);
      return { shown, end };
    }
    left -= l;
    shown.push(p);
  }
  return { shown, end: line.at(-1)! };
}
