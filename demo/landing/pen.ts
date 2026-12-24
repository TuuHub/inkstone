// What is written with a red pen on the first page. A stroke is a line through a
// few points, drawn as a broad nib draws it: wide across the nib and thin along it.

type Point = [x: number, y: number];
export interface Stroke { /** Its outline. */ shape: string; /** Its middle, along which it is uncovered. */ line: string; long: number }

const NIB = -38 * Math.PI / 180;
const [THIN, WIDE] = [1.5, 6.2];
const EACH = 22;

function through(points: Point[]): Point[] {
  const all = [points[0]!, ...points, points.at(-1)!];
  let line: Point[] = [];
  for (let at = 1; at < all.length - 2; at++) {
    const [a, b, c, d] = all.slice(at - 1, at + 3) as [Point, Point, Point, Point];
    for (let step = 0; step < EACH; step++) {
      const t = step / EACH;
      line.push([0, 1].map((of) => 0.5 * (2 * b[of]! + (c[of]! - a[of]!) * t + (2 * a[of]! - 5 * b[of]! + 4 * c[of]! - d[of]!) * t ** 2 + (3 * b[of]! - a[of]! - 3 * c[of]! + d[of]!) * t ** 3)) as Point);
    }
  }
  line.push(points.at(-1)!);
  // A hand does not turn as sharply as the points do.
  for (let round = 0; round < 3; round++) line = line.map((_, at) => { const near = Math.min(6, at, line.length - 1 - at); const beside = line.slice(at - near, at + near + 1); return [0, 1].map((of) => beside.reduce((sum, one) => sum + one[of]!, 0) / beside.length) as Point; });
  return line;
}

const short = (number: number) => String(Math.round(number * 10) / 10);
const at = ([x, y]: Point) => `${short(x)} ${short(y)}`;

export function stroke(points: Point[], pressing = 1): Stroke {
  const line = through(points);
  const last = line.length - 1;
  let [wide, long] = [0, 0];
  const sides = line.map(([x, y], on) => {
    const [from, to] = [line[Math.max(0, on - 1)]!, line[Math.min(last, on + 1)]!];
    const way = Math.atan2(to[1] - from[1], to[0] - from[0]);
    long += on ? Math.hypot(x - from[0], y - from[1]) : 0;
    const pressed = Math.min(1, 0.45 + on / last * 7, 0.3 + (1 - on / last) * 6);
    const here = (THIN + (WIDE - THIN) * Math.abs(Math.sin(way - NIB)) ** 1.3) * pressed * pressing;
    wide = on ? wide * 0.8 + here * 0.2 : here;
    return [[x - Math.sin(way) * wide / 2, y + Math.cos(way) * wide / 2], [x + Math.sin(way) * wide / 2, y - Math.cos(way) * wide / 2]] as [Point, Point];
  }).filter((_, on) => on % 7 === 0 || on === last);
  const around = [...sides.map(([left]) => left), ...sides.map(([, right]) => right).toReversed()];
  const middle = (one: Point, other: Point): Point => [(one[0] + other[0]) / 2, (one[1] + other[1]) / 2];
  return {
    shape: `M${at(around[0]!)}${around.slice(1).map((point, on) => `Q${at(point)} ${at(middle(point, around[(on + 2) % around.length]!))}`).join('')}Z`,
    line: `M${line.filter((_, on) => on % 11 === 0 || on === last).map(at).join('L')}`,
    long: Math.ceil(long) + 2,
  };
}

const some = (points: Point[], x: number, y = 0): Point[] => points.map(([across, down]) => [across + x, down + y]);
const one: Point[] = [[2, 16], [13, 4], [12, 30], [10, 60]];
const two: Point[] = [[1, 17], [8, 5], [20, 3], [27, 13], [21, 29], [9, 45], [1, 58], [14, 56], [33, 55]];
/** 1 + 1 = 2, in 236 by 72 from -4. */
export const SUM: Stroke[] = [
  some(one, 4, 2),
  [[40, 38], [55, 36.5], [73, 34]],
  [[58, 18], [57, 36], [55, 55]],
  some(one, 96),
  [[134, 30], [148, 28], [166, 27]],
  [[132, 45], [148, 44], [167, 42]],
  some(two, 196, -1),
].map((points) => stroke(points as Point[]));
/** And whoever looks it over agrees. */
export const TICK: Stroke = stroke([[258, 34], [272, 54], [286, 34], [310, 4]], 1.25);
/** Through a letter, in 60 by 60. */
export const STRUCK: Stroke = stroke([[1, 41], [16, 33], [38, 27], [59, 14]], 1.7);
