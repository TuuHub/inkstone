import { expect, test } from 'bun:test';

import { wrongIn } from '#text/temml.ts';
import { bare, endOf, pressed, type Written } from '../src/client/editor/brackets.ts';

/** Keys pressed one after the other in an empty field, with | where the caret is then. */
function typed(keys: string[], written: Written): string {
  let [text, from, to] = ['', 0, 0];
  for (const key of keys) {
    const made = pressed(key, text, from, to, written);
    if (made) { text = text.slice(0, made.from) + made.put + text.slice(made.to); [from, to] = [made.start, made.end]; }
    else if (key === 'Tab') from = to = endOf(text, from, written) ?? text.length;
    else if (key === 'Backspace') { text = text.slice(0, from - 1) + text.slice(to); from = to = from - 1; }
    else { text = text.slice(0, from) + key + text.slice(to); from = to = from + key.length; }
  }
  return `${text.slice(0, from)}|${text.slice(to)}`;
}

test('brackets in a formula come in twos', () => {
  expect(typed([...'\\frac{'], 'tex')).toBe('\\frac{|}');
  // The second is not written twice, and Tab leads out of one after the other.
  expect(typed([...'\\frac{a}{b'], 'tex')).toBe('\\frac{a}{b|}');
  expect(typed([...'\\frac{a}{\\sqrt{b', 'Tab'], 'tex')).toBe('\\frac{a}{\\sqrt{b}|}');
  expect(typed([...'\\frac{a}{\\sqrt{b', 'Tab', 'Tab', '+'], 'tex')).toBe('\\frac{a}{\\sqrt{b}}+|');
  expect(typed([...'x^{', 'Backspace'], 'tex')).toBe('x^|');
  // Half open is right in LaTeX, and one behind a backslash is a sign.
  expect(typed([...'[0, 1)'], 'tex')).toBe('[0, 1)|');
  expect(typed([...'\\{x'], 'tex')).toBe('\\{x|');
  expect(typed([...'sum_(i=1', 'Tab', ...'^n "if'], 'typst')).toBe('sum_(i=1)^n "if|"');
  expect(pressed('{', 'a+b', 0, 3, 'tex')).toMatchObject({ put: '{a+b}', start: 1, end: 4 });
  // Before a word somebody puts brackets around it by hand.
  expect(pressed('{', 'ab', 0, 0, 'tex')).toBeNull();
});

test('a formula copied with its signs comes without them', () => {
  expect(['$x^2$', '$$\na + b\n$$', '\\(x\\)', '\\[ y \\]', ' x ', '$5 and $6', '$a$ and $b$', ''].map(bare)).toEqual(['x^2', 'a + b', 'x', 'y', null, null, null, null]);
});

test('what is wrong in a formula is said in a word', () => {
  expect(wrongIn('\\frac{a}{b}')).toBeNull();
  expect(wrongIn('a + \\foo')).toEqual({ unknown: '\\foo' });
  expect(wrongIn('\\frac{a}{b')).toEqual({ missing: '}' });
});
