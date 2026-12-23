import { expect, test } from 'bun:test';

import { Pace, spring, sprung, strained, thrown } from '#ui/spring.ts';

test('a spring comes to rest where it was sent', () => {
  for (const kind of [{}, { damping: 0.8 }, { velocity: 6 }, { velocity: -4, damping: 0.8 }, { response: 0.2 }]) {
    const [frames, { duration }] = sprung((left) => ({ opacity: left }), kind);
    const at = frames.map(({ opacity }) => Number(opacity));
    expect([at[0], at.at(-1)]).toEqual([1, 0]);
    expect(Math.abs(at.at(-2)!)).toBeLessThan(0.01);
    expect(duration).toBeGreaterThan(150);
    expect(duration).toBeLessThanOrEqual(1220);
  }
  expect(Math.min(...spring())).toBe(0);
  expect(Math.min(...spring({ damping: 0.7 }))).toBeLessThan(0);
});

test('it goes on as fast as the hand was, whichever way', () => {
  const [calm, fast, back] = [0, 8, -8].map((velocity) => spring({ velocity })[1]!);
  expect(fast).toBeLessThan(calm!);
  expect(back).toBeGreaterThan(1);
});

test('past an end a thing gives way less and less', () => {
  expect(strained(10, 100)).toBeGreaterThan(strained(40, 100) / 4);
  expect(strained(10_000, 100)).toBeLessThan(100);
  expect(strained(-20, 100)).toBe(-strained(20, 100));
});

test('a finger that stopped before it was lifted throws nothing', () => {
  const pace = new Pace();
  for (const [at, time] of [[0, 0], [10, 16], [20, 32], [30, 48]] as const) pace.add(at, time);
  expect(pace.of(50)).toBeCloseTo(625, 0);
  expect(thrown(pace.of(50))).toBeGreaterThan(50);
  expect(pace.of(200)).toBe(0);
  expect(new Pace().of(0)).toBe(0);
});
