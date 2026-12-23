// How things are brought together is tried in packages/merge. Here is which way
// goes for what a post has.

import { expect, test } from 'bun:test';

import { mergeRecord } from '#core/shared/merge.ts';

const one = (field: string, was: unknown, mine: unknown, now: unknown) => mergeRecord({ [field]: was }, { [field]: mine }, { [field]: now }).set[field];

test('each field of a post is brought together in its own way', () => {
  expect(one('tags', ['a'], ['a', 'b'], ['a', 'c'])).toEqual(['a', 'c', 'b']);
  expect(one('title', 'Soup', 'Good Soup', 'Soup today')).toBe('Good Soup today');
  // And so in every language.
  expect(one('title:en', 'Soup', 'Good Soup', 'Soup today')).toBe('Good Soup today');
  expect(one('css', 'a {}\n', 'a {}\nb {}\n', 'a {}\nc {}\n')).toBe('a {}\nc {}\nb {}\n');
  // Two who fill in the same homework, one the course and the other the number.
  const facts = (...all: string[]) => all.map((said) => { const [name, value] = said.split('='); return { name, value }; });
  expect(one('facts', facts('Course=', 'Number='), facts('Course=Physics', 'Number='), facts('Course=', 'Number=12'))).toEqual(facts('Course=Physics', 'Number=12'));
  expect(one('follows', '', 'homework', 'report')).toBe('homework');
  expect(one('slug', 'soup', 'good-soup', 'soup-today')).toBe('good-soup');
  // One helped twice.
  const credit = (note: string) => ({ ai: 'lab/model', note });
  expect(one('credits', [credit('one')], [credit('one'), credit('two')], [credit('one')])).toEqual([credit('one'), credit('two')]);
});
