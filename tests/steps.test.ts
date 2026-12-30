import { afterEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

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
  const { sync } = tab;
  const id = sync.createPost({ title: 'One' });
  await settled(tab);
  const post = () => sync.posts.find((one) => one.id === id)!;
  /** Lets go of what one press did together. */
  const next = () => Bun.sleep(0);
  return { at, tab, sync, id, post, next };
};

test('what was done beside the text goes back one by one, and again', async () => {
  const { at, tab, sync, id, post, next } = await begin();
  sync.update('post', id, { shareImage: '/files/a.jpg', shareImageAlt: 'A harbour' });
  await next();
  sync.update('post', id, { shareImage: '', shareImageAlt: '' });
  await next();
  sync.update('post', id, { featured: true });
  await next();
  sync.steps.undo();
  expect(post()).toMatchObject({ featured: false, shareImage: '' });
  sync.steps.undo();
  expect(post()).toMatchObject({ shareImage: '/files/a.jpg', shareImageAlt: 'A harbour' });
  sync.steps.redo();
  expect(post().shareImage).toBe('');
  sync.steps.undo();
  sync.steps.undo();
  expect(post().shareImage).toBe('');
  expect(sync.steps.undo()).toBeNull();
  await settled(tab);
  expect(at.store.get('post', id)).toMatchObject({ featured: false, shareImage: '' });
});

test('one press is one step, whatever it changed, and so are letters typed together', async () => {
  const { sync, id, post, next } = await begin();
  const two = sync.createPost({ title: 'Two' });
  sync.update('post', id, { order: 2 });
  sync.update('post', two, { order: 1 });
  await next();
  for (const title of ['One t', 'One tw', 'One two']) { sync.update('post', id, { title }); await next(); }
  sync.steps.undo();
  expect(post().title).toBe('One');
  sync.steps.undo();
  expect(sync.posts.map(({ order }) => order)).toEqual([0, 0]);
});

test('what somebody else has changed since stays theirs', async () => {
  const { sync, id, post, next } = await begin();
  sync.update('post', id, { featured: true });
  await next();
  sync.update('post', id, { excerpt: 'Mine' });
  await next();
  sync.update('post', id, { excerpt: 'Theirs' }, true);
  sync.steps.undo();
  expect(post()).toMatchObject({ excerpt: 'Theirs', featured: false });
});

test('whoever goes back in one post changes nothing in another, also where there is nothing left to go back over', async () => {
  const { tab, sync, id, post, next } = await begin();
  const other = sync.createPost({ title: 'Other' });
  const said = sync.createRemark({ post: other, body: other, text: 'Say more', asks: null });
  await settled(tab);
  await next();
  sync.update('post', id, { featured: true });
  await next();
  sync.update('remark', said, { closed: 'left' });
  await next();
  sync.update('remark', said, { closed: 'done' }, true);
  expect(sync.steps.undo(other)).toBeNull();
  expect(post().featured).toBe(true);
  expect(sync.steps.undo()).not.toBeNull();
  expect(post().featured).toBe(false);
  expect(sync.steps.redo(other)).toBeNull();
  expect(post().featured).toBe(false);
});

test('where a step was written over, the text goes back before what is older than its last change', async () => {
  const { sync, id, post, next } = await begin();
  sync.update('post', id, { title: 'Two' });
  await Bun.sleep(5);
  const typed = Date.now();
  await Bun.sleep(5);
  sync.update('post', id, { featured: true });
  await next();
  sync.update('post', id, { featured: false }, true);
  expect(sync.steps.undo(id, typed)).toBeNull();
  expect(post().title).toBe('Two');
  expect(sync.steps.undo(id)).not.toBeNull();
  expect(post().title).toBe('One');
});

test('the button in a notice takes its own step back, and leaves none', async () => {
  const { sync, id, post, next } = await begin();
  sync.update('post', id, { featured: true });
  await next();
  sync.update('post', id, { visibility: 'unlisted' });
  sync.steps.takingBack(() => sync.update('post', id, { visibility: 'public' }));
  expect(post().visibility).toBe('public');
  sync.steps.undo();
  expect(post()).toMatchObject({ visibility: 'public', featured: false });
  expect(sync.steps.last('undo')).toBeUndefined();
});

test('what one press changed twice goes back to how it was before the first', async () => {
  const { sync, id, post, next } = await begin();
  sync.update('post', id, { title: 'Two', featured: true });
  sync.update('post', id, { title: 'Three' });
  expect(sync.steps.last('undo')!.changes).toHaveLength(2);
  await next();
  sync.steps.undo();
  expect(post().title).toBe('One');
  sync.steps.redo();
  expect(post().title).toBe('Three');
});

test('what waits for a line stays to be undone, and nothing before it is undone in its place', async () => {
  const { sync, id, post, next } = await begin();
  sync.update('post', id, { featured: true });
  await next();
  let isOffline = true;
  sync.steps.add(() => (isOffline ? 'waits' : true), id);
  expect(sync.steps.undo()).toBe('waits');
  expect(sync.steps.undo()).toBe('waits');
  expect(post().featured).toBe(true);
  isOffline = false;
  expect(sync.steps.undo()).toMatchObject({ post: id });
  sync.steps.undo();
  expect(post().featured).toBe(false);
});

test('what was empty is empty again, and the server takes it', async () => {
  const { at, tab, sync, id, next } = await begin();
  const said = sync.createRemark({ post: id, body: id, text: 'Say more', asks: null });
  await settled(tab);
  await next();
  const refused: string[] = [];
  sync.onRefused((reason) => refused.push(reason));
  sync.update('post', id, { archivedAt: '2026-01-01T00:00:00.000Z' });
  await next();
  sync.update('remark', said, { closed: 'done' });
  await settled(tab);
  // It stands beside this post, so whoever writes in that goes back over it as well.
  expect(sync.steps.last('undo', id)).toBeDefined();
  expect(sync.steps.last('undo', 'another')).toBeUndefined();
  sync.steps.undo();
  sync.steps.undo();
  await settled(tab);
  expect(refused).toEqual([]);
  expect(at.store.get('remark', said).closed).toBeNull();
  expect(at.store.get('post', id).archivedAt).toBeNull();
  sync.steps.redo();
  sync.steps.redo();
  await settled(tab);
  expect(at.store.get('remark', said).closed).toBe('done');
});

test.each([true, false])('pages come back under their parent after a move (selected separately: %s)', async (selected) => {
  const { at, tab, sync, next } = await begin();
  const from = sync.createSpace({ name: 'From', kind: 'notes', sort: 'hand' });
  const to = sync.createSpace({ name: 'To', kind: 'notes', sort: 'date' });
  const top = sync.createPost({ title: 'Top', space: from });
  const page = sync.createPost({ title: 'Page', space: from, under: top });
  await settled(tab);
  sync.update('post', top, { space: to, under: '', order: 0 });
  if (selected) sync.update('post', page, { space: to, under: '', order: 1 });
  else sync.steps.along([{ model: 'post', id: page, was: { space: from, under: top, order: 0 } }]);
  await next();
  await settled(tab);
  expect(at.store.get('post', page)!.under).toBe('');
  await Bun.sleep(50);
  sync.steps.undo();
  await settled(tab);
  expect(at.store.get('post', top)!.space).toBe(from);
  expect(at.store.get('post', page)).toMatchObject({ space: from, under: top });
});

test('a version is put by before much goes, and before an earlier one comes back', async () => {
  const { at, id } = await begin();
  const doc = new Y.Doc();
  let news: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => news.push(update));
  const text = new Y.XmlText();
  const line = new Y.XmlElement('paragraph');
  line.insert(0, [text]);
  doc.getXmlFragment('default').insert(0, [line]);
  const send = () => { for (const update of news) at.store.write(id, update); news = []; };
  text.insert(0, 'First. ');
  send();
  text.insert(7, 'A long one. '.repeat(20));
  send();
  const seen = () => at.store.versions(id).map(({ id: version }: { id: number }) => { const old = at.store.docFrom(at.store.version(version)!.state); return old.getXmlFragment('default').toString(); });
  text.delete(0, text.length);
  send();
  expect(seen()[0]).toContain('A long one.');
  text.insert(0, 'Only just now');
  send();
  const kept = at.up!.app.agents.restore(at.store.versions(id)[0]!.id, 'owner');
  expect(kept).toBe(at.store.versions(id)[0]!.id);
  expect(seen()[0]).toContain('Only just now');
});
