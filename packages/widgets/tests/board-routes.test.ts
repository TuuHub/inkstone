import { expect, test } from 'bun:test';

import { holds, labelPlace, labelSize, type Box } from '../src/board-routes.ts';
import type { Line } from '../src/board.ts';

const box = (x: number, y: number, more: Partial<Box> = {}): Box => ({ x, y, w: 160, h: 72, ...more });
const line = (id: string, from: string, to: string, more: Partial<Line> = {}): Line => ({ id, kind: 'line', from, to, ...more });
const held = (lines: Line[], boxes: Record<string, Box>) => Object.fromEntries(holds(lines, new Map(Object.entries(boxes))));

test('a line that comes to a side another leaves by does not lie on it', () => {
  // As drawn by a tester: the way back reads as the other head of "saves".
  const boxes = { draft: box(240, 216), db: box(548, 216), fix: box(520, 500) };
  expect(held([line('save', 'draft', 'db'), line('back', 'fix', 'draft', { fromSide: 'top', toSide: 'right' })], boxes)).toEqual({ back: { to: { side: 'right', by: 18 } } });
});

test('there and back between two go side by side, and each stays straight', () => {
  expect(held([line('there', 'a', 'b'), line('back', 'b', 'a')], { a: box(0, 0), b: box(0, 200) })).toEqual({ back: { from: { side: 'top', by: 24 }, to: { side: 'bottom', by: 24 } } });
});

test('lines that all leave one side, or all come to it, stay as they are', () => {
  const boxes = { a: box(0, 0), b: box(-200, 200), c: box(200, 200), d: box(0, 200) };
  expect(held([line('1', 'a', 'b'), line('2', 'a', 'c'), line('3', 'a', 'd')], boxes)).toEqual({});
  expect(held([line('1', 'a', 'b'), line('2', 'c', 'b')], { a: box(0, 0), b: box(0, 200), c: box(300, 0) })).toEqual({});
});

test('a figure is taken hold of at a hand, and not where its name is', () => {
  expect(held([line('l', 'who', 'draft')], { who: box(48, 128, { w: 64, h: 112, kind: 'actor' }), draft: box(240, 260) })).toEqual({ l: { from: { side: 'right', by: 0 } } });
});

test('the words of a line are put where no thing lies on them', () => {
  // Down the left of three, 20 from them, as the way past the middle one goes.
  const boxes = [box(200, 0), box(200, 140), box(200, 280)];
  const along = (ratio: number) => ({ x: 180, y: 36 + 280 * ratio });
  const size = labelSize('跳过第二步');
  const { distance, offset } = labelPlace(along, size, boxes);
  const at = { x: along(distance).x + (offset?.x ?? 0), y: along(distance).y + (offset?.y ?? 0) };
  for (const one of boxes) expect(at.x + size[0] / 2 > one.x && at.y + size[1] / 2 > one.y && at.y - size[1] / 2 < one.y + one.h).toBe(false);
  expect(labelPlace(along, size, [])).toEqual({ distance: 0.5 });
});
