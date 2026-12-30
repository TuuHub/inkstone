// An agent that reads a board, or sends another change, while a change of its own is under way.

import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { changeBoard, readBoard, type Known, type Reader } from '#core/server/boards.ts';
import { BESIDE } from '#core/server/db.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Seen } from '#core/server/seen.ts';
import { Store } from '#core/server/store.ts';
import { Texts } from '#core/server/text.ts';
import type { Widgets } from '#core/server/widgets.ts';
import { widgetName } from '#core/shared/text/widgets.ts';
import { joinLive, liveName, readLive, writeLive } from '#widgets/board-live.ts';
import { boardCode, boardFrom } from '#widgets/board.ts';
import { changeIn } from '#merge/yjs.ts';

const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };

/** A post with a board of one card, whose pictures are made when `finish` says. */
function open() {
  const store = new Store(openDatabase(':memory:'));
  const texts = new Texts([]);
  const codes = new Map<string, string>();
  const keep = (code: string) => {
    const name = `${new Bun.CryptoHasher('md5').update(code).digest('hex')}.html`;
    codes.set(name, code);
    return { src: `http://here/media/${name}` };
  };
  const waiting: (() => void)[] = [];
  const widgets = { able: true, code: async (src: string) => codes.get(widgetName(src) ?? src) ?? null, make: (code: string) => new Promise((resolve) => { waiting.push(() => resolve(keep(code))); }) } as unknown as Widgets;
  const boards = { store, texts, widgets };
  const code = boardCode(boardFrom(JSON.stringify({ board: 1, id: 'b', items: [{ id: 'c', kind: 'card', x: 0, y: 0, text: 'Rice' }] })));
  store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-turns', op: 'create', set: { title: 'Plan', slug: 'plan', lang: 'en' }, at: new Date().toISOString() }, 'owner');
  const first = store.doc('post-turns');
  store.write('post-turns', changeIn(first, () => {
    const node = new Y.XmlElement('widget');
    node.setAttribute('src', keep(code).src);
    texts.fragment(first).push([node]);
  })!, 'owner');
  let known: Known | null = null;
  const reader: Reader = { knows: () => { const at = known; return () => at; }, saw: (_, __, words) => { known = words; } };
  /** The owner writes in the card. */
  const owner = (text: string) => {
    const doc = store.doc('post-turns');
    const map = doc.getMap(liveName('b'));
    store.write('post-turns', changeIn(doc, () => doc.transact(() => {
      const board = joinLive(map, code);
      writeLive(map, { ...board, items: board.items.map((item) => ({ ...item, text })) });
    }))!, 'owner');
  };
  const finish = async () => { for (let round = 0; round < 6; round += 1) { for (const made of waiting.splice(0)) made(); await settle(); } };
  const card = () => readLive(store.doc('post-turns').getMap(liveName('b')))!.items[0]!.text ?? '';
  const change = (text: string) => changeBoard(boards, 'post-turns', 'b', { items: [{ id: 'c', text }] }, 'wren', undefined, reader);
  return { boards, reader, owner, finish, card, change };
}

test('what it reads meanwhile is not taken for what it wrote on', async () => {
  const { boards, reader, owner, finish, card, change } = open();
  await readBoard(boards, 'post-turns', 'b', reader);
  const changed = change('Rice\nBeans');
  await settle();
  owner('Rice\nSalt');
  const read = readBoard(boards, 'post-turns', 'b', reader);
  await settle();
  await finish();
  const said = await changed.then(() => '', (error: unknown) => String(error));
  await read;
  // It is told that somebody wrote where it would, and nothing of its own is written; or both stand there.
  if (said) expect([said.includes('Salt'), card()]).toEqual([true, 'Rice\nSalt']);
  else expect([card().includes('Salt'), card().includes('Beans')]).toEqual([true, true]);
});

test('what an earlier change learns is not taken for what the next one was written on', async () => {
  const { boards, reader, owner, finish, card, change } = open();
  await readBoard(boards, 'post-turns', 'b', reader);
  const first = change('Rice\nBeans');
  await settle();
  owner('Rice\nSalt');
  // Sent before the first was answered, so without having heard of the salt.
  const second = change('Rice\nPeas');
  await settle();
  await finish();
  await first;
  const said = await second.then(() => '', (error: unknown) => String(error));
  if (said) expect([said.includes('Salt'), card().includes('Salt'), card().includes('Beans'), card().includes('Peas')]).toEqual([true, true, true, false]);
  else expect([card().includes('Salt'), card().includes('Peas')]).toEqual([true, true]);
});

test('a board with more words than are kept of one is still changed once it was read', async () => {
  const { boards, owner, finish, card } = open();
  // Room for a sum of each, and not for the words.
  const db = Object.assign(openDatabase(':memory:'), { most: BESIDE + 100 });
  const seen = new Seen(db);
  const reader: Reader = { knows: (body) => { const had = seen.boards('wren', body); return (board) => had.get(board) ?? null; }, saw: (body, board, words) => { seen.sawBoard('wren', body, board, words); } };
  const change = async (text: string) => {
    const under = changeBoard(boards, 'post-turns', 'b', { items: [{ id: 'c', text }] }, 'wren', undefined, reader);
    const said = under.then(() => '', (error: unknown) => String(error));
    await finish();
    return said;
  };
  owner('Rice\n'.repeat(40));
  await readBoard(boards, 'post-turns', 'b', reader);
  expect(seen.boards('wren', 'post-turns').get('b')!.c!.text).toEqual({ sum: expect.any(String) });
  expect(await change('Beans\n'.repeat(40))).toBe('');
  owner('Salt\n'.repeat(40));
  expect(await change('Peas')).toContain('Salt');
  expect(await change('Peas')).toBe('');
  expect(card()).toBe('Peas');
});
