// On the way from a row to the menu beside it a hand crosses other rows, and does not mean them.

import { expect, test } from 'bun:test';

import { isOnWay } from '#ui/Menu.tsx';

const right = { left: 300, right: 480, top: 100, bottom: 260 };
const left = { left: -200, right: -4, top: 100, bottom: 260 };

test('the way to the menu beside it is a triangle', () => {
  const from = { x: 100, y: 116 };
  for (const now of [{ x: 200, y: 150 }, { x: 290, y: 255 }, { x: 299, y: 90 }]) expect([now, isOnWay(from, now, right)]).toEqual([now, true]);
  // Straight down, back, and too steep.
  for (const now of [{ x: 100, y: 180 }, { x: 60, y: 130 }, { x: 140, y: 220 }]) expect([now, isOnWay(from, now, right)]).toEqual([now, false]);
});

test('also where the menu had to open on the other side', () => {
  const from = { x: 100, y: 116 };
  expect(isOnWay(from, { x: 40, y: 150 }, left)).toBe(true);
  expect(isOnWay(from, { x: 160, y: 150 }, left)).toBe(false);
});
