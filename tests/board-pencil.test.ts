import { expect, test } from 'bun:test';

import { thinned } from '../src/client/board/tools.ts';

test('a line of the hand that doubles back keeps how far it went', () => {
  expect(thinned([[0, 0], [100, 0], [10, 0]], 0.8)).toEqual([[0, 0], [100, 0], [10, 0]]);
  // Before where it began as well.
  expect(thinned([[0, 0], [-50, 0], [10, 0]], 0.8)).toEqual([[0, 0], [-50, 0], [10, 0]]);
  expect(thinned([[0, 0], [5, 0], [10, 0]], 0.8)).toEqual([[0, 0], [10, 0]]);
});
