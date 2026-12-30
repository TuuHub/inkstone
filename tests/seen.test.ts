// What an agent last had before it of a text, after it renamed things in it itself.

import { expect, test } from 'bun:test';

import { openDatabase } from '#core/server/machine.ts';
import { Seen } from '#core/server/seen.ts';

test('a name given and taken back leaves the last one last', () => {
  const seen = new Seen(openDatabase(':memory:'));
  seen.note('wren', 'post', ['see /a'], new Date(Date.now() - 1000).toISOString());
  seen.rename('wren', 'post', ['/a'], '/b');
  expect(seen.find('wren', 'post')).toEqual(['see /b']);
  seen.rename('wren', 'post', ['/b'], '/a');
  expect(seen.find('wren', 'post')).toEqual(['see /a']);
});
