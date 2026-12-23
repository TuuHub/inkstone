// Words in several scripts, some of them beyond what one code unit holds, with a
// space between each and the next: what two made of them is known exactly, so it
// is asked for exactly. Every word put in is new, to be told from all others.

import { expect, test } from 'bun:test';

import { createMerge, mergeText } from '../src/index.ts';

let seed = 23;
const roll = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
let made = 0;
/** Latin, two Han signs, a sign of two code units, an emoji. No two share a sign. */
const word = () => {
  made += 1;
  return [`word${made}`, String.fromCodePoint(0x4e00 + 2 * made, 0x4e01 + 2 * made), String.fromCodePoint(0x20000 + made), String.fromCodePoint(0x1f300 + (made % 500))][roll(4)]!;
};
const sentence = () => { made = 0; return Array.from({ length: 1 + roll(5) }, word); };

test('what two changed at different words both stands, the same change once, and the same word not at all', () => {
  const wrong: unknown[] = [];
  for (let round = 0; round < 3000; round += 1) {
    const was = sentence();
    const [mine, theirs, both] = [[...was], [...was], [...was]];
    let clash = false;
    was.forEach((_, at) => {
      const who = roll(5);
      if (who === 0) mine[at] = both[at] = word();
      if (who === 1) theirs[at] = both[at] = word();
      if (who === 2) mine[at] = theirs[at] = both[at] = word();
      if (who === 3 && roll(2)) { clash = true; [mine[at], theirs[at]] = [word(), word()]; }
    });
    const [w, m, t] = [was, mine, theirs].map((all) => all.join(' ')) as [string, string, string];
    const got = mergeText(w, m, t);
    if (got !== (clash ? null : both.join(' '))) wrong.push([w, m, t, got]);
  }
  expect(wrong.slice(0, 3)).toEqual([]);
});

test('a change by one alone, or by both alike, is what comes out, and no sign is cut in half', () => {
  const signs = ['a', 'b', ' ', '\n', '汤', '面', '。', '𠮷', '🙂', '👨‍👩‍👧', '\u00e9', 'e\u0301', '’'];
  const text = () => Array.from({ length: roll(8) }, () => signs[roll(signs.length)]).join('');
  const wrong: unknown[] = [];
  for (let round = 0; round < 3000; round += 1) {
    const [was, mine, theirs] = [text(), text(), text()];
    for (const lines of [false, true]) {
      const merged = (a: string, b: string, c: string) => mergeText(a, b, c, { lines });
      const got = merged(was, mine, theirs);
      if (merged(was, was, theirs) !== theirs || merged(was, mine, was) !== mine || merged(was, mine, mine) !== mine || (got !== null && !got.isWellFormed())) wrong.push([was, mine, theirs, lines, got]);
    }
  }
  expect(wrong.slice(0, 3)).toEqual([]);
});

test('of one field that both wrote anew, one stands and the other is named', () => {
  const { mergeRecord } = createMerge({ kindOf: (field) => (field === 'title' ? 'text' : field === 'css' ? 'lines' : undefined) });
  for (let round = 0; round < 1000; round += 1) {
    made = 0;
    const [was, mine, theirs] = [word(), word(), word()];
    const gives = roll(2) === 1;
    for (const field of ['title', 'css', 'slug']) {
      const got = mergeRecord({ [field]: was }, { [field]: mine }, { [field]: theirs }, () => gives);
      const over = field === 'slug' ? {} : { [field]: { words: gives ? mine : theirs, mine: gives } };
      expect(got).toEqual({ set: { [field]: gives ? theirs : mine }, over, kept: gives ? [field] : [] });
    }
  }
});
