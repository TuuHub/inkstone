import { expect, test } from 'bun:test';

import { align, contains, mergeText } from '../src/index.ts';

test('words of two in one line both stay, unless they rewrote the same ones', () => {
  expect(mergeText('How I cook noodles', 'How I cook good noodles', 'How I cook noodles at home')).toBe('How I cook good noodles at home');
  expect(mergeText('怎么煮面', '我怎么煮面', '怎么煮好面')).toBe('我怎么煮好面');
  expect(mergeText('Soup', 'Broth', 'Hot Soup')).toBe('Hot Broth');
  expect(mergeText('Rice and beans', 'Rice', 'Rice and beans')).toBe('Rice');
  // The same done twice is done once.
  expect(mergeText('Teh end', 'The end', 'The end!')).toBe('The end!');
  // Nobody wrote the word that two at one spot would make.
  expect(mergeText('怎么煮面', '怎么煮面条', '怎么煮面包')).toBeNull();
  expect(mergeText('怎么煮面', '怎么煮面条', '怎么煮饭')).toBeNull();
  expect(mergeText('', 'Noodles', 'Soup')).toBeNull();
  expect(mergeText('Soup', 'Broth', 'Stew')).toBeNull();
  // Lines are put one under the other.
  expect(mergeText('a {}\n', 'a {}\nb {}\n', 'a {}\nc {}\n', { lines: true })).toBe('a {}\nc {}\nb {}\n');
  expect(mergeText('h3 { margin: 0 }', 'h3 { margin: 1px }', 'h3 { margin: 0; color: red }', { lines: true })).toBe('h3 { margin: 1px; color: red }');
});

test('what is still there is found, and that a text has all of another in it', () => {
  expect(align(['a', 'b', 'c'], ['x', 'a', 'c'])).toEqual([1, null, 2]);
  expect(align([], ['a'])).toEqual([]);
  expect(contains('I cook good noodles', 'I cook noodles')).toBe(true);
  expect(contains('I cook noodles', 'noodles I cook')).toBe(false);
});
