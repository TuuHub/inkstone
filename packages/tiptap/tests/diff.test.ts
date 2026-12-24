import { expect, test } from 'bun:test';
import { getSchema, type JSONContent } from '@tiptap/core';
import { Fragment, type Node } from '@tiptap/pm/model';
import { StarterKit } from '@tiptap/starter-kit';

import { applyHunk, diff, diffLine, splitHunk } from '../src/diff.ts';
import { countEdits, findChanges, findEdits, placesOf } from '../src/index.ts';

const schema = getSchema([StarterKit]);
/** `##` begins a heading, and `*words*` are bold. */
const line = (said: string): JSONContent => {
  const [, signs = '', words = ''] = /^(#*) ?(.*)$/u.exec(said)!;
  const content = words.split(/(\*[^*]+\*)/u).filter(Boolean).map((text) => (text.startsWith('*') ? { type: 'text', text: text.slice(1, -1), marks: [{ type: 'bold' }] } : { type: 'text', text }));
  return { ...(signs ? { type: 'heading', attrs: { level: signs.length } } : { type: 'paragraph' }), content };
};
const doc = (...lines: (string | string[])[]): Node => schema.nodeFromJSON({
  type: 'doc',
  content: lines.map((one) => (typeof one === 'string' ? line(one) : { type: 'bulletList', content: one.map((said) => ({ type: 'listItem', content: [line(said)] })) })),
});
const words = (text: string) => Fragment.from(schema.text(text));

test('a line with two changes in it is two, and the rest of it is left alone', () => {
  const [was, now] = [doc('早上七点，雨没有停。'), doc('早上六点半，雨没有停，我走了。')];
  const [hunk, ...none] = diff(was, now);
  expect(none).toEqual([]);
  expect(splitHunk(was, hunk!).map(({ from, to, content }) => [was.textBetween(from, to), content.textBetween(0, content.size)])).toEqual([['', '，我走了'], ['七点', '六点半']]);
  expect(applyHunk(was, hunk!).eq(now)).toBe(true);
});

test('blocks that were edited are told apart from new ones, also within a list', () => {
  const [was, now] = [doc('One line stays.', ['Boil the water', 'Cut the onions'], 'This one goes.'), doc('## New', 'One line stays.', ['Boil the water', 'Cut the leeks', 'Eat'])];
  const found = diff(was, now);
  expect(found.map(({ inline, content }) => [inline, content.textBetween(0, content.size, '|')])).toEqual([[false, 'New'], [true, 'leeks'], [false, 'Eat'], [false, '']]);
  // Last to first, each at the place it was found at.
  expect(found.toReversed().reduce(applyHunk, was).eq(now)).toBe(true);
});

test('whatever became of a text, its changes make the one of the other', () => {
  let seed = 7;
  const roll = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  const bits = ['rain', '雨', ' ', 'cold', '很冷', '，', '*wet*', 'a'];
  const some = () => Array.from({ length: roll(6) }, () => bits[roll(bits.length)]).join('').replaceAll('**', '* *');
  for (let round = 0; round < 1500; round += 1) {
    const lines = Array.from({ length: 1 + roll(5) }, some);
    const later = lines.flatMap((said) => (roll(5) === 0 ? [] : roll(3) === 0 ? [some()] : roll(6) === 0 ? [said, some()] : [said]));
    const [was, now] = [doc(...lines), doc(...(later.length ? later : ['']))];
    expect(diff(was, now).toReversed().flatMap((hunk) => splitHunk(was, hunk)).reduce(applyHunk, was).eq(now)).toBe(true);
  }
});

test('two lines with little in common are read as two, not letter by letter', () => {
  expect(diffLine(words('今天下雨了所以没有出门'), words('窗外的声音很轻，像谁在翻书'))).toHaveLength(1);
  expect(diffLine(words('我觉得这个地方真的非常好看'), words('我觉得这个地方很好看')).filter(({ same }) => !same)).toHaveLength(1);
  expect(diffLine(Fragment.empty, words('新的'))).toEqual([{ from: 0, to: 0, newFrom: 0, newTo: 2, same: false }]);
});

test('edits are told at their place in the later text, with what stood there', () => {
  const told = (was: Node, now: Node) => {
    const edits = findEdits(was, now);
    return { count: countEdits(now, edits), edits: edits.map(({ from, to, gone, restyled }) => [gone.textBetween(0, gone.size), now.textBetween(from, to), restyled]) };
  };
  expect(told(doc('早上七点，雨没有停。'), doc('早上六点半，雨没有停，我走了。'))).toEqual({ count: { added: 7, removed: 2 }, edits: [['七点', '六点半', false], ['', '，我走了', false]] });
  // Only the look of a word changed, so no letter came or went.
  expect(told(doc('A quiet morning.'), doc('A *quiet* morning.'))).toEqual({ count: { added: 0, removed: 0 }, edits: [['quiet', 'quiet', true]] });
  expect(told(doc(['one', 'two']), doc(['one', 'two'])).edits).toEqual([]);
});

test('everything edited in one line is one place', () => {
  const places = (was: Node, now: Node) => placesOf(now, findEdits(was, now));
  expect(places(doc('Seven, and a lot of rain.', 'Nobody there.'), doc('Six, and a lot of snow.', 'Nobody was there.', 'New.'))).toEqual([0, 0, 1, 2]);
  expect(places(doc(['one', 'two']), doc(['one more', 'two more']))).toEqual([0, 1]);
  expect(places(doc('A.', 'B.'), doc('A.'))).toEqual([0]);
  expect(places(doc('A.'), doc('A.'))).toEqual([]);
});

test('block by block: what is new, what changed and what is gone', () => {
  const now = doc('A new one.', 'Boil the hot water.', 'End.');
  expect(findChanges(doc('Boil the water.', 'Cut the onions.', 'End.'), now).map(({ from, to, kind, inner, before }) => [kind, now.textBetween(from, to), inner && now.textBetween(inner.from, inner.to), before])).toEqual([
    ['changed', 'A new one.', expect.any(String), undefined], ['changed', 'Boil the hot water.', expect.any(String), undefined],
  ]);
  const less = doc('End.');
  expect(findChanges(doc('Boil the water.', 'End.'), less)).toEqual([{ from: 0, to: 0, kind: 'removed', before: 'Boil the water.' }]);
});
