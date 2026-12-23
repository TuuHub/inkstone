// What a page does with its line and with what it was told over it, where the
// tests of being offline do not come by: put back and taken for good, what is
// refused and tried again, presence, signing out.

import { afterEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import * as Y from 'yjs';

import { Browser, Place, settled, until, words, write, type Tab } from './fakes.ts';

const places: Place[] = [];
const browsers: Browser[] = [];
const place = async () => { const made = await new Place().start(); places.push(made); return made; };
const browser = (at: Place) => { const made = new Browser(at); browsers.push(made); return made; };
afterEach(() => {
  for (const made of browsers.splice(0)) for (const tab of [...made.tabs]) tab.kill();
  for (const made of places.splice(0)) made.stop();
});
const begin = async (tab: Tab, title = 'One', first = 'first') => {
  const id = tab.sync.createPost({ title });
  write(await tab.text(id), first);
  await settled(tab);
  return id;
};
/** What a page keeps to itself. */
const inside = (tab: Tab) => tab.sync as unknown as { pinged: boolean; socket: { readyState: number }; sweep(): Promise<void>; flush(): void; sendTimer: number; texts: Map<string, { timer: number }> };

test('what is taken out of sight can be had back, until it is taken for good', async () => {
  const at = await place();
  const tab = await browser(at).open();
  const [one, two] = [await begin(tab, 'One'), await begin(tab, 'Two')];
  let taken = 0;
  const first = tab.sync.hold('post', [one], () => { taken += 1; tab.sync.remove('post', one); });
  expect(tab.sync.posts.map(({ title }) => title)).toEqual(['Two']);
  expect(first.back()).toBe(true);
  expect(tab.sync.posts).toHaveLength(2);
  expect(first.back()).toBe(false);
  first.done();
  expect(taken).toBe(0);
  const second = tab.sync.hold('post', [one], () => { taken += 1; tab.sync.remove('post', one); });
  second.done();
  second.done();
  expect([taken, second.back()]).toEqual([1, false]);
  // Something new of the same kind may want the name, so it goes first. A new tag is another kind.
  tab.sync.hold('post', [two], () => { taken += 1; tab.sync.remove('post', two); });
  tab.sync.createTag({ name: 'other' });
  expect(taken).toBe(1);
  tab.sync.createPost({ title: 'Three' });
  expect(taken).toBe(2);
  await settled(tab);
  expect(at.store.list('post').map(({ title }: { title: string }) => title)).toEqual(['Three']);
});

test('a page that is left takes what was held and sends the last letters at once', async () => {
  const at = await place();
  const tab = await browser(at).open();
  const [one, two] = [await begin(tab, 'One'), await begin(tab, 'Two')];
  tab.sync.hold('post', [two], () => tab.sync.remove('post', two));
  write(await tab.text(one), 'last words');
  tab.sync.update('post', one, { title: 'Last title' });
  inside(tab).flush();
  // The page is gone: nothing it had set itself for later happens any more.
  const { sendTimer, texts } = inside(tab);
  for (const timer of [sendTimer, ...[...texts.values()].map((text) => text.timer)]) clearTimeout(timer);
  await until(() => at.text(one).includes('last words') && at.store.get('post', one).title === 'Last title' && !at.store.has('post', two), 'all of it');
});

test('signing out leaves nothing in the browser', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  await begin(tab);
  await tab.sync.signOut();
  expect(tab.sync.status).toBe('signed-out');
  tab.kill();
  mine.goOffline();
  const next = await mine.open();
  expect([next.sync.posts, next.sync.hasCopy, [...next.sync.copies()]]).toEqual([[], false, []]);
});

test('a server that does not know the page any more is not asked for another line', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  await begin(tab);
  const real = globalThis.fetch;
  globalThis.fetch = ((input: string) => (input === '/api/me' ? Promise.resolve(Response.json({ in: false })) : real(input))) as typeof fetch;
  try {
    tab.cut();
    await until(() => tab.sync.status === 'signed-out', 'the end of it');
  } finally { globalThis.fetch = real; }
});

test('a change the server could not put by is tried again, and said to be waiting until then', async () => {
  const at = await place();
  const tab = await browser(at).open();
  const id = await begin(tab);
  const real = at.store.apply.bind(at.store);
  at.store.apply = () => { throw new Error('disk full'); };
  tab.sync.update('post', id, { title: 'Two' });
  await until(() => tab.sync.trouble === 'stuck', 'a warning');
  expect([tab.sync.safety, at.store.get('post', id).title]).toEqual(['stuck', 'One']);
  at.store.apply = real;
  await inside(tab).sweep();
  await settled(tab);
  expect([tab.sync.trouble, at.store.get('post', id).title]).toEqual([null, 'Two']);
});

test('a change that was sent and not put by is still there when the tab is gone', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  const real = at.store.apply.bind(at.store);
  at.store.apply = () => { throw new Error('disk full'); };
  tab.sync.update('post', id, { title: 'Two' });
  await until(() => tab.sync.trouble === 'stuck', 'a warning');
  tab.kill();
  at.store.apply = real;
  await mine.open();
  await until(() => at.store.get('post', id).title === 'Two', 'the title');
});

test('a page hears who else is in a text, and what there is to know of itself', async () => {
  const at = await place();
  const one = await browser(at).open();
  const id = await begin(one);
  const two = await browser(at).open();
  await until(() => two.sync.posts.length === 1, 'the post');
  const person = await at.invite({ may: 'write' });
  const theirs = new Browser(at, person);
  browsers.push(theirs);
  const other = await theirs.open();
  await until(() => other.sync.posts.length === 1 && other.sync.you, 'the post');
  const heard: unknown[] = [];
  const off = one.sync.onHere(({ by, body }) => heard.push([by, body]));
  other.sync.tellHere({ body: id });
  await until(() => heard.length, 'word of them');
  expect(heard).toEqual([[person.id, id]]);
  off();
  other.sync.tellHere({ body: null });
  const prefs: unknown[] = [];
  one.sync.onPrefs((said) => prefs.push(said));
  one.cut();
  await until(() => prefs.length, 'the preferences');
  expect(heard).toHaveLength(1);
});

test('a text nobody holds open can be looked at, also one with a damaged change in it', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  tab.kill();
  mine.goOffline();
  const next = await mine.open();
  const disk = (next.sync as unknown as { disk: { saveBody(body: string, news: { update: Uint8Array }): Promise<void> } }).disk;
  await disk.saveBody(id, { update: new Uint8Array([9, 9, 9]) });
  const said = console.error;
  const complaints: unknown[] = [];
  console.error = (...what) => { complaints.push(what[0]); };
  try {
    expect(await next.sync.glance(id, words)).toBe('first');
  } finally { console.error = said; }
  expect(complaints).toEqual(['A change could not be read:']);
  expect([...next.sync.copies()]).toEqual([[id, expect.any(Number)]]);
  // While it is written in, it has no revision to go by.
  write(await next.text(id), 'more');
  expect([...next.sync.copies()]).toEqual([[id, null]]);
  expect(next.sync.sight(id).revisions).toEqual({});
  mine.goOnline();
  await settled(next);
  expect(next.sync.sight(id).revisions).toEqual({ [id]: at.store.newest(id)[id] });
});

test('a new line is made when the network is back, and a sign of life asked for when the page is looked at again', async () => {
  const at = await place();
  const tab = await browser(at).open();
  await begin(tab);
  const page = globalThis.document;
  const net = globalThis.window;
  net.dispatchEvent(new Event('offline'));
  expect(tab.sync.status).toBe('offline');
  net.dispatchEvent(new Event('online'));
  // At once, and not when its turn would have come.
  await until(() => tab.sync.status === 'synced', 'the line', 400);
  page.dispatchEvent(new Event('visibilitychange'));
  expect(inside(tab).pinged).toBe(true);
  await until(() => !inside(tab).pinged, 'the answer');
});

test('what was deleted or renamed offline is so still when it is brought into another library', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const [kept, gone] = [await begin(tab, 'Kept', 'stays'), await begin(tab, 'Gone', 'goes')];
  mine.goOffline();
  tab.sync.update('post', kept, { title: 'Renamed' });
  tab.sync.remove('post', gone);
  const made = tab.sync.createPost({ title: 'Made offline' });
  write(await tab.text(made), 'and written in');
  await Bun.sleep(150);
  at.stop();
  at.file = join(at.folder, 'two.db');
  await at.start();
  mine.goOnline();
  const deadline = Date.now() + 8000;
  while (!(await tab.sync.aside()) && Date.now() < deadline) await Bun.sleep(20);
  await tab.sync.bringBack();
  await until(() => at.store.get('post', made) && at.text(made) === 'and written in' && at.text(kept) === 'stays', 'what was kept', 8000);
  expect(at.store.list('post').map(({ title }: { title: string }) => title).sort()).toEqual(['Made offline', 'Renamed']);
}, 20_000);

test('what another tab wrote and nobody sent is taken up and sent', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one);
  await until(() => two.sync.posts.length === 1, 'the post');
  const doc: Y.Doc = await one.text(id);
  write(doc, 'left behind');
  one.sync.update('post', id, { title: 'Left behind' });
  one.kill();
  // Looked for twice: only what is still there the second time was left.
  await inside(two).sweep();
  await inside(two).sweep();
  await until(() => at.text(id).includes('left behind') && at.store.get('post', id).title === 'Left behind', 'both');
});

test('a title another tab changed and never sent is taken up and sent', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one);
  await until(() => two.sync.posts.length === 1, 'the post');
  // Nothing of the text waits with it, which would have the other tab read the disk anyway.
  one.sync.update('post', id, { title: 'Left behind' });
  one.kill();
  await inside(two).sweep();
  await inside(two).sweep();
  await until(() => at.store.get('post', id).title === 'Left behind', 'the title');
});

// For the owner to say: what was typed and not taken could be handed back to whoever typed it, a title
// with the words of the text. Today only the words are: the change to the title is refused, said to be,
// and let go. The manual promises unsent words to whoever is removed, and says nothing of this.
test.failing('a title typed offline by somebody who may only read by the time it is sent is handed back too', async () => {
  const at = await place();
  const tab = await browser(at).open();
  const space = tab.sync.createSpace({ name: 'Shared', kind: 'notes' });
  const post = tab.sync.createPost({ title: 'Plan', space });
  write(await tab.text(post), 'first');
  await settled(tab);
  const person = await at.invite({ may: 'write', spaces: [space] });
  const hers = new Browser(at, person);
  browsers.push(hers);
  const theirs = await hers.open();
  await until(() => theirs.sync.posts.length === 1, 'the post');
  const doc = await theirs.text(post);
  await until(() => words(doc) === 'first', 'the text');
  await settled(theirs);
  hers.goOffline();
  write(doc, 'too late');
  theirs.sync.update('post', post, { title: 'Plan B' });
  await person.allow({ may: 'read', without: [], spaces: [space] });
  hers.goOnline();
  await until(() => theirs.sync.status === 'synced' && theirs.sync.posts[0]!.title === 'Plan', 'peace');
  const end = Date.now() + 2000;
  while (!(await theirs.sync.shutTexts()).length && Date.now() < end) await Bun.sleep(20);
  const back = (await theirs.sync.shutTexts()).map(({ title, doc: kept }) => `${title}: ${words(kept)}`);
  expect(back).toEqual(['Plan B: first|too late']);
});
