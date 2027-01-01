import { expect, test } from 'bun:test';

import { leanAt } from './camera.ts';
import { inSight, leaned } from './sight.ts';

test('a window that only leaning brings into the picture is drawn', () => {
  // The first window as the last move of the camera begins: its right edge is left of the picture.
  const lean = leanAt(52.867);
  expect(lean[0]).toBeGreaterThan(10);
  expect(inSight(-900, -140, 823.5, 690, [0, 0])).toBe(false);
  expect(inSight(-900, -140, 823.5, 690, lean)).toBe(true);
});

test('what does not lean stays where it is', () => {
  expect(leaned(100, 900, [0, 0])).toEqual([100, 900]);
});
