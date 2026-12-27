import { expect, test } from 'bun:test';

import { bent, cornered, handleMoved, outlineThrough, pointAdded, pointGone, pointMoved, scaled, strokesOf, turned } from '../src/board-shape.ts';
import { boardFrom, type Item, type Line, type Node } from '../src/board.ts';

const items = boardFrom(JSON.stringify({ board: 1, items: [
  { id: 'a', kind: 'box', x: 0, y: 0, w: 100, h: 50, fill: '#111', stroke: '#222', strokeWidth: 2, radius: 8, strokeDash: '6 4', shadow: '0 2 8 #000' },
  { id: 'b', kind: 'text', x: 50, y: 100, w: 50, h: 20, text: 'Word' },
  { id: 'c', kind: 'path', x: 0, y: 50, w: 40, h: 40, d: 'M0 0C0 20 20 40 40 40' },
  { id: 'l', kind: 'line', from: [0, 0], to: 'a' },
] })).items;
const from = { x: 0, y: 0, w: 100, h: 120 };
const of = (all: Item[], id: string) => all.find((item) => item.id === id) as Node & Line;

test('all of them grow as a picture does, with their edges and letters', () => {
  const twice = scaled(items, from, { x: 10, y: 20, w: 200, h: 240 });
  expect(of(twice, 'a')).toMatchObject({ x: 10, y: 20, w: 200, h: 100, strokeWidth: 4, radius: 16, strokeDash: '12 8', shadow: '0 4 16 #000' });
  expect(of(twice, 'b')).toMatchObject({ x: 110, y: 220, w: 100, h: 40, fontSize: 28 });
  expect(of(twice, 'c')).toMatchObject({ w: 80, h: 80, strokeWidth: 4, view: [40, 40] });
  expect(of(twice, 'l')).toMatchObject({ from: [10, 20], to: 'a' });
  // It is still a board, and back again it is as it was, but for what is now said of it.
  expect(() => boardFrom(JSON.stringify({ board: 1, items: twice }))).not.toThrow();
  const back = scaled(twice, { x: 10, y: 20, w: 200, h: 240 }, from);
  expect(of(back, 'a')).toEqual(of(items, 'a'));
  expect(of(back, 'c')).toMatchObject({ x: 0, y: 50, w: 40, h: 40 });
});

test('pulled out one way they get the room, and their letters stay', () => {
  const wide = scaled(items, from, { ...from, w: 200 });
  expect(of(wide, 'a')).toMatchObject({ w: 200, h: 50, strokeWidth: 2, radius: 8 });
  expect(of(wide, 'b').fontSize).toBeUndefined();
  // One that lies on its side grows along the other of its own two.
  expect(scaled([{ ...of(items, 'a'), rotate: 90 }], from, { ...from, w: 200 })[0]).toMatchObject({ w: 100, h: 100 });
});

test('turned as one they go about the middle, each by as much', () => {
  const quarter = turned(items, [50, 60], 90);
  expect(of(quarter, 'a')).toMatchObject({ rotate: 90, w: 100, h: 50 });
  expect(of(quarter, 'l').from).toEqual([110, 10]);
  const round = turned(quarter, [50, 60], 270);
  expect(of(round, 'a')).toEqual(of(items, 'a'));
});

const curve = { id: 'p', kind: 'path', x: 100, y: 100, w: 200, h: 100, view: [100, 50], d: 'M0 0C0 25 50 50 100 50L100 0Z' } as Node;

test('the points of an outline lie where they are drawn, and going through them again it is the same', () => {
  const [stroke] = strokesOf(curve);
  expect(stroke).toEqual({ closed: true, points: [{ at: [100, 100], out: [100, 150] }, { at: [300, 200], into: [200, 200] }, { at: [300, 100] }] });
  expect(bent(curve, strokesOf(curve))).toMatchObject({ x: 100, y: 100, w: 200, h: 100, view: [200, 100], d: 'M0 0C0 50 100 100 200 100L200 0Z' });
  // Turned, they are where one sees them, and it is not turned once more.
  const lying = bent({ ...curve, rotate: 90 }, strokesOf({ ...curve, rotate: 90 }))!;
  expect(lying.rotate).toBeUndefined();
  expect([lying.x, lying.y, lying.w, lying.h]).toEqual([150, 50, 100, 200]);
  // Whatever it was written with.
  for (const d of ['M10 10h20v20h-20z', 'M0 0Q10 0 10 10T20 20', 'M0 10A10 10 0 1 0 20 10A10 10 0 1 0 0 10Z', 'M0 0L5 5M10 10L20 20']) expect(strokesOf({ ...curve, d }).length).toBeGreaterThan(0);
  expect(strokesOf({ ...curve, d: 'M0 0' })).toEqual([]);
});

test('a point is moved, made round, put in and taken out, and the rest stays where it is', () => {
  const strokes = strokesOf(curve);
  expect(pointMoved(strokes, 0, 1, [310, 220])[0]!.points[1]).toEqual({ at: [310, 220], into: [210, 220] });
  expect(strokes[0]!.points[1]!.at).toEqual([300, 200]);
  const round = cornered(strokes, 0, 2)[0]!.points[2]!;
  expect([round.into, round.out].every(Boolean)).toBe(true);
  expect(cornered(cornered(strokes, 0, 2), 0, 2)).toEqual(strokes);
  // What one side is drawn towards, the other turns with, as long as it was.
  const both = handleMoved(cornered(strokes, 0, 2), 0, 2, 'out', [300, 150])[0]!.points[2]!;
  expect(both.into![0]).toBeCloseTo(300);
  expect(both.into![1]).toBeLessThan(100);
  expect(handleMoved(cornered(strokes, 0, 2), 0, 2, 'out', [300, 150], true)[0]!.points[2]!.into).toEqual(round.into!);
  // A point more on the line changes nothing of what is drawn.
  const more = pointAdded(strokes, [150, 170]);
  expect(more.strokes[0]!.points).toHaveLength(4);
  const [was, now] = [outlineThrough(strokes)!, outlineThrough(more.strokes)!];
  expect([now.x, now.y, now.w, now.h]).toEqual([was.x, was.y, was.w, was.h]);
  expect(pointGone(more.strokes, more.stroke, more.index)[0]!.points).toHaveLength(3);
  expect(bent(curve, pointGone(pointGone(strokes, 0, 0), 0, 0))).toBeNull();
});
