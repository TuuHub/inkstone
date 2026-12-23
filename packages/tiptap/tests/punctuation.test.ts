import { expect, test } from 'bun:test';

import { smarten } from '../src/index.ts';

/** All of it typed, one key after another. */
const typed = (text: string) => [...text].reduce((line, key) => {
  const next = line + key;
  const made = smarten(next, (before) => /\w=$/u.test(before) || before.startsWith('[!'));
  return made ? next.slice(0, next.length - made.goes.length) + made.comes : next;
}, '');

test('quotes, dashes and ellipses come as they are printed', () => {
  for (const [keys, book] of [
    ['"Don\'t," she said, "it\'s wet."', '“Don’t,” she said, “it’s wet.”'],
    ['("so")', '(“so”)'], ['the \'90s', 'the ‘90s'],
    ['他说"好"，又说"不"。', '他说“好”，又说“不”。'], ['"好"', '“好”'], ['说\'好\'', '说‘好’'],
    ['wait--no', 'wait—no'], ['wait -- no', 'wait — no'], ['等等--不', '等等——不'],
    ['so...', 'so…'], ['然后...', '然后……'], ['然后。。。', '然后……'],
    ['wait --- no', 'wait — no'], ['wait---no', 'wait—no'], ['等等 -- 不', '等等 —— 不'],
    // Code, in backticks and without.
    ['say `"x" -- y--z...` "so"', 'say `"x" -- y--z...` “so”'], ['run --help now', 'run --help now'],
    // A rule across the page, an arrow, a comment, and what a block is given.
    ['---', '---'], ['-->', '-->'], ['<!--', '<!--'], ['[!clip id="42"]', '[!clip id="42"]'],
  ] as const) expect(typed(keys)).toBe(book);
});
