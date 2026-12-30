import { expect, test } from 'bun:test';

import { fits, holds, labelPlace, labelSize, lengthOf, samplesOf, turned, wrapped, type Box } from '../src/board-routes.ts';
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

test('nor where another line runs or other words are, where there is room beside', () => {
  // Down the page, with another line on the same way for all of it.
  const along = (ratio: number) => ({ x: 100, y: 300 * ratio });
  const others = Array.from({ length: 76 }, (_, at) => ({ x: 100, y: at * 4 }));
  const size = labelSize('读写');
  const { offset } = labelPlace(along, size, [], others);
  expect(Math.abs(offset!.x)).toBeGreaterThanOrEqual(size[0] / 2);
  // Another line's words are in the way as a thing is: these take another place along.
  const words = { x: 100 - size[0] / 2, y: 150 - size[1] / 2, w: size[0], h: size[1] };
  expect(labelPlace(along, size, [words])).not.toEqual({ distance: 0.5 });
});

test('long words of a line go onto several lines, and a picture is measured as one however it is written', () => {
  const long = wrapped('这是一条很长很长的连线说明，写了整整两句话，好让它必须分成几行才放得下 and_a_word_without_end_that_is_longer_than_any_line_could_be_at_all');
  expect(long.split('\n').length).toBeGreaterThan(2);
  for (const line of long.split('\n')) expect(lengthOf(line, 12, 6.5)).toBeLessThanOrEqual(220);
  expect(long.replaceAll(/\s/gu, '')).toBe('这是一条很长很长的连线说明，写了整整两句话，好让它必须分成几行才放得下and_a_word_without_end_that_is_longer_than_any_line_could_be_at_all');
  expect(wrapped('yes')).toBe('yes');
  expect(labelSize(long)[1]).toBe(long.split('\n').length * 15 + 2);
  // Seven code points, one picture; two, one flag.
  expect(lengthOf('👨‍👩‍👧‍👦', 12, 6.5)).toBeCloseTo(14.4);
  expect(lengthOf('🇨🇳', 12, 6.5)).toBeCloseTo(14.4);
  expect(lengthOf('👍🏽❤️', 12, 6.5)).toBeCloseTo(28.8);
});

test('sides fit while the line need not turn back from them', () => {
  const [a, above, beside] = [box(0, 200), box(0, 0), box(300, 230)];
  expect([fits(a, above, 'top', 'bottom'), fits(a, above, 'bottom', 'top'), fits(a, above, 'right', 'right')]).toEqual([true, false, true]);
  expect([fits(a, beside, 'right', 'left'), fits(a, beside, 'bottom', 'top')]).toEqual([true, false]);
});

test('the words of a line keep off a line beside it, and off a thing before a line', () => {
  // As a run drew it: "fine" lay across the way back, 9px beside its own.
  const along = (ratio: number) => ({ x: 100, y: 400 * ratio });
  const beside = Array.from({ length: 101 }, (_, at) => ({ x: 109, y: at * 4 }));
  const size = labelSize('没问题');
  const { distance, offset } = labelPlace(along, size, [], beside);
  expect(along(distance).x + (offset?.x ?? 0) + size[0] / 2).toBeLessThanOrEqual(109);
  // Lines all about it: a thing is still worse to lie on than a line.
  const about = Array.from({ length: 61 }, (_, x) => Array.from({ length: 101 }, (__, y) => ({ x: x * 10 - 200, y: y * 4 }))).flat();
  expect(labelPlace(along, size, [box(20, 150)], about)).toEqual(labelPlace(along, size, [box(20, 150)]));
});

test('however many go side by side, each takes hold of the side and not beyond it', () => {
  const boxes = { a: box(0, 0, { h: 80 }), b: box(400, 0, { h: 80 }) };
  const all = held(Array.from({ length: 9 }, (_, at) => line(`${at}`, 'a', 'b')), boxes);
  const by = Object.values(all).map(({ from }) => from!.by);
  expect(by).toHaveLength(8);
  expect(new Set(by).size).toBe(8);
  for (const one of by) expect(Math.abs(one)).toBeLessThanOrEqual(40);
});

test('the lines of a board are looked at point by point only while there are not too many points', () => {
  expect(samplesOf([400, 6, 0])).toEqual([100, 2, 1]);
  expect(samplesOf(Array.from({ length: 200 }, () => 200_000))).toEqual([]);
});

test('a thing that is turned is in the way as it is seen', () => {
  expect(turned({ x: 100, y: 175, w: 400, h: 50 }, 90)).toEqual({ x: 275, y: 0, w: 50, h: 400 });
  expect(turned({ x: 0, y: 0, w: 10, h: 20 }, 360)).toEqual({ x: 0, y: 0, w: 10, h: 20 });
});

test('a straight line does not take its small end as far as its large one went, past its side', () => {
  const boxes = new Map<string, Box>([['c', { x: 0, y: 95, w: 10, h: 10, kind: 'card' }], ['b', { x: 200, y: 0, w: 100, h: 200, kind: 'card' }], ['a', { x: 0, y: 0, w: 10, h: 10, kind: 'card' }]]);
  const held = holds([{ id: 'cb', kind: 'line', from: 'c', to: 'b' }, { id: 'ba', kind: 'line', from: 'b', to: 'a' }], boxes);
  expect(Object.fromEntries(held)).toEqual({ ba: { from: { side: 'left', by: -24 } } });
});

test('a word longer than a line is not broken within a sign', () => {
  const signs = ['\u{1F1E8}\u{1F1F3}', 'e\u0301', '\u{1F469}\u200D\u{1F4BB}'];
  for (const sign of signs) for (let before = 28; before < 36; before += 1) {
    const lines = wrapped('a'.repeat(before) + sign.repeat(3)).split('\n');
    expect([sign, before, lines.join('').length, lines.every((line) => line.replace(/^a+/u, '').length % sign.length === 0)]).toEqual([sign, before, before + 3 * sign.length, true]);
  }
});
