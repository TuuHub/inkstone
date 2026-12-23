import { afterEach, expect, test } from 'bun:test';

import type { Past } from '#core/shared/past.ts';
import { Browser, Place, settled } from './fakes.ts';

const places: Place[] = [];
const browsers: Browser[] = [];
afterEach(() => {
  for (const made of browsers.splice(0)) for (const tab of [...made.tabs]) tab.kill();
  for (const made of places.splice(0)) made.stop();
});
const begin = async () => {
  const at = await new Place().start();
  places.push(at);
  const mine = new Browser(at);
  browsers.push(mine);
  const tab = await mine.open();
  const id = tab.sync.createPost({ title: 'One' });
  await settled(tab);
  const set = async (fields: object) => { tab.sync.update('post', id, fields); await settled(tab); };
  return { at, tab, id, set, past: () => at.store.past(id) };
};
const A = { shareImage: '/files/a.jpg', shareImageAlt: 'A harbour', shareImageCaption: 'At dawn', shareImageBy: null };
const NONE = { shareImage: '', shareImageAlt: '', shareImageCaption: '', shareImageBy: null };

test('a cover that was taken off is there to be brought back, words and all', async () => {
  const { at, id, set, past } = await begin();
  await set(A);
  expect(past()).toEqual([]);
  await set(NONE);
  expect(past()).toHaveLength(1);
  expect(past()[0]).toMatchObject({ field: 'shareImage', by: 'owner', was: A, now: NONE });
  await set(past()[0]!.was);
  expect(at.store.get('post', id)).toMatchObject(A);
  // It is back, so there is nothing to bring back; and taken off again it is there once.
  expect(past()).toEqual([]);
  await set(NONE);
  expect(past()).toHaveLength(1);
});

test('each cover that gave way to another is kept with what was its own', async () => {
  const { set, past } = await begin();
  await set(A);
  await set({ ...NONE, shareImage: '/files/b.jpg' });
  await set({ ...NONE, shareImage: '/files/c.jpg' });
  expect(past().map(({ was }: Past) => was)).toEqual([{ ...NONE, shareImage: '/files/b.jpg' }, A]);
});

test('one spell of writing is one change, and what was only added to has lost nothing', async () => {
  const { set, past } = await begin();
  await set({ title: 'One t' });
  await set({ title: 'One two' });
  await set({ tags: ['rain-one-1'] });
  expect(past()).toEqual([]);
  await set({ excerpt: 'All of it' });
  await set({ title: 'Tw' });
  await set({ title: 'Two' });
  await set({ tags: [] });
  expect(past().map(({ field, was, now }: Past) => [field, was[field], now[field]])).toEqual([['tags', ['rain-one-1'], []], ['title', 'One two', 'Two']]);
});

test('a text has the words in its own language', async () => {
  const { at, id, set } = await begin();
  await set({ langs: ['zh'], 'title:zh': '一', 'excerpt:zh': '全部' });
  await set({ 'excerpt:zh': '' });
  expect(at.store.past(id)).toEqual([]);
  expect(at.store.past(`${id}:zh`)).toMatchObject([{ field: 'excerpt:zh', was: { 'excerpt:zh': '全部' } }]);
});
