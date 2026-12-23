import { afterEach, expect, test } from 'bun:test';

import { readHex, toHex, toHsv } from '#core/shared/colour.ts';
import { Browser, Place, settled, until } from './fakes.ts';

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
  return { at, tab, id, take: () => tab.sync.remove('post', id) };
};

test('what is held is off the list, and the server has it until it is let go', async () => {
  const { at, tab, id, take } = await begin();
  const held = tab.sync.hold('post', [id], take);
  expect(tab.sync.posts).toEqual([]);
  await Bun.sleep(150);
  expect(at.store.get('post', id)?.title).toBe('One');
  held.done();
  expect(tab.sync.posts).toEqual([]);
  await until(() => !at.store.get('post', id), 'gone from the server');
  expect(held.back()).toBe(false);
});

test('it comes back whole while there is time', async () => {
  const { at, tab, id, take } = await begin();
  const held = tab.sync.hold('post', [id], take);
  expect(held.back()).toBe(true);
  held.done();
  await Bun.sleep(150);
  expect(tab.sync.posts.map(({ title }) => title)).toEqual(['One']);
  expect(at.store.get('post', id)?.title).toBe('One');
});

test('something new of the same kind does not wait for the name', async () => {
  const { at, tab } = await begin();
  const id = tab.sync.createTag({ name: 'Rain', slug: 'rain' });
  await settled(tab);
  tab.sync.hold('tag', [id], () => tab.sync.remove('tag', id));
  const next = tab.sync.createTag({ name: 'Rain', slug: 'rain' });
  await settled(tab);
  await until(() => !at.store.get('tag', id), 'the first one gone');
  expect(at.store.get('tag', next)?.name).toBe('Rain');
});

test('a colour goes to a hue and back', () => {
  for (const hex of ['#000000', '#ffffff', '#4c62b8', '#3f7d5e', '#a65a2e', '#a3456b', '#ff0000', '#00ff00', '#0000ff', '#010203']) expect(toHex(toHsv(hex))).toBe(hex);
  expect(toHsv('#00ff00')).toEqual({ h: 120, s: 1, v: 1 });
  expect(toHsv('#808080')).toMatchObject({ h: 0, s: 0 });
});

test('a colour as it is pasted', () => {
  expect(readHex(' #ABC ')).toBe('#aabbcc');
  expect(readHex('4C62B8')).toBe('#4c62b8');
  expect(readHex('#4c62')).toBeNull();
  expect(readHex('red')).toBeNull();
});
