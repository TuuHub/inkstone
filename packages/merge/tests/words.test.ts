import { expect, test } from 'bun:test';

import { align, contains, edits, mergeKept, mergeText } from '../src/index.ts';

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

const done = (was: string, now: string) => edits(was, now).reduce((text, { at, gone, put }) => text.slice(0, at) + put + text.slice(at + gone), was);

test('edits make one text into the other, and leave alone what stays', () => {
  const texts = ['', 'a', 'a\n', '\n\n', 'Todo\nCover\nSurvey', 'Survey\nTodo', '发布日：1 月 15 日', '😀 one two\n  three', 'Todo\nSurvey\nCover'];
  for (const was of texts) for (const now of texts) expect([was, now, done(was, now)]).toEqual([was, now, now]);
  // A line taken out, or put in, is that line with its end, and nothing beside it.
  expect(edits('Todo\nCover\nSurvey', 'Todo\nSurvey')).toEqual([{ at: 4, gone: 6, put: '' }]);
  expect(edits('Todo\nCover', 'Todo\nCover\nNew')).toEqual([{ at: 10, gone: 0, put: '\nNew' }]);
  // Written on, only the new words come.
  expect(edits('Ship it', 'Ship it now')).toEqual([{ at: 7, gone: 0, put: ' now' }]);
  // A line that is another now takes no words of the line written on beside it.
  expect(edits('Ship it\nOld', 'Ship it now\nNew')).toEqual([{ at: 7, gone: 4, put: '\nNew' }, { at: 7, gone: 0, put: ' now' }]);
  expect(edits('Old\nShip it', 'New\nShip it now')).toEqual([{ at: 11, gone: 0, put: ' now' }, { at: 0, gone: 3, put: 'New' }]);
  expect(done('Old\nShip it\nGone', '\nShip it now\nHere')).toBe('\nShip it now\nHere');
});

test('where neither may lose a word, both stand', () => {
  expect(mergeKept('Todo\nA', 'Todo\nA\nMine', 'Todo\nA\nTheirs')).toEqual({ text: 'Todo\nA\nMine\nTheirs', both: false });
  // Added by both, a line is there once.
  expect(mergeKept('Todo', 'Todo\nSame\nMine', 'Todo\nSame').text).toBe('Todo\nSame\nMine');
  expect(mergeKept('Todo\nA\nB', 'Todo\nA\nB\nMine', 'Todo\nB')).toEqual({ text: 'Todo\nB\nMine', both: false });
  expect(mergeKept('Day: 15', 'Day: 15, all come', 'Day: 20 (moved)')).toEqual({ text: 'Day: 20 (moved), all come', both: false });
  expect(mergeKept('Day: 15', 'Day: 18', 'Day: 20')).toEqual({ text: 'Day: 18\nDay: 20', both: true });
  expect(mergeKept('Draft\nB', 'Mine\nB', 'Theirs\nB')).toEqual({ text: 'Mine\nTheirs\nB', both: true });
  // Writing in a line wins over taking it away.
  expect(mergeKept('Todo\nA', 'Todo\nA, soon', 'Todo').text).toBe('Todo\nA, soon');
  // And over taking away the lines beside it, which go all the same: nobody wrote in those.
  expect(mergeKept('A\nB\nC', 'C', 'A\nB soon\nC')).toEqual({ text: 'B soon\nC', both: false });
  expect(mergeKept('A\nB\nC', 'A\nB soon\nC', 'C')).toEqual({ text: 'B soon\nC', both: false });
  // Where both made the same of a line there is nothing to look at, whatever became of the one beside it.
  expect(mergeKept('A\nB', 'X\nB', 'X')).toEqual({ text: 'X', both: false });
  expect(mergeKept('A\nB', 'X\nB', 'Y')).toEqual({ text: 'X\nY', both: true });
  // Blanked, what was seen goes, and what was not seen stays.
  expect(mergeKept('A', '', 'A and B')).toEqual({ text: ' and B', both: false });
  // A line put in twice stands twice, whoever did it; one that each put in once, once.
  expect(mergeKept('A', 'A\nX', 'A\nX\nX')).toEqual({ text: 'A\nX\nX', both: false });
  expect(mergeKept('A', 'A\nX\nX', 'A\nX')).toEqual({ text: 'A\nX\nX', both: false });
});
