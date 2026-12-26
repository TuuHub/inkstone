import { afterEach, expect, test } from 'bun:test';

import { NEW_POST } from '#core/shared/model.ts';
import { pastOf, type Past } from '#core/shared/past.ts';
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

test('a detail that was taken off or written over is there to be brought back', async () => {
  const { at, id, set, past } = await begin();
  const [course, teacher] = [{ name: 'Course', value: 'History' }, { name: 'Teacher', value: 'Ada' }];
  await set({ facts: [{ name: 'Course', value: '' }] });
  await set({ facts: [{ name: 'Course', value: 'Hist' }] });
  await set({ facts: [course] });
  await set({ facts: [course, teacher] });
  // It was only written, and nothing is lost.
  expect(past()).toEqual([]);
  // In the same spell as it was written.
  await set({ facts: [teacher] });
  expect(past()).toMatchObject([{ field: 'facts', by: 'owner', was: { facts: [course, teacher] }, now: { facts: [teacher] } }]);
  await set(past()[0]!.was);
  expect(at.store.get('post', id)).toMatchObject({ facts: [course, teacher] });
  expect(past()).toEqual([]);
});

test('a text has the words in its own language', async () => {
  const { at, id, set } = await begin();
  await set({ langs: ['zh'], 'title:zh': '一', 'excerpt:zh': '全部' });
  await set({ 'excerpt:zh': '' });
  expect(at.store.past(id)).toEqual([]);
  expect(at.store.past(`${id}:zh`)).toMatchObject([{ field: 'excerpt:zh', was: { 'excerpt:zh': '全部' } }]);
});

test('what is taken off any field can be brought back, or is plain to see where it stands', () => {
  // Where it lies, how far it is and how it looks on paper: chosen from a few, and chosen again as fast.
  const PLAIN = ['space', 'under', 'order', 'status', 'stage', 'deferred', 'archivedAt', 'lang', 'sheet', 'numbering', 'follows', 'cardOver'];
  const kept = Object.keys(NEW_POST).filter((field) => {
    const was = field === 'shareImageBy' ? { name: 'Ada' } : field === 'facts' ? [{ name: 'Course', value: 'History' }] : Array.isArray(NEW_POST[field as never]) ? ['one'] : field === 'featured' || field === 'noindex' ? true : 'one';
    return pastOf({ ...NEW_POST, id: 'post-field' } as never, 'post-field', [{ sync: 1, by: 'owner', at: '2026-03-01T08:00:00Z', was: { [field]: was } }]).length > 0;
  });
  expect(Object.keys(NEW_POST).filter((field) => !kept.includes(field)).toSorted()).toEqual(PLAIN.toSorted());
});
