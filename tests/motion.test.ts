import { expect, test } from 'bun:test';

import { Pace, spring, strained, thrown } from '#ui/spring.ts';

const places = (easing: string) => easing.slice('linear('.length, -1).split(', ').map(Number);

test('a spring comes to rest where it was sent', () => {
  for (const kind of [{}, { damping: 0.8 }, { velocity: 6 }, { velocity: -4, damping: 0.8 }, { response: 0.2 }]) {
    const { duration, easing } = spring(kind);
    const at = places(easing);
    expect([at[0], at.at(-1)]).toEqual([0, 1]);
    expect(Math.abs(at.at(-2)! - 1)).toBeLessThan(0.01);
    expect(duration).toBeGreaterThan(150);
    expect(duration).toBeLessThanOrEqual(1200);
  }
  expect(Math.max(...places(spring().easing))).toBe(1);
  expect(Math.max(...places(spring({ damping: 0.7 }).easing))).toBeGreaterThan(1);
});

test('it goes on as fast as the hand was, whichever way', () => {
  const [calm, fast, back] = [0, 8, -8].map((velocity) => places(spring({ velocity }).easing)[1]!);
  expect(fast).toBeGreaterThan(calm!);
  expect(back).toBeLessThan(0);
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
