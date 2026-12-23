// Where something that one of two wrote is gone, or is not what either wrote,
// and nothing says so. Each is what should be, and fails as the code is.

import { expect, test } from 'bun:test';

import { createMerge, mergeText, type Merged } from '../src/index.ts';

const { mergeRecord } = createMerge({ kindOf: (field) => (field === 'list' ? 'list' : field === 'note' ? 'text' : undefined), nameOf: ({ name }) => name as string });
const course = (value: string) => ({ name: 'Course', value });
const list = (was: object[], mine: object[], theirs: object[], gives = false) => mergeRecord({ list: was }, { list: mine }, { list: theirs }, () => gives);
/** Whether these words are still there, or were given back as having had to give way. */
const told = ({ set, over, kept }: Merged, words: string) => JSON.stringify([set, over]).includes(words) || kept.length > 0;

// Should be: mine stands, since I do not give way. `stay` in record.ts answers
// false whichever of the two threw it out: `return gives ? theirs.has(name) :
// mine.has(name)` is what the other direction does already.
test.failing('what I changed in a list does not go because the other one threw it out', () => {
  expect(list([course('')], [course('Physics')], []).set.list).toEqual([course('Physics')]);
});

// Should be: mine stands, or theirs does and `kept` says so. `mixLists` takes
// theirs where there is no `was`, whether or not I give way.
test.failing('of two new things of one name, mine stands where I do not give way', () => {
  expect(list([], [course('Physics')], [course('Maths')]).set.list).toEqual([course('Physics')]);
});
test.failing('of two new things of one name, what gave way is named', () => {
  expect(told(list([], [course('Physics')], [course('Maths')], true), 'Physics')).toBe(true);
});

// Should be: theirs in `over`, as for a field of the record itself. `mixLists`
// reads `set` and `kept` of the thing and drops its `over`.
test.failing('words that gave way inside a list are given back', () => {
  const credit = (note: string) => ({ name: 'lab/model', note });
  expect(told(list([credit('Soup')], [credit('Broth')], [credit('Stew')]), 'Stew')).toBe(true);
});

// Should be: null, as for 吉野, 吉田 and 古野. `runInto` in words.ts looks at
// `.slice(-1)` and `.slice(0, 1)`, half of a sign beyond U+FFFF, which is no
// letter. The first and last code point of each would do.
test('two that rewrite neighbouring signs make no word', () => {
  expect(mergeText('吉野', '吉田', '古野')).toBeNull();
});
test.failing('and so for signs that take two code units', () => {
  expect(mergeText('𠮷野', '𠮷𡈽', '𠀋野')).toBeNull();
});

// Should be: null, or the two on lines of their own. In `mixed` with `beside`
// the last line has no newline, and two put after it run together. A field of
// code with no newline at its end is the usual thing.
test.failing('what two add at the end of a text of lines is not run together', () => {
  for (const [was, mine, theirs] of [['', 'one', 'two'], ['a\n', 'a\nb', 'a\nc']] as const) {
    expect([null, 'two\none', 'one\ntwo', 'a\nc\nb', 'a\nb\nc']).toContain(mergeText(was, mine, theirs, { lines: true }));
  }
});

// Should be: null. A flag is two code points, and words.ts takes each for itself.
test.failing('two that choose another flag make no third one', () => {
  expect(mergeText('🇺🇸', '🇺🇦', '🇷🇸')).toBeNull();
});
