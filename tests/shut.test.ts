import { afterEach, expect, test } from 'bun:test';

import { Browser, Place, settled, until, words, write, type Tab } from './fakes.ts';

const made: { stop(): void }[] = [];
afterEach(() => { for (const one of made.splice(0).reverse()) one.stop(); });
/** A library with two spaces, and somebody let into the first. */
async function two(leave: object = {}) {
  const at = await new Place().start();
  made.push(at);
  const browser = (person?: { id: string; cookie: string }) => {
    const mine = new Browser(at, person);
    made.push({ stop: () => { for (const tab of [...mine.tabs]) tab.kill(); } });
    return mine;
  };
  const owner = await browser().open();
  const [shared, other] = ['Shared', 'Other'].map((name) => owner.sync.createSpace({ name, kind: 'notes' })) as [string, string];
  const post = owner.sync.createPost({ title: 'Plan', space: shared });
  write(await owner.text(post), 'first');
  await settled(owner);
  const mei = await at.invite({ may: 'write', spaces: [shared], ...leave });
  const hers = browser(mei);
  const tab = await hers.open();
  await until(() => tab.sync.posts.length === 1, 'the post');
  const doc = await tab.text(post);
  await until(() => words(doc) === 'first', 'the text');
  await settled(tab);
  return { at, owner, shared, other, post, mei, hers, tab, browser };
}
const shut = async (tab: Tab) => (await tab.sync.shutTexts()).map(({ title, doc }) => `${title}: ${words(doc)}`);

test('people write in one text, on the line and off it', async () => {
  const { at, owner, post, hers, tab } = await two();
  hers.goOffline();
  write(await tab.text(post), 'hers');
  write(await owner.text(post), 'the owner');
  hers.goOnline();
  await until(() => at.text(post).includes('hers') && at.text(post).includes('owner') && words(tab.sync.open(post).doc) === at.text(post), 'both');
  expect(at.text(post).split('|').sort()).toEqual(['first', 'hers', 'the owner']);
  expect(await shut(tab)).toEqual([]);
});

test('words for a space that was closed in the meantime go back to their writer', async () => {
  const { at, post, other, mei, hers, tab, shared } = await two();
  const quiet = tab.sync.createPost({ title: 'Untouched', space: shared });
  await settled(tab);
  hers.goOffline();
  write(await tab.text(post), 'too late');
  tab.sync.update('post', post, { title: 'Plan B' });
  const fresh = tab.sync.createPost({ title: 'Fresh', space: shared });
  write(await tab.text(fresh), 'never sent');
  await Bun.sleep(100);
  await mei.allow({ may: 'write', without: [], spaces: [other] });
  let told = 0;
  tab.sync.onNews(({ what }) => { if (what === 'shut') told += 1; });
  hers.goOnline();
  await until(() => told, 'word of it');
  expect((await shut(tab)).sort()).toEqual(['Fresh: never sent', 'Plan B: first|too late']);
  await until(() => tab.sync.status === 'synced', 'peace');
  expect(tab.sync.posts).toEqual([]);
  expect(await tab.sync.unsent()).toBe(true);
  expect(at.text(post)).toBe('first');
  expect(at.store.get('post', fresh)).toBeNull();
  expect(at.store.get('post', quiet)).not.toBeNull();
  // Offered until it is taken, also after the page was closed.
  tab.kill();
  const again = await hers.open();
  expect(await shut(again)).toHaveLength(2);
  await again.sync.dropShut();
  expect(await again.sync.unsent()).toBe(false);
});

test('one who may only read from now on gets back what was not taken, and the text as it is', async () => {
  const { at, owner, shared, post, mei, hers, tab } = await two();
  hers.goOffline();
  write(await tab.text(post), 'too late');
  write(await owner.text(post), 'meanwhile');
  await mei.allow({ may: 'read', without: [], spaces: [shared] });
  await Bun.sleep(100);
  hers.goOnline();
  await until(async () => true);
  for (let i = 0; i < 100 && !(await shut(tab)).length; i += 1) await Bun.sleep(20);
  expect(await shut(tab)).toEqual([expect.stringContaining('too late')]);
  expect(tab.sync.epoch(post)).toBe(1);
  const now = await tab.text(post);
  await until(() => words(now) === at.text(post), 'the text as it is');
  expect(at.text(post)).toBe('first|meanwhile');
  await until(() => tab.sync.status === 'synced', 'peace');
});

test('a post moved out of sight takes no words along', async () => {
  const { at, owner, other, post, hers, tab } = await two();
  hers.goOffline();
  write(await tab.text(post), 'too late');
  owner.sync.update('post', post, { space: other });
  await until(() => at.store.get('post', post).space === other, 'the move');
  hers.goOnline();
  for (let i = 0; i < 100 && !(await shut(tab)).length; i += 1) await Bun.sleep(20);
  expect(await shut(tab)).toEqual(['Plan: first|too late']);
  await until(() => tab.sync.status === 'synced' && !tab.sync.posts.length, 'peace');
  expect(at.text(post)).toBe('first');
});

test('what one person kept here is not sent in the name of the next', async () => {
  const { at, post, hers, tab, browser } = await two();
  hers.goOffline();
  write(await tab.text(post), 'hers alone');
  await Bun.sleep(100);
  // Somebody else signs in, in another tab of the same browser.
  (hers.person as { cookie: string }).cookie = at.cookie;
  hers.goOnline();
  await until(() => tab.sync.status === 'signed-out', 'the end of the line');
  await Bun.sleep(200);
  expect(at.text(post)).toBe('first');
  expect(await tab.sync.unsent()).toBe(true);
  void browser;
});

test('one post alone, taken back while its writer was away', async () => {
  const { at, owner, shared, other, post, browser } = await two();
  const beside = owner.sync.createPost({ title: 'Beside it', space: shared });
  const kept = owner.sync.createPost({ title: 'Still theirs', space: other });
  await until(() => at.store.get('post', beside) && at.store.get('post', kept), 'the other posts');
  const li = await at.invite({ may: 'write', spaces: [other] });
  await li.lend(post, 'write');
  const theirs = browser(li);
  const tab = await theirs.open();
  await until(() => tab.sync.posts.length, 'the posts');
  expect(tab.sync.posts.map(({ title }) => title).sort()).toEqual(['Plan', 'Still theirs']);
  const doc = await tab.text(post);
  await until(() => words(doc) === 'first', 'the text');
  write(doc, 'theirs');
  await until(() => at.text(post) === 'first|theirs', 'their words');
  await settled(tab);
  theirs.goOffline();
  write(doc, 'too late');
  await Bun.sleep(100);
  await li.lend(post, null);
  theirs.goOnline();
  for (let i = 0; i < 100 && !(await shut(tab)).length; i += 1) await Bun.sleep(20);
  expect(await shut(tab)).toEqual(['Plan: first|theirs|too late']);
  expect(tab.sync.posts.map(({ title }) => title)).toEqual(['Still theirs']);
  expect(at.text(post)).toBe('first|theirs');
});

test('somebody let out altogether can still save what was never sent', async () => {
  const { at, post, mei, hers, tab } = await two();
  hers.goOffline();
  write(await tab.text(post), 'too late');
  await Bun.sleep(100);
  await mei.remove();
  hers.goOnline();
  await Bun.sleep(300);
  expect((await tab.sync.unsentTexts()).map(({ title, doc }) => `${title}: ${words(doc)}`)).toEqual(['Plan: first|too late']);
  expect(await tab.sync.unsent()).toBe(true);
  expect(at.text(post)).toBe('first');
});

test('a server that stopped asks its database nothing any more', async () => {
  const place = await new Place().start();
  const real = globalThis.setTimeout;
  const later: (() => void)[] = [];
  // Whoever asked is forgotten after a minute, which nobody waits for here.
  globalThis.setTimeout = Object.assign(((does: () => void, ms?: number) => { if ((ms ?? 0) > 30_000) later.push(does); return real(does, ms); }), real) as typeof setTimeout;
  try {
    const { key } = await (await fetch(`${place.origin}/api/agents`, { method: 'POST', headers: { origin: place.origin, cookie: place.cookie }, body: JSON.stringify({ name: 'Ear', may: 'suggest' }) })).json() as { key: string };
    await (await fetch(`${place.origin}/v1/wait_for_comments`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ seconds: 1 }) })).text();
  } finally { globalThis.setTimeout = real; }
  expect(later.length).toBeGreaterThan(0);
  place.stop();
  for (const does of later) expect(does).not.toThrow();
});

test('a title and a remark come back too, where only those were not sent', async () => {
  const { at, shared, post, mei, hers, tab } = await two();
  hers.goOffline();
  tab.sync.update('post', post, { title: 'Plan B', excerpt: 'In short' });
  await mei.allow({ may: 'read', without: [], spaces: [shared] });
  hers.goOnline();
  for (let i = 0; i < 100 && !(await shut(tab)).length; i += 1) await Bun.sleep(20);
  expect(await shut(tab)).toEqual(['Plan B: In short']);
  await until(() => tab.sync.status === 'synced' && tab.sync.posts[0]!.title === 'Plan', 'peace');
  expect(at.store.get('post', post).title).toBe('Plan');
});

test('a title comes back once, with a space that was closed', async () => {
  const { other, post, mei, hers, tab, shared } = await two();
  hers.goOffline();
  tab.sync.update('post', post, { title: 'Plan B' });
  tab.sync.update('post', post, { featured: true });
  tab.sync.createPost({ title: 'Only a title', space: shared });
  await mei.allow({ may: 'write', without: [], spaces: [other] });
  hers.goOnline();
  for (let i = 0; i < 100 && (await shut(tab)).length < 2; i += 1) await Bun.sleep(20);
  await Bun.sleep(100);
  expect((await shut(tab)).sort()).toEqual(['Only a title: ', 'Plan B: ']);
});
