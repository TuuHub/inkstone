import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { openDatabase } from '#core/server/machine.ts';
import { Store } from '#core/server/store.ts';
import { MAIN } from '#core/shared/model.ts';
import { spellsOf, timesOf } from '#core/shared/spells.ts';

const MINUTE = 60_000;

/** A text somebody writes a letter in every ten seconds, by a clock of its own. */
function begin() {
  let clock = Date.parse('2026-03-01T08:00:00Z');
  const from = clock;
  const store = new Store(openDatabase(':memory:'), () => new Date(clock));
  store.add('post', 'post-often', { title: 'Often', space: MAIN } as never);
  const doc = new Y.Doc();
  const text = new Y.XmlText();
  const line = new Y.XmlElement('paragraph');
  line.insert(0, [text]);
  let news: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => news.push(update));
  doc.getXmlFragment('default').insert(0, [line]);
  const put = (letter: string, by = 'owner') => { text.insert(text.length, letter); for (const update of news) store.write('post-often', update, by); news = []; };
  const write = (minutes: number, by = 'owner') => { for (const end = clock + minutes * MINUTE; clock < end; clock += 10_000) put('a', by); };
  const wait = (minutes: number) => { clock += minutes * MINUTE; };
  /** When each was put by, in minutes from the start. */
  const kept = () => store.versions('post-often').map(({ at }) => Math.floor((Date.parse(at) - from) / MINUTE)).reverse();
  return { store, write, wait, put, kept, text };
}

test('somebody who goes on writing has a version every two minutes', () => {
  const { write, kept, wait } = begin();
  write(10);
  const all = kept();
  expect(all).toHaveLength(5);
  expect(all.slice(1).every((at, index) => at - all[index]! <= 2)).toBe(true);
  // What was there when the pen was laid down is there after a short break.
  wait(3);
  write(1);
  expect(kept().at(-1)).toBe(13);
});

test('after a day one in ten minutes is left, but every one where another took over', () => {
  const { store, write, wait, put, kept } = begin();
  write(30);
  write(1, 'Agent');
  write(1);
  const before = kept();
  const turns = store.versions('post-often').filter(({ before }) => before === 'Agent').map(({ id }) => id);
  const own = store.putBy('post-often', 'owner')!;
  wait(23 * 60);
  put('b');
  // The one put by by hand is from just before this letter, so it needs no other.
  expect(kept().length).toBe(before.length + 1);
  wait(2 * 60);
  put('c');
  const left = store.versions('post-often');
  expect(kept().filter((at) => at < 30)).toHaveLength(3);
  // Not those with a reason of their own.
  for (const id of [...turns, own]) expect(left.map((version) => version.id)).toContain(id);
});

test('a version is packed, and one from before that opens as well and is packed later', () => {
  const { store, write, wait, put } = begin();
  write(3);
  const [latest] = store.versions('post-often');
  const words = (id: number) => { const doc = store.docFrom(store.version(id)!.state); return doc.getXmlFragment('default').toString(); };
  const size = (id: number) => store.db.query<{ n: number; packed: number | null }, [number]>('SELECT length(state) AS n, packed FROM versions WHERE id = ?').get(id)!;
  const before = words(latest!.id);
  expect(before).toContain('aaaaaaaaaaaa');
  store.db.query('UPDATE versions SET state = ?, packed = NULL WHERE id = ?').run(store.version(latest!.id)!.state, latest!.id);
  expect(words(latest!.id)).toBe(before);
  const large = size(latest!.id).n;
  wait(3);
  put('b');
  expect(size(latest!.id).packed).toBe(1);
  expect(size(latest!.id).n).toBeLessThan(large);
  expect(words(latest!.id)).toBe(before);
});

test('what was written in one go is one entry, by the time its words were written', () => {
  const { store, write, wait, put } = begin();
  write(10);
  wait(5);
  write(5);
  wait(20 * 60);
  put('b');
  write(4, 'Agent');
  const versions = [{ before: '', at: '2026-03-02T04:25:00Z' }, ...store.versions('post-often')];
  const times = timesOf(versions);
  const day = (at: string) => at.slice(0, 10);
  const spells = spellsOf(versions, day);
  // The agent, the letter of the next day, the morning, and the empty text it began with.
  expect(spells.map(([head]) => versions[head + 1]?.before)).toEqual(['Agent', 'owner', 'owner', undefined]);
  const morning = spells[2]!;
  expect([times[morning[0]], versions[morning[0]]!.at].map((at) => at!.slice(0, 13))).toEqual(['2026-03-01T08', '2026-03-02T04']);
  expect(morning[1] - morning[0]).toBeGreaterThan(4);
  expect(spells.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, step) => from + step))).toEqual(versions.map((_, index) => index));
});

test('a version with a name stays, and heads what was written up to it', () => {
  const { store, write, wait, put } = begin();
  write(10);
  const chosen = store.versions('post-often')[2]!;
  store.nameVersion(chosen.id, '  Before the\n rewrite ');
  expect(store.version(chosen.id)!.name).toBe('Before the rewrite');
  const all = store.versions('post-often');
  expect(spellsOf(all, (at) => at.slice(0, 10)).map(([head]) => head)).toContain(2);
  wait(26 * 60);
  put('b');
  const left = store.versions('post-often');
  expect(left.length).toBeLessThan(all.length);
  expect(left.find(({ id }) => id === chosen.id)?.name).toBe('Before the rewrite');
  store.nameVersion(chosen.id, '');
  wait(3);
  put('c');
  expect(store.versions('post-often').some(({ id }) => id === chosen.id)).toBe(false);
});

test('the text as it is now can have a name, and whoever writes next gets no second one just like it', () => {
  const { store, write, put } = begin();
  write(1);
  const id = store.putBy('post-often', 'owner')!;
  store.nameVersion(id, 'Sent to Mei');
  expect(store.versions('post-often')[0]).toMatchObject({ id, name: 'Sent to Mei', still: true });
  const many = store.versions('post-often').length;
  expect(store.putBy('post-often', 'owner')).toBe(id);
  put('b', 'Agent');
  expect(store.versions('post-often')).toHaveLength(many);
  expect(store.versions('post-often')[0]).toMatchObject({ id, name: 'Sent to Mei', still: false, before: 'Agent' });
});
