// An agent draws on a board without saying where anything goes: everything gets
// a place where its words fit and nothing is on anything else, and what has a
// place is not moved.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { flowchart } from '../src/place/mermaid.ts';
import { boardNotes, checkedCode, standing } from '../src/place/notes.ts';
import { placedCode } from '../src/place/place.ts';
import { sized } from '../src/place/size.ts';
import { widgetGuide } from '#core/shared/text/widget-guide.ts';
import type { Box } from '../src/routes.ts';
import { boardCode, boardFrom, LAYOUTS, patchBoard, PARTS, SIDES, SIZES, TONES, type Board, type Line, type Node } from '../src/board.ts';
import { Place } from '../../../tests/fakes.ts';

type Said = Record<string, unknown>;

const nodes = (board: Board) => board.items.filter((item) => item.kind !== 'line') as Node[];
const lines = (board: Board) => board.items.filter((item) => item.kind === 'line') as Line[];
const of = (board: Board, id: string) => board.items.find((item) => item.id === id) as Node;
const within = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

/** Every two boxes are apart, or one is a frame that holds the other whole. */
function tidy(board: Board) {
  const all = nodes(board).map((node) => ({ node, box: standing(node) }));
  const wrong = all.flatMap((a, at) => all.slice(at + 1).flatMap((b) => (apart(a.box, b.box)
    || (a.node.kind === 'frame' && within(b.box, a.box)) || (b.node.kind === 'frame' && within(a.box, b.box)) ? [] : [`${a.node.id} on ${b.node.id}`])));
  expect(wrong).toEqual([]);
  // Nothing grows past the size it was given, so what is stored is what is seen.
  expect(all.filter(({ node, box }) => box.h !== node.h).map(({ node }) => node.id)).toEqual([]);
}

/** A new board as it is stored, from what an agent gave. */
function made(said: Said) {
  const drawn = placedCode(JSON.stringify({ board: 1, ...said }), null);
  return { board: boardFrom(checkedCode(drawn.code)), notes: drawn.notes };
}
/** And one that is there, changed. */
function changed(board: Board, said: Said) {
  const drawn = placedCode(JSON.stringify({ board: 1, items: [], ...said }), boardCode(board));
  return { board: patchBoard(board, drawn.code), notes: drawn.notes };
}

const card = (id: string, text = `Thing ${id}`, more: Said = {}) => ({ id, kind: 'card', text, ...more });
const line = (from: string, to: string, more: Said = {}) => ({ id: `${from}-${to}`, kind: 'line', from, to, ...more });

test('a flow is laid out downwards, its lines taking hold of the sides that face', () => {
  const { board, notes } = made({ items: [card('draft', 'Draft\nBy Friday'), { id: 'ok', kind: 'diamond', text: 'Good enough?' }, card('out', 'Publish'), line('draft', 'ok'), line('ok', 'out', { text: 'yes' }), line('ok', 'draft', { text: 'no' })] });
  tidy(board);
  expect(notes).toEqual([]);
  expect(boardNotes(board)).toEqual([]);
  const [draft, ok, out] = ['draft', 'ok', 'out'].map((id) => of(board, id)) as [Node, Node, Node];
  expect([draft.y + draft.h < ok.y, ok.y + ok.h < out.y]).toEqual([true, true]);
  expect(lines(board).map(({ from, fromSide, toSide }) => [from, fromSide, toSide])).toEqual([['draft', 'bottom', 'top'], ['ok', 'bottom', 'top'], ['ok', 'right', 'right']]);
});

test('cycles, a line to itself and parts that nothing joins', () => {
  const { board } = made({ items: [
    ...['a', 'b', 'c', 'd', 'e', 'lonely'].map((id) => card(id)),
    line('a', 'b'), line('b', 'c'), line('c', 'a'), line('b', 'b', { text: 'again' }), line('d', 'e'), line('e', 'd'),
    { id: 'title', kind: 'heading', text: 'Two rings' },
  ] });
  tidy(board);
  expect(boardNotes(board).filter((note) => !note.includes('"b" has no room'))).toEqual([]);
});

test('sixty of them, joined any way, do not lie on one another', () => {
  // Deterministic, so that a failure can be seen again.
  let seed = 7;
  const next = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  const kinds = ['box', 'oval', 'diamond', 'parallelogram', 'hexagon', 'cylinder', 'document', 'card', 'note', 'stat', 'person', 'list', 'chart', 'callout'];
  const items: Said[] = Array.from({ length: 60 }, (_, at) => ({ id: `n${at}`, kind: kinds[next(kinds.length)]!, text: `${'word '.repeat(1 + next(12))}\n${'second '.repeat(next(5))}` }));
  for (let at = 0; at < 70; at += 1) items.push({ id: `l${at}`, kind: 'line', from: `n${next(60)}`, to: `n${next(60)}` });
  for (const layout of LAYOUTS) {
    const { board } = made({ items, layout });
    tidy(board);
    expect(nodes(board)).toHaveLength(60);
  }
});

test('long words, in Chinese and in English, have room in every kind that has words', () => {
  const words = {
    chinese: '这是一段很长的中文说明文字，没有任何空格，用来检查每一种形状都能放得下而不会被裁掉或者长到别的东西上面去',
    english: 'Internationalization of pneumonoultramicroscopicsilicovolcanoconiosis is a considerably longer explanation than anyone would write',
    short: '好',
  };
  const kinds = PARTS.filter((kind) => !['frame', 'html', 'image', 'qr', 'path'].includes(kind));
  const items = kinds.flatMap((kind) => Object.entries(words).map(([name, text]) => ({ id: `${kind}-${name}`, kind, text: `${text}\n${text}` })));
  const { board } = made({ items, layout: 'grid' });
  tidy(board);
  for (const node of nodes(board)) {
    const [w, h] = SIZES[node.kind as keyof typeof SIZES];
    expect([node.id, node.w >= w, node.h >= h]).toEqual([node.id, true, true]);
  }
  // A button's label is one line, so it is as wide as that.
  expect(of(board, 'button-english').w).toBeGreaterThan(800);
  expect(sized('box', '', {}, { w: 90 })).toEqual({ w: 90, h: 72 });
});

test('what says which frame it is in is inside it, and frames are as large as they need to be', () => {
  const { board } = made({ items: [
    { id: 'outer', kind: 'frame', text: 'Outer' }, { id: 'inner', kind: 'frame', text: 'Inner', in: 'outer', layout: 'right' }, { id: 'side', kind: 'frame', text: 'Side' },
    card('a', 'A', { in: 'inner' }), card('b', 'B', { in: 'inner' }), card('c', 'C', { in: 'outer' }), card('d', 'D', { in: 'side' }), card('e'),
    line('a', 'b'), line('c', 'a'), line('b', 'd'), line('e', 'c'),
  ] });
  tidy(board);
  const box = (id: string) => of(board, id);
  expect([within(box('inner'), box('outer')), within(box('a'), box('inner')), within(box('b'), box('inner')), within(box('c'), box('outer')), within(box('d'), box('side'))]).toEqual([true, true, true, true, true]);
  expect([within(box('e'), box('outer')), within(box('c'), box('inner'))]).toEqual([false, false]);
  expect(box('a').x + box('a').w).toBeLessThan(box('b').x);
  expect(JSON.stringify(board)).not.toContain('"in"');
});

test('a mermaid flowchart is drawn, under its ids, and what a board has nothing for is named', () => {
  const { board, notes } = made({ mermaid: [
    'flowchart LR',
    '  subgraph web [Web 前端]',
    '    ui([Browser]) --> api',
    '  end',
    '  subgraph back [Back]',
    '    subgraph data [Data]',
    '      db[(Postgres)]',
    '      cache[(Redis)]',
    '    end',
    '    api{{API}} -->|reads| db',
    '    api -.-> cache',
    '    api --- logs>Logs]',
    '  end',
    '  style ui fill:#f00',
    '  click db "https://example.com"',
    '  classDef hot fill:#f96',
    '  linkStyle 0 stroke:red',
  ].join('\n') });
  tidy(board);
  expect(nodes(board).map(({ id, kind }) => [id, kind]).sort()).toEqual([['api', 'hexagon'], ['back', 'frame'], ['cache', 'cylinder'], ['data', 'frame'], ['db', 'cylinder'], ['logs', 'box'], ['ui', 'box'], ['web', 'frame']]);
  expect([of(board, 'logs').radius, of(board, 'ui').radius]).toEqual([undefined, 48]);
  expect(of(board, 'web').text).toBe('Web 前端');
  expect([within(of(board, 'data'), of(board, 'back')), within(of(board, 'db'), of(board, 'data')), within(of(board, 'ui'), of(board, 'web'))]).toEqual([true, true, true]);
  expect(lines(board).map(({ id, from, to, text, head }) => [id, from, to, text, head])).toEqual([
    ['ui-api', 'ui', 'api', undefined, undefined], ['api-db', 'api', 'db', 'reads', undefined], ['api-cache', 'api', 'cache', undefined, undefined], ['api-logs', 'api', 'logs', undefined, false],
  ]);
  const all = notes.join('\n');
  for (const word of ['style', 'classDef', 'linkStyle', 'click', '"logs"', 'dotted']) expect(all).toContain(word);
});

test('any shape of graph written as mermaid comes out with nothing on anything else', () => {
  for (const source of [
    'flowchart TD\n A-->B-->C-->A\n C-->C',
    'flowchart BT\n A-->B\n C-->D\n E',
    'flowchart RL\n A-->B & C & D-->E\n E-->A',
    'flowchart TD\n subgraph one\n  subgraph two\n   subgraph three\n    a-->b\n   end\n   c\n  end\n  d\n end\n d-->a\n one-->x\n x-->two',
    'graph LR\n A[这是一个很长很长的节点名称，需要自动换行才能放下] -->|一个很长的连接说明文字| B["An extraordinarily_long_identifier_that_has_no_spaces_in_it_at_all"]',
    `flowchart TD\n${Array.from({ length: 60 }, (_, at) => ` n${Math.floor(at / 3)} --> n${at + 1}`).join('\n')}`,
  ]) {
    const { board } = made({ mermaid: source });
    tidy(board);
  }
});

test('no tag is left in a label by taking another out of its middle', () => {
  const { items } = made({ mermaid: 'flowchart TD\n A["<<b>script>x</<i>script>"]' }).board;
  expect((items[0] as Node).text).toBe('x');
});

test('what is not a flowchart, or does not parse, is refused with what the parser says', () => {
  expect(() => made({ mermaid: 'sequenceDiagram\n A->>B: hi' })).toThrow('mermaid, line 1: Expected `graph` or `flowchart`');
  expect(() => made({ mermaid: 'flowchart TD\n A[open' })).toThrow('mermaid, line 2: Unclosed node label');
  // Whoever says it puts the stop behind it.
  for (const wrong of ['flowchart TD\n a[', 'flowchart TD\n A[open', 'flowchart TD\n a --']) expect(() => made({ mermaid: wrong })).toThrow(/[^.]$/u);
  expect(() => made({ mermaid: 'swimlane LR\n A-->B' })).toThrow('mermaid');
  expect(() => made({ mermaid: 3 })).toThrow('"mermaid" is a string');
  expect(() => flowchart('flowchart TD\n A-->B', null)).not.toThrow();
});

test('two frames of one name, drawn again from the same flowchart, stay two', () => {
  const mermaid = 'flowchart TD\nsubgraph The same\n  a\nend\nsubgraph The same\n  b\nend';
  const { board } = changed(made({ mermaid }).board, { mermaid, arrange: true });
  const frames = nodes(board).filter((node) => node.kind === 'frame').map((frame) => standing(frame));
  expect(frames).toHaveLength(2);
  expect(['a', 'b'].map((id) => frames.findIndex((frame) => within(standing(of(board, id)), frame)))).toEqual([0, 1]);
});

test('a box that comes by the id a line has takes it, and the line is drawn under another', () => {
  const { board } = changed(made({ mermaid: 'flowchart TD\n  a --> b' }).board, { mermaid: 'flowchart TD\n  a --> b\n  a-b[Extra]' });
  expect(of(board, 'a-b')).toMatchObject({ kind: 'box', text: 'Extra' });
  expect(lines(board).map(({ from, to }) => [from, to])).toEqual([['a', 'b']]);
});

test('words set large are given the room they take, and nothing comes to lie on them', () => {
  const large = card('a', 'Hello\nand welcome', { fontSize: 100 });
  const { board, notes } = made({ layout: 'down', items: [large, card('b', 'Below'), line('a', 'b')] });
  // Two lines of 120 points each, and more where one is broken.
  expect(of(board, 'a').h).toBeGreaterThan(240);
  tidy(board);
  expect(notes).toEqual([]);
});

test('a frame said to be in one that lies inside it is arranged, not broken on', () => {
  const { board } = made({ items: [{ id: 'outer', kind: 'frame', x: 0, y: 0, w: 600, h: 500 }, { id: 'inner', kind: 'frame', x: 50, y: 50, w: 300, h: 250 }] });
  const after = changed(board, { arrange: true, items: [{ id: 'outer', in: 'inner' }] }).board;
  expect(within(standing(of(after, 'outer')), standing(of(after, 'inner')))).toBe(true);
});

test('what has a place is not moved, and what is new goes near what it joins, where there is room', () => {
  const first = boardFrom(JSON.stringify({ board: 1, items: [
    { id: 'a', kind: 'card', x: 17, y: 3, text: 'A' }, { id: 'b', kind: 'card', x: 17, y: 200, text: 'B' },
    { id: 'box', kind: 'frame', x: 600, y: 0, w: 220, h: 140, text: 'Box' }, { id: 'c', kind: 'card', x: 620, y: 40, w: 180, text: 'C' },
    line('a', 'b'),
  ] }));
  const { board } = changed(first, { items: [card('d', 'D'), line('b', 'd'), card('e', 'E', { in: 'box' }), card('f', 'F'), line('a', 'f')] });
  tidy(board);
  for (const item of first.items) expect(of(board, item.id)).toMatchObject(item.id === 'box' ? { x: 600, y: 0 } : item);
  const [b, d, e, a, f] = ['b', 'd', 'e', 'a', 'f'].map((id) => of(board, id)) as [Node, Node, Node, Node, Node];
  // Under what it follows, as the lines of this board go.
  expect([d.y > b.y + b.h, Math.abs(d.x - b.x) < 40]).toEqual([true, true]);
  expect(Math.hypot(f.x - a.x, f.y - a.y)).toBeLessThan(400);
  expect(within(e, of(board, 'box'))).toBe(true);
  // In a frame as anywhere, one that a line joins is far enough off for the line to be seen.
  const joined = changed(board, { items: [card('g', 'G', { in: 'box' }), line('e', 'g')] }).board;
  expect(of(joined, 'g').y - (e.y + e.h)).toBeGreaterThanOrEqual(48);

  // "in" for what has a place already is said not to move it.
  const moved = changed(board, { items: [{ id: 'a', in: 'box' }] });
  expect(of(moved.board, 'a')).toMatchObject({ x: 17, y: 3 });
  expect(moved.notes.join()).toContain('"a" stays where it is');
});

test('many new things with no lines go in together, and quickly', () => {
  const first = boardFrom(JSON.stringify({ board: 1, items: Array.from({ length: 500 }, (_, at) => ({ id: `a${at}`, kind: 'card', x: (at % 3) * 300, y: Math.floor(at / 3) * 130 })) }));
  const from = performance.now();
  const { board } = changed(first, { items: Array.from({ length: 500 }, (_, at) => card(`b${at}`)) });
  expect(performance.now() - from).toBeLessThan(2000);
  tidy(board);
  // As a grid, not one long column.
  expect(new Set(nodes(board).filter(({ id }) => id.startsWith('b')).map(({ x }) => x)).size).toBeGreaterThan(1);
});

test('a board that comes with all its places is stored as it came', () => {
  const items = [{ id: 'a', kind: 'card', x: 0, y: 0, w: 240, h: 80 }, { id: 'b', kind: 'card', x: 0, y: 200, w: 240, h: 80 }, line('a', 'b')];
  const said = JSON.stringify({ board: 1, items });
  expect(boardFrom(placedCode(said, null).code)).toEqual(boardFrom(said));
});

test('all is laid out anew only when that is asked for outright', () => {
  const messy = boardFrom(JSON.stringify({ board: 1, items: [
    { id: 'f', kind: 'frame', x: 100, y: 100, w: 600, h: 400, text: 'F' }, { id: 'a', kind: 'card', x: 120, y: 160, text: 'A' }, { id: 'b', kind: 'card', x: 130, y: 170, text: 'B' },
    { id: 'tag', kind: 'tag', x: 122, y: 162, w: 40, h: 16, text: 't' }, { id: 'c', kind: 'card', x: 150, y: 180, text: 'C' }, line('b', 'a', { fromSide: 'left', toSide: 'left' }), line('b', 'c'),
  ] }));
  expect(changed(messy, { items: [card('d')] }).board.items.slice(0, messy.items.length)).toEqual(messy.items);
  const { board } = changed(messy, { arrange: true });
  const solid = { ...board, items: board.items.filter((item) => item.id !== 'tag') };
  tidy(solid);
  const [f, a, b, tag] = ['f', 'a', 'b', 'tag'].map((id) => of(board, id)) as [Node, Node, Node, Node];
  expect([f.x, f.y, within(a, f), within(b, f), a.y > b.y]).toEqual([100, 100, true, true, true]);
  // What lay on another goes with it.
  expect([tag.x - a.x, tag.y - a.y]).toEqual([2, 2]);
  expect(lines(board)[0]).toMatchObject({ fromSide: 'bottom', toSide: 'top' });
});

test('what lies on what lies on another goes with both, whichever is said first', () => {
  const messy = boardFrom(JSON.stringify({ board: 1, items: [
    { id: 'tag', kind: 'tag', x: 530, y: 530, w: 40, h: 16, text: 't' }, { id: 'inner', kind: 'box', x: 520, y: 520, w: 100, h: 60 }, { id: 'outer', kind: 'box', x: 500, y: 500, w: 200, h: 150 },
    { id: 'other', kind: 'card', x: 0, y: 0, text: 'O' },
  ] }));
  const { board } = changed(messy, { arrange: true });
  const [tag, inner, outer] = ['tag', 'inner', 'outer'].map((id) => of(board, id)) as [Node, Node, Node];
  expect([tag.x - inner.x, tag.y - inner.y, inner.x - outer.x, inner.y - outer.y]).toEqual([10, 10, 20, 20]);
});

test('a frame with a name of its own is not taken for one that was given none', () => {
  const there = made({ items: [{ id: 'f', kind: 'frame', x: 0, y: 0, text: 'The same' }] }).board;
  const { board } = changed(there, { mermaid: 'flowchart TD\nsubgraph The same\n  a\nend\nsubgraph f [The same]\n  b\nend' });
  const frames = nodes(board).filter((node) => node.kind === 'frame').map((frame) => frame.id);
  expect(new Set(frames).size).toBe(2);
  expect(frames).toHaveLength(2);
});

test('a frame that was given no name is found again by its words as they are shown', () => {
  const mermaid = 'flowchart TD\nsubgraph "A &amp; <i>B</i>"\n  a\nend';
  const { board } = changed(changed(made({ mermaid }).board, { mermaid, arrange: true }).board, { mermaid, arrange: true });
  expect(nodes(board).filter((node) => node.kind === 'frame')).toHaveLength(1);
});

test('a frame that was given no name is not one whose id a thing of the same flowchart has', () => {
  const there = made({ items: [{ id: 'f', kind: 'frame', x: 0, y: 0, text: 'The same' }] }).board;
  const { board } = changed(there, { mermaid: 'flowchart TD\nsubgraph The same\n  a\nend\nf[Other] --> a' });
  expect(nodes(board).filter((node) => node.kind === 'frame' && node.id !== 'f')).toHaveLength(1);
  expect(of(board, 'f').text).toBe('Other');
});

test('frames drawn around things that are there hold them where they are, or are left out and said to be', () => {
  const { board } = made({ mermaid: 'flowchart LR\n a --> b --> c --> d' });
  const grouped = changed(board, { mermaid: 'flowchart LR\n subgraph one [Prepare]\n  a\n  b\n end\n subgraph two [Model]\n  c\n  d\n end' });
  tidy(grouped.board);
  expect(grouped.notes).toEqual([]);
  for (const [frame, held] of [['one', ['a', 'b']], ['two', ['c', 'd']]] as const) {
    for (const id of held) expect(within(standing(of(grouped.board, id)), standing(of(grouped.board, frame)))).toBe(true);
  }
  expect(['a', 'b', 'c', 'd'].map((id) => [of(grouped.board, id).x, of(grouped.board, id).y])).toEqual(['a', 'b', 'c', 'd'].map((id) => [of(board, id).x, of(board, id).y]));
  // Around the first and the last, the two in between would be taken in too.
  const apart = changed(board, { items: [{ id: 'odd', kind: 'frame', text: 'Ends' }, { id: 'a', in: 'odd' }, { id: 'd', in: 'odd' }] });
  tidy(apart.board);
  expect(apart.board.items.some(({ id }) => id === 'odd')).toBe(false);
  expect(apart.notes).toEqual([expect.stringContaining('Frame "odd" is not drawn')]);
});

test('a step put between two goes between them, as near as there is room', () => {
  const { board } = made({ items: [card('a'), card('b'), line('a', 'b')] });
  const more = changed(board, { items: [card('mid'), line('a', 'mid'), line('mid', 'b'), { id: 'a-b', gone: true }] });
  tidy(more.board);
  const [a, mid, b] = ['a', 'mid', 'b'].map((id) => of(more.board, id)) as [Node, Node, Node];
  // Level with the middle of the two, and beside them, which is where the room is.
  expect(Math.abs(mid.y + mid.h / 2 - (a.y + b.y + b.h) / 2)).toBeLessThanOrEqual(1);
  expect(apart(mid, a) && apart(mid, b)).toBe(true);
  // With a way back down the right of the two, it goes to the left, and crosses nothing.
  const looped = made({ items: [card('a'), card('b'), line('a', 'b'), line('b', 'a')] }).board;
  const left = changed(looped, { items: [card('mid'), line('a', 'mid'), line('mid', 'b'), { id: 'a-b', gone: true }] }).board;
  expect(of(left, 'mid').x + of(left, 'mid').w).toBeLessThan(of(left, 'a').x);
});

test('arranged anew, what stood side by side in a frame does so again', () => {
  const { board } = made({ items: [{ id: 'f', kind: 'frame', text: 'Team', layout: 'right' }, ...['a', 'b', 'c'].map((id) => card(id, id, { in: 'f' }))] });
  const again = changed(board, { arrange: true }).board;
  expect(new Set(['a', 'b', 'c'].map((id) => of(again, id).y)).size).toBe(1);
});

test('a line between two frames does not lie on one between things in them', () => {
  const { board } = made({ mermaid: 'flowchart TD\n subgraph a\n  a1 --> a2\n end\n subgraph b\n  b1 --> b2\n end\n a --> b\n a2 --> b1' });
  const sides = Object.fromEntries(lines(board).map(({ id, fromSide, toSide }) => [id, `${fromSide} ${toSide}`]));
  expect(sides['a-b']).toBe('bottom top');
  expect(sides['a2-b1']).not.toBe('bottom top');
});

test('two a few points out of line are put in line, so that the line between them is straight', () => {
  const { board } = made({ items: [card('a'), { id: 'q', kind: 'diamond', text: 'Is it good enough to go?' }, card('b'), line('a', 'q'), line('q', 'b'), line('q', 'a')] });
  const [q, b] = [of(board, 'q'), of(board, 'b')];
  expect(q.x + q.w / 2).toBe(b.x + b.w / 2);
});

test('frames that follow one another are layers: as broad as each other, what is in them in the same columns, and the lines straight', () => {
  const things = { gate: ['front', 'card'], order: ['middle', 'card'], pay: ['middle', 'card'], stock: ['middle', 'card'], pg: ['back', 'cylinder'], redis: ['back', 'cylinder'], kafka: ['back', 'cylinder'] };
  const joins = [['gate', 'order'], ['gate', 'pay'], ['gate', 'stock'], ['order', 'pg'], ['pay', 'kafka'], ['stock', 'redis']];
  const { board } = made({ items: [
    { id: 'title', kind: 'heading', text: 'Orders' },
    ...['front', 'middle', 'back'].map((id) => ({ id, kind: 'frame', text: id })),
    ...Object.entries(things).map(([id, [frame, kind]]) => ({ id, kind, in: frame, text: id })),
    ...joins.map(([from, to]) => ({ id: `${from}>${to}`, kind: 'line', from, to })),
  ] });
  tidy(board);
  const [front, middle, back] = ['front', 'middle', 'back'].map((id) => of(board, id));
  for (const one of [middle!, back!]) expect([one.x, one.w]).toEqual([front!.x, front!.w]);
  expect(of(board, 'title').x).toBe(front!.x);
  expect(new Set(['order', 'pay', 'stock'].map((id) => of(board, id).y)).size).toBe(1);
  const centre = (id: string) => of(board, id).x + of(board, id).w / 2;
  // The last two of the back were said the other way about, and would have crossed.
  for (const [from, to] of joins.slice(3)) expect(centre(to!)).toBe(centre(from!));
  for (const line of lines(board)) expect([line.fromSide, line.toSide]).toEqual(['bottom', 'top']);
});

test('what follows one thing stands in the order it was said in, and what only stands in a frame stands close', () => {
  const { board } = made({ items: [
    { id: 'root', kind: 'card', text: 'O1' }, ...['a', 'b', 'c'].map((id) => ({ id, kind: 'card', text: id })),
    ...['a', 'b', 'c'].map((id) => ({ id: `l${id}`, kind: 'line', from: 'root', to: id })),
  ] });
  expect(of(board, 'a').x).toBeLessThan(of(board, 'b').x);
  expect(of(board, 'b').x).toBeLessThan(of(board, 'c').x);
  const { board: phone } = made({ layout: 'right', items: [
    { id: 'one', kind: 'frame', text: 'Home' }, { id: 'two', kind: 'frame', text: 'Shop' },
    { id: 'a', kind: 'card', in: 'one', text: 'a' }, { id: 'b', kind: 'card', in: 'one', text: 'b' }, { id: 'c', kind: 'card', in: 'two', text: 'c' },
    { id: 'l', kind: 'line', from: 'a', to: 'two' },
  ] });
  tidy(phone);
  expect(of(phone, 'b').y - of(phone, 'a').y - of(phone, 'a').h).toBe(24);
});

test('a line whose ends the agent moves so that its sides no longer fit is given others', () => {
  const { board } = made({ items: [card('a'), card('b'), line('a', 'b')] });
  const moved = changed(board, { items: [{ id: 'b', x: 400, y: 10 }] }).board;
  const [only] = lines(moved);
  expect([only!.fromSide, only!.toSide]).not.toEqual(['bottom', 'top']);
});

test('a line to nothing is said to be left out, and a picture of several code points takes the room of one', () => {
  const { board, notes } = made({ items: [card('a'), line('a', 'nobody'), { id: 'go', kind: 'button', text: '👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦' }] });
  expect(lines(board)).toEqual([]);
  expect(notes).toEqual(['Line "a-nobody" is not drawn: "nobody" is no item on the board.']);
  expect(of(board, 'go').w).toBeLessThan(160);
});

test('what would hold the server up, or fit on no board, is refused or set out simply, at once', () => {
  const chart = (count: number, of_: (i: number) => string) => ({ mermaid: `flowchart TD\n${Array.from({ length: count }, (_, i) => of_(i)).join('\n')}` });
  const before = performance.now();
  // Too many lines to lay out by: rows, and said.
  const many = made(chart(400, (i) => `n${i % 90} --> n${(i * 7 + 1) % 90}`));
  expect(many.notes[0]).toContain('400 lines are too many to lay out by');
  tidy(many.board);
  expect(() => made(chart(1500, (i) => `n${i % 900} --> n${(i + 1) % 900}`))).toThrow('A board holds 2000 items at most');
  expect(() => made(chart(1, () => `a["${'word '.repeat(14_000)}"]`))).toThrow('mermaid: at most 60000 characters');
  expect(() => made(chart(1, () => `a["${'x'.repeat(10_001)}"]`))).toThrow('a label is longer than 10000 characters');
  expect(() => made(chart(1, () => `${'n'.repeat(90)} --> b`))).toThrow('is longer than 80 characters');
  expect(() => made({ items: Array.from({ length: 60 }, (_, i) => card(`n${i}`, '字'.repeat(9000))) })).toThrow('too large for one board');
  // Numbers that stand for no letter are signs, not a crash.
  expect(of(made(chart(1, () => 'a["#99999999999; #55296;"]')).board, 'a').text).toBe('\ufffd \ufffd');
  expect(performance.now() - before).toBeLessThan(5000);
});

test('what cannot be meant is refused', () => {
  expect(() => made({ items: [card('a', 'A', { x: 3 })] })).toThrow('Item "a": needs "x" and "y", numbers');
  expect(() => made({ items: [card('a', 'A', { in: 'nowhere' })] })).toThrow('"in" names a frame');
  expect(() => made({ items: [{ id: 'f', kind: 'frame', in: 'g' }, { id: 'g', kind: 'frame', in: 'f' }] })).toThrow('cannot be in each other');
  expect(() => made({ items: [card('a', 'A', { layout: 'down' })] })).toThrow('only a frame');
  expect(() => made({ items: [card('a')], layout: 'sideways' })).toThrow('"layout" is one of down, right, grid');
});

// --- As an agent does it ---------------------------------------------------------------------------

const at = new Place();
let key = '';
beforeAll(async () => {
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  mkdirSync(join(at.folder, 'parts'), { recursive: true });
  writeFileSync(join(at.folder, 'parts/board.js'), '/* board */');
  await at.start();
  const answer = await fetch(`${at.origin}/api/agents`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie }, body: JSON.stringify({ name: 'Drawer', may: 'write' }) });
  key = (await answer.json() as { key: string }).key;
});
afterAll(() => at.stop());

async function mcp(method: string, params: object = {}): Promise<any> {
  return (await (await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json() as { result: unknown }).result;
}
async function tool(name: string, input: object): Promise<Record<string, any>> {
  const result = await mcp('tools/call', { name, arguments: input });
  return result.isError ? { error: result.content[0].text } : JSON.parse(result.content[0].text);
}

test('the boards shown to an agent are ones it can copy, and it is told that places can be left out', () => {
  expect(widgetGuide(at.origin)).toContain('Leave out `x`, `y`, `w` and `h`');
  for (const [example] of widgetGuide(at.origin).matchAll(/\{"board":1.*?\}(?=`)/gu)) {
    tidy(boardFrom(checkedCode(placedCode(example, null).code)));
  }
  expect([...widgetGuide(at.origin).matchAll(/\{"board":1.*?\}(?=`)/gu)].length).toBe(2);
});

test('the schema says what a board takes, as the board itself has it', async () => {
  const tools = (await mcp('tools/list')).tools as { name: string; inputSchema: { properties: Record<string, any> } }[];
  const { board } = tools.find(({ name }) => name === 'write')!.inputSchema.properties;
  for (const word of [...PARTS, ...TONES, ...SIDES, 'x, y, w, h may be left out']) expect(board.description).toContain(word);
  expect(board.properties.layout.enum).toEqual([...LAYOUTS]);
  expect(Object.keys(board.properties)).toEqual(['layout', 'mermaid', 'svg', 'arrange']);
});

test('an agent draws and adds to a board without one number, over MCP', async () => {
  const drawn = await tool('attach', { code: '{"board":1,"mermaid":"flowchart TD\\n a[Write] --> b{Ready?}\\n b -->|yes| c([Publish])"}', title: 'How a post goes out' });
  expect(drawn.notes).toBeUndefined();
  const post = await tool('write', { title: 'Going out', markdown: `Here.\n\n${drawn.markdown}` });
  const change = await tool('write', { post: post.id, why: 'More', board: { items: [{ id: 'd', kind: 'note', text: 'Sleep on it' }, { id: 'b-d', kind: 'line', from: 'b', to: 'd' }], mermaid: 'flowchart TD\n c --> e[Tell people]' } });
  expect(change.changed ?? change).toBeTruthy();
  const now = async () => boardFrom(JSON.stringify(await tool('read', { post: post.id, widget: change.board })));
  const stored = await now();
  tidy(stored);
  expect(nodes(stored).map(({ id }) => id).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  expect(lines(stored).map(({ id }) => id).sort()).toEqual(['a-b', 'b-c', 'b-d', 'c-e']);
  // Only what was asked for moved: nothing that was there before.
  const before = boardFrom(await (await fetch(`${at.origin}/api/widgets/${String(drawn.address).split('/').at(-1)}`, { headers: { cookie: at.cookie } })).json().then((got: any) => got.code));
  for (const item of nodes(before)) expect(of(stored, item.id)).toMatchObject({ x: item.x, y: item.y });

  expect((await tool('write', { post: post.id, why: 'Tidy', board: { arrange: true, layout: 'right' } })).changed).toBeTruthy();
  const after = await now();
  tidy(after);
  expect(of(after, 'b').x).toBeGreaterThan(of(after, 'a').x + of(after, 'a').w);
  // Arranged as it is already, nothing is written, and that is no mistake.
  expect((await tool('write', { post: post.id, why: 'Tidy', board: { arrange: true, layout: 'right' } })).changed).toBe(false);
});

test('what somebody pastes from a model of their own is placed too, and what has its places keeps them', async () => {
  const paste = async (code: string) => {
    const answer = await fetch(`${at.origin}/api/widgets`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie }, body: JSON.stringify({ code, title: 'Pasted' }) });
    const made = await answer.json() as { src?: string; note?: unknown };
    if (!made.src) return { status: answer.status, code: '' };
    const got = await (await fetch(`${at.origin}/api/widgets/${made.src.split('/').at(-1)}`, { headers: { cookie: at.cookie } })).json() as { code: string };
    return { status: answer.status, code: got.code };
  };
  const without = await paste('```json\n{"board":1,"items":[{"id":"a","kind":"card","text":"A"},{"id":"b","kind":"card","text":"B"},{"id":"l","kind":"line","from":"a","to":"b"}]}\n```');
  expect(without.status).toBe(201);
  tidy(boardFrom(without.code));
  const full = '{"board":1,"items":[\n  {"id":"a","kind":"card","x":0,"y":0},\n  {"id":"b","kind":"card","x":0,"y":200},\n  {"id":"l","kind":"line","from":"a","to":"b"}\n]}';
  // No line is given sides where nothing was placed: it is as its maker drew it.
  expect(boardFrom((await paste(full)).code)).toEqual(boardFrom(full));
  expect((await paste('{"board":1,"mermaid":"flowchart TD\\n A[open"}')).status).toBe(422);
});
