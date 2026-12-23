import { expect, test } from 'bun:test';

import { follow } from '../src/index.ts';

test('which stretch is still which after somebody has written on', () => {
  expect(follow(['a one', 'b two', 'c three'], ['new here', 'a one', 'c three', 'b two'])).toEqual([null, 0, 2, 1]);
  expect(follow(['The rain falls on the town', 'x'], ['The rain fell on the old town', 'x'])).toEqual([0, 1]);
});
