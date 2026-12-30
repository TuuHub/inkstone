import { beforeAll, expect, test } from 'bun:test';

import { holds, type Box, type Holds, type Point } from '../src/board-routes.ts';
import { loadWays, ways } from '../src/board-ways.ts';
import type { Line } from '../src/board.ts';

beforeAll(async () => {
  // Run with all the others, one of them may have left a window here, and the library's build for this machine refuses to be in one.
  const { window } = globalThis;
  Reflect.deleteProperty(globalThis, 'window');
  try {
    await loadWays();
  } finally {
    if (window) Object.assign(globalThis, { window });
  }
});

const box = (x: number, y: number, more: Partial<Box> = {}): Box => ({ x, y, w: 160, h: 72, ...more });
const line = (id: string, from: string, to: string, more: Partial<Line> = {}): Line => ({ id, kind: 'line', from, to, ...more });
const of = (lines: Line[], boxes: Record<string, Box>, titles: Box[] = [], held?: Map<string, Holds>) => ways(lines, new Map(Object.entries(boxes)), titles, held);

const stretches = (way: Point[]) => way.slice(1).map((to, at) => [way[at]!, to] as const);
/** Whether a stretch goes through a box, its edges not counted. */
const through = ([a, b]: readonly [Point, Point], of: Box) => Math.max(a.x, b.x) > of.x + 1 && Math.min(a.x, b.x) < of.x + of.w - 1
  && Math.max(a.y, b.y) > of.y + 1 && Math.min(a.y, b.y) < of.y + of.h - 1;
/** How far two stretches that go the same way lie on each other, or nearer than can be told apart. */
function shared(one: readonly [Point, Point], other: readonly [Point, Point]): number {
  const [across, along] = one[0].y === one[1].y ? ['y', 'x'] as const : ['x', 'y'] as const;
  if (other[0][across] !== other[1][across] || Math.abs(one[0][across] - other[0][across]) >= 6) return 0;
  const ends = (of: readonly [Point, Point]) => [Math.min(of[0][along], of[1][along]), Math.max(of[0][along], of[1][along])] as const;
  return Math.max(0, Math.min(ends(one)[1], ends(other)[1]) - Math.max(ends(one)[0], ends(other)[0]));
}
/** Right angles all the way, through nothing, and no two on each other. */
function readable(found: Map<string, Point[]>, boxes: Record<string, Box>) {
  const all = [...found].map(([id, way]) => ({ id, stretches: stretches(way) }));
  const wrong = all.flatMap(({ id, stretches }, at) => stretches.flatMap((stretch) => [
    ...(stretch[0].x !== stretch[1].x && stretch[0].y !== stretch[1].y ? [`${id} is slanted`] : []),
    ...Object.entries(boxes).filter(([, one]) => one.kind !== 'frame' && through(stretch, one)).map(([name]) => `${id} goes through ${name}`),
    ...all.slice(at + 1).flatMap((other) => (other.stretches.some((its) => shared(stretch, its) > 8) ? [`${id} lies on ${other.id}`] : [])),
  ]));
  expect(wrong).toEqual([]);
}

/** Three under one another, with lines that skip the middle one, both ways. */
const COLUMN = { a: box(200, 0), b: box(200, 160), c: box(200, 320) };
const BOTH = [line('ab', 'a', 'b'), line('bc', 'b', 'c'), line('ac', 'a', 'c'), line('ca', 'c', 'a'), line('again', 'a', 'c', { text: 'again' })];

test('lines go around what is between, in right angles, and none lies on another', () => {
  const found = of(BOTH, COLUMN);
  expect([...found.keys()].sort()).toEqual(['ab', 'again', 'ac', 'bc', 'ca'].sort());
  readable(found, COLUMN);
});

test('once a thing is moved, the ways are found anew and are still clear of it', () => {
  // Into the way of those that went around on one side.
  const moved = { ...COLUMN, b: box(360, 160), d: box(20, 160) };
  const found = of([...BOTH, line('db', 'd', 'b')], moved);
  expect(found.size).toBe(6);
  readable(found, moved);
  expect(found.get('db')).not.toEqual(of(BOTH, COLUMN).get('ab'));
});

test('a side that is said of an end is the one it takes', () => {
  const boxes = { a: box(0, 0), b: box(400, 0) };
  const way = of([line('l', 'a', 'b', { fromSide: 'top', toSide: 'bottom' })], boxes).get('l')!;
  expect([way[0], way.at(-1)]).toEqual([{ x: 80, y: 0 }, { x: 480, y: 72 }]);
  expect(way[1]!.y).toBeLessThan(0);
  readable(new Map([['l', way]]), boxes);
});

test('lines that take one side are side by side on it, and reach what is drawn', () => {
  // A decision's sides slope: an end beside the tip stands further in.
  const boxes = { q: box(200, 0, { h: 112, kind: 'diamond' }), x: box(200, 300) };
  const found = of([line('1', 'q', 'x', { fromSide: 'bottom', toSide: 'top' }), line('2', 'x', 'q', { fromSide: 'top', toSide: 'bottom' })], boxes);
  const at = [found.get('1')![0]!, found.get('2')!.at(-1)!];
  expect(at[0]!.x).not.toBe(at[1]!.x);
  for (const { x, y } of at) expect(Math.abs(Math.abs(x - 280) / 80 + Math.abs(y - 56) / 56 - 1)).toBeLessThan(0.03);
});

test('a figure is taken hold of at a hand, and the title of a frame is gone around', () => {
  const boxes = { who: box(48, 0, { w: 64, h: 112, kind: 'actor' }), draft: box(0, 300), all: box(-40, 150, { w: 400, h: 300, kind: 'frame' }) };
  const title = { x: -20, y: 168, w: 180, h: 1 };
  const way = of([line('l', 'who', 'draft')], boxes, [title]).get('l')!;
  expect([48, 112]).toContain(way[0]!.x);
  expect(stretches(way).filter((stretch) => through(stretch, { ...title, y: 160, h: 17 }))).toEqual([]);
});

test('a line to a point, to a frame or to itself has no way here, and what others lie on is a ground', () => {
  const boxes = { a: box(0, 0), f: box(300, 0, { kind: 'frame' }), ground: box(0, 200, { w: 600, h: 300 }), on: box(40, 240), too: box(360, 380) };
  const found = of([line('p', 'a', 'a'), line('f', 'a', 'f'), { id: 'point', kind: 'line', from: 'a', to: [500, 500] }, line('over', 'on', 'too')], boxes);
  expect([...found.keys()]).toEqual(['over']);
});

test('a line that comes in where another goes out does not cross it, and there and back are left to order themselves', () => {
  // As an agent drew it: the way back to the draft came in above what leaves it, across it.
  const boxes = { draft: box(240, 0), db: box(548, -16, { w: 144, h: 112 }), fix: box(520, 240) };
  const lines = [line('save', 'draft', 'db'), line('back', 'fix', 'draft', { fromSide: 'top', toSide: 'right' })];
  const found = of(lines, boxes, [], holds(lines, new Map(Object.entries(boxes))));
  expect(found.get('back')!.at(-1)!.y - found.get('save')![0]!.y).toBeGreaterThanOrEqual(12);
  // Here the offset that board-routes.ts gives would cross the two.
  const pair = { ask: box(32, 280, { h: 96, kind: 'diamond' }), again: box(256, 408, { h: 64 }) };
  const both = [line('no', 'ask', 'again', { fromSide: 'right', toSide: 'left' }), line('more', 'again', 'ask', { fromSide: 'top', toSide: 'right' })];
  const two = of(both, pair, [], holds(both, new Map(Object.entries(pair))));
  expect(two.get('more')!.at(-1)!.y).toBeLessThan(two.get('no')![0]!.y);
});

test('two that stand close are still joined in right angles', () => {
  // As lanes of an agent's were: 28px between, and the line from the one to the other came out knotted.
  const boxes = { ok: box(0, 0, { h: 112, kind: 'diamond' }), pay: box(0, 140, { h: 64 }), far: box(400, 0) };
  const found = of([line('pass', 'ok', 'pay', { fromSide: 'bottom', toSide: 'top' }), line('over', 'far', 'pay')], boxes);
  expect(found.get('pass')).toEqual([{ x: 80, y: 112 }, { x: 80, y: 140 }]);
  readable(found, boxes);
});
