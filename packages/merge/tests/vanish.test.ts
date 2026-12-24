// Where something that one of two wrote is gone, or is not what either wrote,
// and nothing says so. Each happened once.

import { expect, test } from 'bun:test';

import { createMerge, mergeText, type Merged } from '../src/index.ts';

const { mergeRecord } = createMerge({ kindOf: (field) => (field === 'list' ? 'list' : field === 'note' ? 'text' : undefined), nameOf: ({ name }) => name as string });
const course = (value: string) => ({ name: 'Course', value });
const list = (was: object[], mine: object[], theirs: object[], gives = false) => mergeRecord({ list: was }, { list: mine }, { list: theirs }, () => gives);
/** Whether these words are still there, or were given back as having had to give way. */
const told = ({ set, over, kept }: Merged, words: string) => JSON.stringify([set, over]).includes(words) || kept.length > 0;

test('what I changed in a list does not go because the other one threw it out', () => {
  expect(list([course('')], [course('Physics')], []).set.list).toEqual([course('Physics')]);
});

test('of two new things of one name, mine stands where I do not give way', () => {
  expect(list([], [course('Physics')], [course('Maths')]).set.list).toEqual([course('Physics')]);
});
test('of two new things of one name, what gave way is named', () => {
  expect(told(list([], [course('Physics')], [course('Maths')], true), 'Physics')).toBe(true);
});

test('words that gave way inside a list are given back', () => {
  const credit = (note: string) => ({ name: 'lab/model', note });
  expect(told(list([credit('Soup')], [credit('Broth')], [credit('Stew')]), 'Stew')).toBe(true);
});

test('two that rewrite neighbouring signs make no word', () => {
  expect(mergeText('吉野', '吉田', '古野')).toBeNull();
});
test('and so for signs that take two code units', () => {
  expect(mergeText('𠮷野', '𠮷𡈽', '𠀋野')).toBeNull();
});

test('what two add at the end of a text of lines is not run together', () => {
  for (const [was, mine, theirs] of [['', 'one', 'two'], ['a\n', 'a\nb', 'a\nc']] as const) {
    expect([null, 'two\none', 'one\ntwo', 'a\nc\nb', 'a\nb\nc']).toContain(mergeText(was, mine, theirs, { lines: true }));
  }
});

test('two that choose another flag make no third one', () => {
  expect(mergeText('🇺🇸', '🇺🇦', '🇷🇸')).toBeNull();
});
