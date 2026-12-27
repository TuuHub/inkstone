import { expect, test } from 'bun:test';

import { boardCode, boardFrom, mergeBoards, patchBoard, type Board, type Item } from '../src/board.ts';
import { codeIn, kindOf, widgetMaker } from '../src/index.ts';

const code = (...items: object[]) => JSON.stringify({ board: 1, items });
const BOARD = boardFrom(code(
  { id: 'a', kind: 'card', x: 0, y: 0, text: 'Draft' },
  { id: 'b', kind: 'card', x: 300, y: 0, text: 'Ship', tone: 'blue' },
  { id: 'ab', kind: 'line', from: 'a', to: 'b' },
));
const by = (board: Board) => Object.fromEntries(board.items.map((item) => [item.id, item])) as Record<string, Item & Record<string, unknown>>;

test('a board is its list, and says what is wrong with one that is not', () => {
  expect(kindOf(code())).toBe('board');
  expect(codeIn(`Here:\n\n\`\`\`json\n${code()}\n\`\`\``)).toBe(code());
  expect(by(BOARD).a).toMatchObject({ w: 240, h: 80 });
  // What is not known of a thing is left out, and a line goes with what it joined.
  expect(boardFrom(code({ id: 'a', kind: 'card', x: 0, y: 0, color: 'red' }, { id: 'l', kind: 'line', from: 'a', to: 'gone' })).items).toEqual([{ id: 'a', kind: 'card', x: 0, y: 0, w: 240, h: 80 }]);
  for (const [bad, why] of [
    [{ id: 'a', kind: 'star', x: 0, y: 0 }, '"kind" is one of'],
    [{ id: 'a', kind: 'card' }, 'needs "x" and "y"'],
    [{ id: 'a', kind: 'card', x: 0, y: 0, tone: '#f00' }, '"tone" is one of'],
    [{ id: 'a', kind: 'html', x: 0, y: 0 }, 'needs "code"'],
    [{ id: 'a', kind: 'line', from: 'b' }, '"from" and "to"'],
    [{ kind: 'card', x: 0, y: 0 }, 'needs an "id"'],
  ] as const) expect(() => boardFrom(code(bad))).toThrow(why);
  expect(() => boardFrom('{"board":1,"items":[')).toThrow('no JSON');
  expect(() => boardFrom(code({ id: 'a', kind: 'card', x: 0, y: 0 }, { id: 'a', kind: 'card', x: 0, y: 0 }))).toThrow('Two items');
});

test('its code holds nothing a browser takes for a tag, and reads back the same', () => {
  const made = boardCode(boardFrom(code({ id: 'h', kind: 'html', x: 0, y: 0, code: '<p></script></p>' })));
  expect(made).not.toContain('<');
  expect(boardFrom(made).items[0]).toMatchObject({ code: '<p></script></p>' });
});

test('a board brings components of its own, and keeps them', () => {
  const with_ = JSON.stringify({ board: 1, parts: { price: { html: '<h3>{title}</h3>', w: 200 } }, items: [{ id: 'a', kind: 'price', x: 0, y: 0 }] });
  const board = boardFrom(with_);
  expect(board.items[0]).toMatchObject({ kind: 'price', w: 200, h: 80 });
  expect(boardFrom(boardCode(board))).toEqual(board);
  // What is said on top of it may use it, and bring another.
  const next = patchBoard(board, JSON.stringify({ board: 1, parts: { seal: { html: '<b>ok</b>' } }, items: [{ id: 'b', kind: 'price', x: 0, y: 100 }, { id: 'c', kind: 'seal', x: 0, y: 200 }] }));
  expect(Object.keys(next.parts!)).toEqual(['price', 'seal']);
  expect(mergeBoards(board, board, next)).toEqual(next);
  for (const parts of [{ card: { html: 'x' } }, { 'Big One': { html: 'x' } }, { price: {} }]) expect(() => boardFrom(JSON.stringify({ board: 1, parts, items: [] }))).toThrow();
});

test('an agent changes what it names, and all else stays', () => {
  const next = by(patchBoard(BOARD, code({ id: 'a', text: 'Write' }, { id: 'c', kind: 'tag', x: 0, y: 200 }, { id: 'b', gone: true })));
  expect(next.a).toMatchObject({ text: 'Write', x: 0, w: 240 });
  expect(next.c).toMatchObject({ kind: 'tag' });
  expect(Object.keys(next)).toEqual(['a', 'c']);
});

test('two change one board, and neither loses what the other did', () => {
  const mine = patchBoard(BOARD, code({ id: 'a', x: 40 }, { id: 'ab', gone: true }, { id: 'm', kind: 'card', x: 0, y: 100 }));
  const theirs = patchBoard(BOARD, code({ id: 'b', text: 'Publish' }, { id: 't', kind: 'card', x: 0, y: 200 }));
  const both = by(mergeBoards(BOARD, mine, theirs));
  expect(both.a).toMatchObject({ x: 40 });
  expect(both.b).toMatchObject({ text: 'Publish' });
  expect(Object.keys(both).toSorted()).toEqual(['a', 'b', 'm', 't']);
});

test('a board is made into a page that draws it, with what runs on it', async () => {
  const make = widgetMaker({ read: async (name) => new TextEncoder().encode(`/* ${name} */`) });
  const made = await make(code({ id: 'h', kind: 'html', x: 0, y: 0, code: '<button onclick="x()">Go</button>' }));
  expect(made.kind).toBe('board');
  expect(made.page).toContain('window.__board=');
  expect(made.page).toContain('window.__pages={"h":');
  expect(made.page).toContain(Buffer.from('/* board.js */').toString('base64'));
  await expect(make(code({ id: 'h', kind: 'html', x: 0, y: 0, code: code() }))).rejects.toThrow('does not go on a board');
  await expect(make(code({ id: 'a', kind: 'card' }))).rejects.toThrow('needs "x" and "y"');
  // On top of the one before, only what changes need be said.
  const next = await make(code({ id: 'b', text: 'Publish' }), '', boardCode(BOARD));
  expect(by(boardFrom(next.code)).a).toMatchObject({ text: 'Draft' });
});
