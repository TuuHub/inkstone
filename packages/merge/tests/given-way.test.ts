// Whatever one of two wrote stands, or whoever wrote it hears that it does not.

import { expect, test } from 'bun:test';

import { createMerge, mergeText } from '../src/index.ts';

const { mergeRecord } = createMerge({ kindOf: (field) => (({ facts: 'list', note: 'text' }) as const)[field as 'facts'], nameOf: ({ name }) => name as string });
const facts = (was: object[], mine: object[], theirs: object[], gives = false) => mergeRecord({ facts: was }, { facts: mine }, { facts: theirs }, () => gives);
const course = (value: string) => ({ name: 'Course', value });
const cook = (note: string) => ({ name: 'Cook', note });

test('what I filled in stays when the other one took it away, and goes only where I give way', () => {
  expect(facts([course('')], [course('Physics')], []).set.facts).toEqual([course('Physics')]);
  expect(facts([course('')], [], [course('Physics')]).set.facts).toEqual([]);
  expect(facts([course('')], [course('Physics')], [], true)).toEqual({ set: { facts: [] }, over: {}, kept: ['facts'] });
  expect(facts([course('')], [course('')], []).set.facts).toEqual([]);
});

test('of two put in under one name one stands, and it is known which', () => {
  expect(facts([], [course('Physics')], [course('Maths')])).toEqual({ set: { facts: [course('Physics')] }, over: {}, kept: [] });
  expect(facts([], [course('Physics')], [course('Maths')], true)).toEqual({ set: { facts: [course('Maths')] }, over: {}, kept: ['facts'] });
  expect(facts([], [course('Maths')], [course('Maths')], true).kept).toEqual([]);
});

test('words that gave way inside a list are given back', () => {
  expect(facts([cook('Soup')], [cook('Broth')], [cook('Stew')])).toEqual({ set: { facts: [cook('Broth')] }, over: { facts: { words: 'Stew', mine: false } }, kept: [] });
  expect(facts([], [cook('Broth')], [cook('Stew')], true).over).toEqual({ facts: { words: 'Broth', mine: true } });
});

test('signs made of several units are one sign', () => {
  expect(mergeText('𠮷野', '𠮷𡈽', '𠀋野')).toBeNull();
  expect(mergeText('🇺🇸', '🇺🇦', '🇷🇸')).toBeNull();
  expect(mergeText('👨‍👩‍👧', '👨‍👩‍👦', '👩‍👩‍👧')).toBeNull();
  expect(mergeText('To 🇫🇷 by train', 'To 🇮🇹 by train', 'To 🇫🇷 by boat')).toBe('To 🇮🇹 by boat');
});

test('lines that two add at the end stay lines, with or without a newline there', () => {
  const lines = (was: string, mine: string, theirs: string) => mergeText(was, mine, theirs, { lines: true });
  expect(lines('', 'one', 'two')).toBe('two\none');
  expect(lines('a', 'a\nb', 'a\nc')).toBe('a\nc\nb');
  expect(lines('a\n', 'a\nb', 'a\nc')).toBe('a\nc\nb');
  expect(lines('a\n', 'a\nb\n', 'a\nc\n')).toBe('a\nc\nb\n');
  // Who only took the newline away, or put it there, has that too.
  expect(lines('a\nb', 'a\nb\n', 'x\na\nb')).toBe('x\na\nb\n');
  expect(lines('a\nb\n', 'a\nb', 'x\na\nb\n')).toBe('x\na\nb');
});
