import { expect, test } from 'bun:test';

import { partHtml } from './drawn.ts';
import { boardCode, boardFrom, mergeBoards, patchBoard, type Board, type Item, type Node, aligned, freeSpot } from '../src/board.ts';
import { codeIn, kindOf, widgetMaker } from '../../widgets/src/index.ts';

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
  expect(by(BOARD).a).toMatchObject({ w: 240, h: 94 });
  // What is not known of a thing is left out, and a line goes with what it joined.
  expect(boardFrom(code({ id: 'a', kind: 'card', x: 0, y: 0, colour: 'red' }, { id: 'l', kind: 'line', from: 'a', to: 'gone' })).items).toEqual([{ id: 'a', kind: 'card', x: 0, y: 0, w: 240, h: 94 }]);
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

test('a board has one code, in whatever order its own components were told', () => {
  // Two who have one open learn of the parts in different orders, and each would take the other's picture for another board.
  const [price, plan] = [{ html: '<b>{title}</b>' }, { html: '<i>{title}</i>' }];
  const one: Board = { board: 1, parts: { price, plan }, items: [] };
  expect(boardCode(one)).toBe(boardCode({ board: 1, parts: { plan, price }, items: [] }));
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

test('what a board brings of its own cannot run, lead away or cover what is around it', () => {
  const said = '<a href="https://e.test" style="position:fixed;inset:0">go</a><button popovertarget=y>b</button><div id=y popover>p</div><dialog open>d</dialog><img src=x onerror=alert(1)><script>1</script><div class="tile">{title}</div><p>{body}</p>';
  const html = partHtml({ kind: 'x', text: '<i>t</i>\n"u"' }, { x: { html: said } });
  expect(html).not.toMatch(/<a[\s>]|<button|<dialog|<script|<img|popover|onerror|position|<i>/iu);
  expect(html).toContain('<div class="tile">&lt;i&gt;t&lt;/i&gt;</div>');
});

test('ids and names that every object has are refused, and there are not too many pages inside', () => {
  for (const id of ['constructor', 'toString', '__proto__', '\u001eevil', 'a\u001fx']) expect(() => boardFrom(code({ id, kind: 'card', x: 0, y: 0 }))).toThrow('cannot be');
  expect(() => boardFrom(JSON.stringify({ board: 1, parts: { constructor: { html: 'x' } }, items: [] }))).toThrow('new name');
  expect(() => boardFrom(code(...Array.from({ length: 51 }, (_, at) => ({ id: `h${at}`, kind: 'html', x: 0, y: 0, code: '<p>x</p>' }))))).toThrow('50 html');
});

test('two change one item, and both changes stay', () => {
  const mine = patchBoard(BOARD, code({ id: 'a', x: 40 }));
  const theirs = patchBoard(BOARD, code({ id: 'a', text: 'Write' }));
  expect(by(mergeBoards(BOARD, mine, theirs)).a).toMatchObject({ x: 40, text: 'Write' });
});

test('a line said in another order is the same line', () => {
  const base = patchBoard(BOARD, code({ id: 'ab', fromSide: 'right', toSide: 'left', text: 'then' }));
  const { text, fromSide, toSide, ...line } = by(base).ab as unknown as Record<string, string>;
  const mine = { ...base, items: base.items.map((item) => (item.id === 'ab' ? { ...line, text, fromSide, toSide } as unknown as Item : item)) };
  expect(mergeBoards(base, mine, patchBoard(base, code({ id: 'ab', gone: true }))).items.map((item) => item.id)).toEqual(['a', 'b']);
});

test('what one put over the others stays over them, whatever else was changed', () => {
  const mine = { ...BOARD, items: [BOARD.items[1]!, BOARD.items[2]!, BOARD.items[0]!] };
  const theirs = patchBoard(BOARD, code({ id: 'b', text: 'Publish' }, { id: 'c', kind: 'tag', x: 0, y: 200 }));
  const both = mergeBoards(BOARD, mine, theirs).items.map((item) => item.id);
  expect(both.indexOf('a')).toBeGreaterThan(both.indexOf('b'));
  expect(both.toSorted()).toEqual(['a', 'ab', 'b', 'c']);
});

test('one that I changed while it was taken away stays, with the line that holds it', () => {
  const mine = patchBoard(BOARD, code({ id: 'b', x: 320 }));
  const theirs = patchBoard(BOARD, code({ id: 'b', gone: true }));
  expect(mergeBoards(BOARD, mine, theirs).items.map((item) => item.id).toSorted()).toEqual(['a', 'ab', 'b']);
});

test('all that two wrote on a line whose ends went stays, near where the line was', () => {
  const things = [{ id: 'a', kind: 'card', x: 0, y: 0 }, { id: 'b', kind: 'card', x: 300, y: 0 }, { id: 'c', kind: 'card', x: 600, y: 0 }];
  const base = boardFrom(code(...things, { id: 'l', kind: 'line', from: 'a', to: 'b' }));
  const mine = patchBoard(base, code({ id: 'b', gone: true }, { id: 'l', to: 'c', text: 'm'.repeat(6000) }, { id: 'a', x: 1000 }));
  const theirs = patchBoard(base, code({ id: 'c', gone: true }, { id: 'l', text: 't'.repeat(6000) }));
  const { items } = mergeBoards(base, mine, theirs);
  const words = items.map(({ text = '' }) => text).join('');
  expect([words.split('m').length, words.split('t').length]).toEqual([6001, 6001]);
  const alone = items.filter(({ kind }) => kind === 'text') as Node[];
  expect(new Set(alone.map(({ x, y }) => `${x} ${y}`)).size).toBe(2);
  // Between where the two are by now, or were last.
  expect(alone[0]!.x).toBeGreaterThan(600);
});

test('code that one wrote stays where the other made another kind of thing of it', () => {
  const base = boardFrom(code({ id: 'h', kind: 'html', x: 0, y: 0, code: '<p>One</p>' }));
  const [wrote, turned] = [patchBoard(base, code({ id: 'h', code: '<p>Two</p>' })), patchBoard(base, code({ id: 'h', kind: 'card', code: null, text: 'Card' }))];
  for (const both of [mergeBoards(base, wrote, turned), mergeBoards(base, turned, wrote)]) expect(both.items[0]).toMatchObject({ kind: 'html', code: '<p>Two</p>' });
  expect(mergeBoards(base, base, turned).items[0]).toMatchObject({ kind: 'card', text: 'Card' });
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

test('a dashed line says so, and keeps it', () => {
  const line = { id: 'l', kind: 'line', from: [0, 0], to: [10, 10], dashed: true };
  const board = boardFrom(JSON.stringify({ board: 1, items: [line] }));
  expect(boardFrom(boardCode(board)).items[0]).toMatchObject({ dashed: true });
});

test('a new thing goes where nothing is, as near the middle as that allows, and in sight', () => {
  const middle = { x: 500, y: 300 };
  const seen = { x: 0, y: 0, w: 1000, h: 600 };
  expect(freeSpot([], 200, 100, middle, seen)).toEqual({ x: 400, y: 250 });
  const taken = [{ x: 400, y: 250, w: 200, h: 100 }];
  for (let i = 0; i < 12; i += 1) {
    const { x, y } = freeSpot(taken, 200, 100, middle, seen);
    for (const one of taken) expect(x + 200 <= one.x || one.x + one.w <= x || y + 100 <= one.y || one.y + one.h <= y).toBe(true);
    if (i < 6) expect(x >= 0 && y >= 0 && x + 200 <= 1000 && y + 100 <= 600).toBe(true);
    taken.push({ x, y, w: 200, h: 100 });
  }
});

test('things are lined up by a side or a middle, and spaced evenly', () => {
  const boxes = [{ x: 0, y: 0, w: 100, h: 40 }, { x: 130, y: 90, w: 60, h: 40 }, { x: 400, y: 200, w: 100, h: 40 }];
  expect(aligned(boxes, 'left').map(({ x }) => x)).toEqual([0, 0, 0]);
  expect(aligned(boxes, 'right').map(({ x }) => x)).toEqual([400, 440, 400]);
  expect(aligned(boxes, 'centre').map(({ x }) => x)).toEqual([200, 220, 200]);
  expect(aligned(boxes, 'bottom').map(({ y }) => y)).toEqual([200, 200, 200]);
  expect(aligned(boxes, 'across').map(({ x, y }) => [x, y])).toEqual([[0, 0], [220, 90], [400, 200]]);
  expect(aligned(boxes, 'down').map(({ y }) => y)).toEqual([0, 100, 200]);
});
