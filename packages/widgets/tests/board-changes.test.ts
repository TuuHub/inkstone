import { expect, test } from 'bun:test';

import { boardChanges, wordChanges } from '../src/board-changes.ts';
import { boardFrom } from '../src/board.ts';

const board = (items: object[], parts?: object) => boardFrom(JSON.stringify({ board: 1, parts, items }));
const card = (id: string, x: number, more: object = {}) => ({ id, kind: 'card', x, y: 0, text: id, ...more });

test('what came, what went and what is other than it was are told apart, each as it was', () => {
  const was = board([card('a', 0), card('b', 300), card('c', 600), card('d', 900), { id: 'l', kind: 'line', from: 'a', to: 'b' }]);
  const now = board([card('d', 900), card('a', 0, { text: 'A' }), card('b', 350), card('n', 0), { id: 'l', kind: 'line', from: 'a', to: 'b', text: 'then' }]);
  const { added, removed, changed } = boardChanges(was, now);
  expect(added).toEqual(['n']);
  expect(removed).toMatchObject([{ id: 'c', text: 'c', x: 600 }]);
  // The order alone is no change.
  expect(changed.map((item) => item.id)).toEqual(['a', 'b', 'l']);
  expect(changed[0]).toMatchObject({ text: 'a' });
  expect(boardChanges(was, was)).toEqual({ added: [], removed: [], changed: [] });
  // One a board brings looks other than it did where its making does.
  const own = (html: string) => board([{ id: 'x', kind: 'mine', x: 0, y: 0 }], { mine: { html } });
  expect(boardChanges(own('<p>{title}</p>'), own('<b>{title}</b>')).changed).toHaveLength(1);
});

test('the words that went stand beside the new, and of several lines those that came too', () => {
  expect(wordChanges('Draft', 'Write')).toEqual({ gone: ['Draft'], come: [] });
  expect(wordChanges('To do\nSurvey\nCover', 'To do\nCover\nPrint')).toEqual({ gone: ['Survey'], come: ['Print'] });
  // One that was moved within its column is seen to have moved.
  expect(wordChanges('one\ntwo\nthree', 'two\nthree\none')).toEqual({ gone: ['one'], come: ['one'] });
  expect(wordChanges('Same', 'Same')).toEqual({ gone: [], come: [] });
  expect(wordChanges(undefined, 'New')).toEqual({ gone: [], come: [] });
});

test('what was put on top of another that it covers is other than it was, and one that only came between them is not', () => {
  const [a, b] = [card('a', 0), card('b', 100)];
  const changed = (was: object[], now: object[]) => boardChanges(board(was), board(now)).changed.map((item) => item.id);
  expect(changed([a, b], [b, a])).toEqual(['a']);
  expect(changed([a, b], [a, card('n', 50), b])).toEqual([]);
});

test('two that cover each other only as they are turned are seen to', () => {
  const tall = { id: 'a', kind: 'box', x: 0, y: 0, w: 240, h: 20, rotate: 90 };
  const flat = { id: 'b', kind: 'box', x: 100, y: 100, w: 240, h: 20 };
  const of = (items: object[]) => boardFrom(JSON.stringify({ board: 1, items }));
  expect(boardChanges(of([tall, flat]), of([flat, tall])).changed.map(({ id }) => id)).toEqual(['a']);
});
