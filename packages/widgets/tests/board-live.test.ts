import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { boardCode, boardFrom, patchBoard, type Board } from '../src/board.ts';
import { joinLive, liveName, readLive, writeLive } from '../src/board-live.ts';

const code = boardCode(boardFrom(JSON.stringify({ board: 1, id: 'plan', items: [
  { id: 'a', kind: 'card', x: 0, y: 0, text: 'Draft' },
  { id: 'b', kind: 'card', x: 300, y: 0, text: 'Ship' },
  { id: 'ab', kind: 'line', from: 'a', to: 'b' },
] })));
/** Two who have the same post open, and what passes between them when it does. */
function two() {
  const [mine, theirs] = [new Y.Doc(), new Y.Doc()];
  const map = (doc: Y.Doc) => doc.getMap(liveName('plan'));
  const pass = () => {
    const [a, b] = [Y.encodeStateAsUpdate(mine), Y.encodeStateAsUpdate(theirs)];
    Y.applyUpdate(theirs, a);
    Y.applyUpdate(mine, b);
  };
  const change = (doc: Y.Doc, said: (board: Board) => Board) => doc.transact(() => writeLive(map(doc), said(readLive(map(doc))!)));
  const say = (doc: Y.Doc, ...items: object[]) => change(doc, (board) => patchBoard(board, JSON.stringify({ board: 1, items })));
  return { mine, theirs, map, pass, say };
}
const by = (board: Board) => Object.fromEntries(board.items.map((item) => [item.id, item]));

test('the map holds the board as its code says it', () => {
  const { mine, map } = two();
  expect(readLive(map(mine))).toBeNull();
  mine.transact(() => joinLive(map(mine), code));
  expect(boardCode(readLive(map(mine))!)).toBe(code);
});

test('two who change one item at once both keep what they did', () => {
  const { mine, theirs, map, pass, say } = two();
  mine.transact(() => joinLive(map(mine), code));
  pass();
  say(mine, { id: 'a', x: 40 });
  say(theirs, { id: 'a', text: 'Write' }, { id: 'c', kind: 'tag', x: 0, y: 200 });
  say(mine, { id: 'd', kind: 'tag', x: 0, y: 300 });
  pass();
  expect(readLive(map(mine))).toEqual(readLive(map(theirs)));
  expect(by(readLive(map(mine))!).a).toMatchObject({ x: 40, text: 'Write' });
  expect(Object.keys(by(readLive(map(mine))!)).toSorted()).toEqual(['a', 'ab', 'b', 'c', 'd']);
});

test('one that was taken away while it was changed stays away, and its line with it', () => {
  const { mine, theirs, map, pass, say } = two();
  mine.transact(() => joinLive(map(mine), code));
  pass();
  say(mine, { id: 'b', gone: true });
  say(theirs, { id: 'b', x: 500 });
  pass();
  expect(readLive(map(mine))).toEqual(readLive(map(theirs)));
  expect(readLive(map(mine))!.items.map((item) => item.id)).toEqual(['a']);
});

test('two who begin on it at once make one of it', () => {
  const { mine, theirs, map, pass } = two();
  mine.transact(() => joinLive(map(mine), code));
  theirs.transact(() => joinLive(map(theirs), code));
  pass();
  expect(boardCode(readLive(map(mine))!)).toBe(code);
});

test('code written from elsewhere goes into the map, beside what was done in it meanwhile', () => {
  const { mine, map, say } = two();
  mine.transact(() => joinLive(map(mine), code));
  say(mine, { id: 'a', x: 40 });
  const theirs = boardCode(patchBoard(boardFrom(code), JSON.stringify({ board: 1, items: [{ id: 'b', text: 'Publish' }] })));
  let joined!: Board;
  mine.transact(() => { joined = joinLive(map(mine), theirs); });
  expect(by(joined).a).toMatchObject({ x: 40 });
  expect(by(joined).b).toMatchObject({ text: 'Publish' });
  // Said again it changes nothing.
  const state = Y.encodeStateVector(mine);
  mine.transact(() => joinLive(map(mine), theirs));
  expect(Y.encodeStateVector(mine)).toEqual(state);
});

test('what one does after beginning is not undone by another who began at the same time', () => {
  for (const [a, b] of [[1, 2], [2, 1]] as const) {
    const { mine, theirs, map, pass, say } = two();
    [mine.clientID, theirs.clientID] = [a, b];
    mine.transact(() => joinLive(map(mine), code));
    theirs.transact(() => joinLive(map(theirs), code));
    say(theirs, { id: 'b', gone: true }, { id: 'a', x: 40 });
    pass();
    expect(readLive(map(mine))!.items.map((item) => item.id)).toEqual(['a']);
    expect(by(readLive(map(mine))!).a).toMatchObject({ x: 40 });
  }
});

test('a part that the text no longer brings is gone from the map', () => {
  const { mine, map } = two();
  const more = boardCode(patchBoard(boardFrom(code), JSON.stringify({ board: 1, parts: { seal: { html: '<b>ok</b>' } }, items: [{ id: 's', kind: 'seal', x: 0, y: 300 }] })));
  mine.transact(() => joinLive(map(mine), code));
  mine.transact(() => joinLive(map(mine), more));
  mine.transact(() => joinLive(map(mine), code));
  expect(boardCode(readLive(map(mine))!)).toBe(code);
});

test('two put in at once lie by their ids, and writing the board again moves neither', () => {
  const { mine, theirs, map, pass, say } = two();
  mine.transact(() => joinLive(map(mine), code));
  pass();
  say(mine, { id: 'p', kind: 'tag', x: 0, y: 300 });
  say(theirs, { id: 'q', kind: 'tag', x: 0, y: 400 });
  pass();
  const before = Y.encodeStateVector(mine);
  mine.transact(() => writeLive(map(mine), readLive(map(mine))!));
  expect(Y.encodeStateVector(mine)).toEqual(before);
});
