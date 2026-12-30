import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { moved, rowsOf, tableFrom, ticked, withBoxes, type Splice } from '../src/rows.ts';
import { boardCode, boardFrom } from '../src/board.ts';
import { partHtml } from '../src/parts.ts';
import { joinLive, liveName, moveRow, readLive, signedBy, signLive } from '../src/live.ts';

const apply = (text: string, splices: Splice[]) => splices.reduce((now, { at, gone, put }) => now.slice(0, at) + put + now.slice(at + gone), text);
/** A row taken from one thing to another, or within one: what both say after. */
function move(kind: string, from: string, row: number, to: string | null, before: number): [string, string] | string {
  const done = moved(kind, { text: from, row }, { text: to ?? from, row: before }, to === null);
  if (!done) return 'stays';
  return to === null ? apply(apply(from, done.from), done.to) : [apply(from, done.from), apply(to, done.to)];
}

test('the rows are the lines that are drawn as rows', () => {
  expect(rowsOf('kanban', 'Todo\nDraft\n\nShip')).toEqual([1, 3]);
  expect(rowsOf('list', 'Todo\nDraft\n\nShip')).toEqual([1, 2, 3]);
  expect(rowsOf('list', 'Shop\n[ ] milk')).toEqual([1]);
  expect(rowsOf('list', '[ ] milk\n[x] eggs')).toEqual([0, 1]);
  // One box is enough for the lines that say nothing to be no rows.
  expect(rowsOf('list', 'Shop\nbread\n\n[ ] milk')).toEqual([1, 3]);
});

test('a row goes where it is put, and the other lines stay as they were written', () => {
  expect(move('kanban', 'Todo\nA\nB\nC', 2, null, 0)).toBe('Todo\nC\nA\nB');
  expect(move('kanban', 'Todo\nA\nB\nC', 0, null, 3)).toBe('Todo\nB\nC\nA');
  expect(move('kanban', 'Todo\nA\nB', 0, null, 1)).toBe('stays');
  expect(move('kanban', 'Todo\nA\nB', 1, 'Done\nC', 1)).toEqual(['Todo\nA', 'Done\nC\nB']);
  expect(move('kanban', 'Todo\nA', 0, 'Done', 0)).toEqual(['Todo', 'Done\nA']);
  expect(move('kanban', 'Todo\nA', 0, '', 0)).toEqual(['Todo', '\nA']);
  // A list of boxes with no name is given none by what comes to stand first.
  expect(move('list', '[ ] eggs\nmilk', 0, null, 2)).toBe('[ ] milk\n[ ] eggs');
  expect(move('list', '[x] a\nb\n[ ] c', 0, null, 3)).toBe('[ ] b\n[ ] c\n[x] a');
  expect(move('list', '[ ] a', 0, '', 0)).toEqual(['', '[ ] a']);
  // The last box that is taken away leaves one behind, and among rows without boxes it has none.
  expect(move('list', 'Shop\n[ ] milk\nbread', 0, 'Later\neggs', 1)).toEqual(['Shop\n[ ] bread', 'Later\neggs\nmilk']);
});

test('a box is ticked and ticked no more, however its line was written', () => {
  expect(ticked('Shop\n- [ ] milk\nbread', 0)).toBe('Shop\n- [x] milk\nbread');
  expect(ticked('Shop\n- [x] milk\nbread', 0)).toBe('Shop\n- [ ] milk\nbread');
  expect(ticked('Shop\n- [ ] milk\nbread', 1)).toBe('Shop\n- [ ] milk\n[x] bread');
});

test('a list is given its boxes and loses them, and its rows and its name stay what they were', () => {
  expect(withBoxes('Shop\nmilk\n\nbread', true)).toBe('Shop\n[ ] milk\n\n[ ] bread');
  expect(withBoxes('Shop\n[x] milk\nbread', true)).toBe('Shop\n[x] milk\n[ ] bread');
  expect(withBoxes('Shop\n- [x] milk\nbread', false)).toBe('Shop\nmilk\nbread');
  expect(withBoxes('[ ] milk\n[x] eggs', false)).toBe('\nmilk\neggs');
});

test('what was copied as a table is one, and what is only indented or has bars in it is not', () => {
  expect(tableFrom('Name\tCount\nApples\t3\n')).toEqual({ text: 'Name | Count\nApples | 3', rows: 2, columns: 2 });
  expect(tableFrom('a\t"two\nlines"\t|\nc\t\te')).toEqual({ text: 'a | two lines | \\|\nc |  | e', rows: 2, columns: 3 });
  expect(tableFrom('\tb\nc\td')!.text).toBe('|  | b |\nc | d');
  expect(tableFrom('a\t"two\nlines"\nc\td')).toEqual({ text: 'a | two lines\nc | d', rows: 2, columns: 2 });
  expect(tableFrom('| A | B |\n|:--|--:|\n| 1 | 2 |')).toEqual({ text: '| A | B |\n|:--|--:|\n| 1 | 2 |', rows: 2, columns: 2 });
  for (const words of ['one line\twith a tab', 'if (a) {\n\treturn;\n}', '\tfirst\n\tsecond', 'ls | wc\ndone | now', 'Dear all,\n\nSee you.']) expect(tableFrom(words)).toBeNull();
});

const code = boardCode(boardFrom(JSON.stringify({ board: 1, id: 'plan', items: [
  { id: 'todo', kind: 'kanban', x: 0, y: 0, text: 'Todo\nDraft\nShip' },
  { id: 'done', kind: 'kanban', x: 300, y: 0, text: 'Done' },
] })));

test('a card that is moved takes only its line, so that what another writes meanwhile stays', () => {
  const [mine, theirs] = [new Y.Doc(), new Y.Doc()];
  const map = (doc: Y.Doc) => doc.getMap(liveName('plan'));
  const pass = () => { const [a, b] = [Y.encodeStateAsUpdate(mine), Y.encodeStateAsUpdate(theirs)]; Y.applyUpdate(theirs, a); Y.applyUpdate(mine, b); };
  mine.transact(() => joinLive(map(mine), code));
  pass();
  mine.transact(() => moveRow(map(mine), { id: 'todo', row: 0 }, { id: 'done', row: 0 }));
  const words = map(theirs).get('todo\u001ftext') as Y.Text;
  words.insert(words.length, ' it today');
  pass();
  const said = (doc: Y.Doc) => Object.fromEntries(readLive(map(doc))!.items.map((item) => [item.id, (item as { text?: string }).text]));
  expect(said(mine)).toEqual({ todo: 'Todo\nShip it today', done: 'Done\nDraft' });
  expect(said(theirs)).toEqual(said(mine));
});

test('who changed the board is said beside it, and is no part of it', () => {
  const doc = new Y.Doc();
  const map = doc.getMap(liveName('plan'));
  doc.transact(() => joinLive(map, code));
  expect(signedBy(map)).toBeNull();
  doc.transact(() => signLive(map, 'Robot', ['todo']));
  expect(signedBy(map)).toMatchObject({ by: 'Robot', ids: ['todo'] });
  expect(boardCode(readLive(map)!)).toBe(code);
});

test('a box is read at the start of a line that ends as Windows ends them', () => {
  const list = partHtml({ kind: 'list', text: '[x] milk\r\n[x] eggs\r\n[ ] bread' });
  expect(list).toBe(partHtml({ kind: 'list', text: '[x] milk\n[x] eggs\n[ ] bread' }));
});
