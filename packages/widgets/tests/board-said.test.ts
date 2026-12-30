import { expect, test } from 'bun:test';

import { boardSaid } from '../src/board-said.ts';
import { boardFrom } from '../src/board.ts';

const board = (items: object[]) => boardFrom(JSON.stringify({ board: 1, items }));
const column = (id: string, text: string, x = 0) => ({ id, kind: 'kanban', x, y: 0, text });

test('a card that was added, taken away, written over or moved is named', () => {
  const before = board([column('todo', 'To do\nAgenda\nCover\nSurvey'), column('doing', 'Doing\nYear', 260)]);
  const after = board([column('todo', 'To do\nAgenda\nNew cover'), column('doing', 'Doing\nYear\nSurvey\nPodcast', 260)]);
  expect(boardSaid(before, after)).toEqual([
    { kind: 'went', words: 'Survey', on: 'To do', to: 'Doing' },
    { kind: 'changed', words: 'New cover', was: 'Cover', on: 'To do' },
    { kind: 'added', words: 'Podcast', on: 'Doing' },
  ]);
});

test('things and lines that came and went are named, and one only moved says so', () => {
  const draft = { id: 'a', kind: 'rect', x: 0, y: 0, text: 'Draft' };
  const before = board([draft, { id: 'b', kind: 'rect', x: 0, y: 200, text: 'Ship' }, { id: 'l', kind: 'line', from: 'a', to: 'b' }]);
  const after = board([{ ...draft, x: 40 }, { id: 'c', kind: 'rect', x: 0, y: 400, text: 'Review' }]);
  expect(boardSaid(before, after)).toEqual([
    { kind: 'moved', words: 'Draft' }, { kind: 'added', words: 'Review' },
    { kind: 'removed', words: 'Ship' }, { kind: 'removed', words: 'Draft → Ship' },
  ]);
  expect(boardSaid(before, before)).toEqual([]);
});

test('a great board that was written over is told at once', () => {
  const written = (mark: string) => board(Array.from({ length: 200 }, (_, at) => ({ id: `n${at}`, kind: 'list', x: 0, y: at * 100, text: Array.from({ length: 100 }, (__, row) => `${mark}${at}.${row}`).join('\n') })));
  const [before, after] = [written('a'), written('b')];
  const began = performance.now();
  expect(boardSaid(before, after)).toHaveLength(40_000);
  expect(performance.now() - began).toBeLessThan(1500);
});
