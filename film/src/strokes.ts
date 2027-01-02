// The three lines drawn on the board, when each is drawn, and where the pencil is. The picture of
// the line and the cursor that draws it are made from here, so they cannot part.

import { through, upTo, type Point } from './path.ts';
import timeline from './timeline.json';

/** The ridge of the hill on the cover, by hand. */
const RIDGE = through([
  [150, 470], [215, 425], [262, 405], [318, 322], [352, 300], [378, 318], [424, 262], [462, 250], [500, 292],
  [546, 300], [580, 352], [622, 362], [668, 404], [722, 418], [790, 466],
]);
const MIST = through([[230, 452], [300, 432], [352, 456], [428, 430], [500, 458], [566, 436], [632, 452], [700, 440]]);
const SUN = through(Array.from({ length: 14 }, (_, i): Point => {
  const a = -Math.PI / 2 + (i / 12) * Math.PI * 2;
  return [660 + Math.cos(a) * 34, 268 + Math.sin(a) * 34];
}));

export const LINES = [RIDGE, MIST, SUN].map((points, i) => {
  const [from, to] = timeline.stroke.lines[i]!;
  return { points, from: from!, to: to! };
});

type Ease = (v: number) => number;
const part = (t: number, from: number, to: number, ease: Ease) => ease(Math.max(0, Math.min(1, (t - from) / (to - from))));

/** What of each line is drawn at `t`, and where the pencil is: at the end of the line it draws, or on its way to the next. */
export function pencil(t: number, ease: Ease): { shown: (Point[] | null)[]; tip: Point } {
  const drawn = LINES.map(({ points, from, to }) => (t > from ? upTo(points, part(t, from, to, ease)) : null));
  let tip: Point = LINES[0]!.points[0]!;
  LINES.forEach(({ points, from }, i) => {
    const before = LINES[i - 1];
    if (drawn[i]) tip = drawn[i]!.end;
    else if (before && t > before.to) {
      const [x, y] = before.points.at(-1)!;
      const p = part(t, before.to, from, ease);
      tip = [x + (points[0]![0] - x) * p, y + (points[0]![1] - y) * p];
    }
  });
  return { shown: drawn.map((line) => line?.shown ?? null), tip };
}
