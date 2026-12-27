// An agent that reads a board while a change of its own is under way.

import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { changeBoard, readBoard, type Reader, type Words } from '#core/server/boards.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Store } from '#core/server/store.ts';
import { Texts } from '#core/server/text.ts';
import type { Widgets } from '#core/server/widgets.ts';
import { widgetName } from '#core/shared/text/widgets.ts';
import { joinLive, liveName, readLive, writeLive } from '#widgets/board-live.ts';
import { boardCode, boardFrom } from '#widgets/board.ts';
import { changeIn } from '#merge/yjs.ts';

const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };

test('what it reads meanwhile is not taken for what it wrote on', async () => {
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
  let known: Words | null = null;
  const reader: Reader = { knew: () => known, saw: (_, __, words) => { known = words; } };

  await readBoard(boards, 'post-turns', 'b', reader);
  const changed = changeBoard(boards, 'post-turns', 'b', { items: [{ id: 'c', text: 'Rice\nBeans' }] }, 'wren', undefined, reader);
  await settle();
  const doc = store.doc('post-turns');
  const map = doc.getMap(liveName('b'));
  store.write('post-turns', changeIn(doc, () => doc.transact(() => {
    const board = joinLive(map, code);
    writeLive(map, { ...board, items: board.items.map((item) => ({ ...item, text: 'Rice\nSalt' })) });
  }))!, 'owner');
  const read = readBoard(boards, 'post-turns', 'b', reader);
  await settle();
  for (let round = 0; round < 6; round += 1) { for (const made of waiting.splice(0)) made(); await settle(); }
  // It is told that somebody wrote where it would, or both stand there.
  await changed.catch(() => {});
  await read;
  expect(readLive(store.doc('post-turns').getMap(liveName('b')))!.items[0]!.text).toContain('Salt');
});
