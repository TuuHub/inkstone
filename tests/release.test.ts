// Publishing, publishing again, and taking back: readers have one whole version
// or the one before. Elsewhere is played by a song lookup and a site hook that
// answer when they are told to, so that anything can happen while they are asked.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { configFrom } from '#core/server/config.ts';
import { Folder, openDatabase, start } from '#core/server/machine.ts';
import { bodyId, MAIN } from '#core/shared/model.ts';

/** Answers what is asked, or keeps the first that names something waiting until it is let go. */
function elsewhere(answer: (status: number) => Response) {
  const held: ((status: number) => void)[] = [];
  let wanted: string | null = null;
  const server = Bun.serve({ port: 0, idleTimeout: 0, fetch: async (request) => {
    const said = `${request.url} ${await request.text()}`;
    if (wanted === null || !said.includes(wanted)) return answer(200);
    wanted = null;
    return new Promise<Response>((resolve) => { held.push((status) => resolve(answer(status))); });
  } });
  return {
    url: `http://localhost:${server.port}`,
    stop: () => void server.stop(true),
    hold: (what = '') => { wanted = what; },
    /** Once it has been asked, what lets it answer. */
    asked: async () => { await until(() => held.length); return held.shift()!; },
  };
}
const songs = elsewhere(() => Response.json({ title: 'Rain' }));
const hook = elsewhere((status) => new Response(null, { status }));
/** Whoever is told of what readers have. */
const heard: { type: string; data: { post: { id: string } } }[] = [];
const ear = Bun.serve({ port: 0, async fetch(request) { heard.push(await request.json() as typeof heard[number]); return new Response(''); } });

const free = Bun.serve({ port: 0, fetch: () => new Response('') });
const port = free.port!;
await free.stop(true);
const origin = `http://localhost:${port}`;
const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const config = configFrom({ songSources: [{ key: 'tape', label: 'Tape', address: '^tape:(\\d+)$', lookup: `${songs.url}/{id}` }] }, { PORT: String(port), ORIGIN: origin, SITE_HOOK: hook.url, SITE_TOKEN: 'secret' });
const { app, server } = start(config, { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')), times: { every: 20, late: 300 } });
const { store, texts, releases } = app;
app.notices.add(MAIN, `http://localhost:${ear.port}/`, true);
afterAll(() => { void server.stop(true); songs.stop(); hook.stop(); void ear.stop(true); });

let made = 0;
const apply = (id: string, set: Record<string, unknown>, op: 'create' | 'update' = 'update') => store.apply({ id: `change-${made += 1}`, model: 'post', record: id, op, set, at: new Date().toISOString() }, 'owner');
const say = (id: string, markdown: string) => store.write(id, texts.difference(store.doc(id), texts.piece(markdown))!, 'owner');
function draft(id: string, markdown = 'Words.') {
  apply(id, { title: id, slug: id, lang: 'en' }, 'create');
  say(id, markdown);
}
/** A song that nobody has asked for yet: drawing it means asking elsewhere. */
const song = () => `[!music tape=${made += 1}]`;
async function until(is: () => unknown) {
  for (const end = Date.now() + 3000; !is();) {
    if (Date.now() > end) throw new Error('waited too long');
    await Bun.sleep(5);
  }
}
const publish = async (id: string) => (await releases.publish(id, 'owner') as { release: string }).release;
const read = (id: string) => releases.publishedAs(id, MAIN);
const words = (id: string) => [read(id)!.texts.en!.title, read(id)!.texts.en!.markdown];
const state = (release: string) => store.get('release', release)!.state;
const releasesOf = (id: string) => store.list('release').filter((release) => release.post === id);
/** Every call to the site, so that one can be waited for until its answer has been taken in. */
const calls: Promise<unknown>[] = [];
const messages: string[] = [];
const releasing = releases as unknown as { call: (site: string, message: object) => Promise<string | null> };
const call = releasing.call.bind(releases);
releasing.call = (site, message) => { const sent = call(site, message); calls.push(sent); messages.push((message as { release?: string }).release ?? ''); return sent; };
/** The call that is being kept waiting, and what lets the site answer it. */
async function kept(release: string, answer: Promise<(status: number) => void>) {
  const give = await answer;
  const at = calls[messages.indexOf(release)]!;
  return async (status: number) => { give(status); await at; };
}

test('publishing twice makes no second one', async () => {
  draft('post-twice');
  const first = await publish('post-twice');
  const out = read('post-twice')!;
  const second = await publish('post-twice');
  expect(releases.published(MAIN).filter(({ id }) => id === 'post-twice')).toHaveLength(1);
  expect(read('post-twice')).toMatchObject({ release: second, publishedAt: out.publishedAt, texts: out.texts });
  expect(store.get('post', 'post-twice')!.live!.release).toBe(second);
  await until(() => state(second) === 'live');
  // The first is done with, one way or the other: nothing is still on its way.
  expect(['replaced', 'live']).toContain(state(first));
  expect(releasesOf('post-twice').filter((release) => release.state === 'sent')).toEqual([]);
});

test('readers have the version before until the next one is there as a whole', async () => {
  draft('post-whole', 'Old words.');
  await publish('post-whole');
  apply('post-whole', { title: 'New title' });
  say('post-whole', `New words.\n\n${song()}`);
  expect(words('post-whole')).toEqual(['post-whole', 'Old words.']);
  songs.hold();
  const going = publish('post-whole');
  const answer = await songs.asked();
  // Elsewhere is being asked, and nothing of the new one is out yet.
  expect(words('post-whole')).toEqual(['post-whole', 'Old words.']);
  answer(200);
  await going;
  expect(words('post-whole')[0]).toBe('New title');
  expect(words('post-whole')[1]).toStartWith('New words.');
});

test('an older version brought back goes out as it was', async () => {
  draft('post-back', 'The first.');
  await publish('post-back');
  const version = store.putBy(bodyId(store.get('post', 'post-back')!, 'en'), 'owner')!;
  say('post-back', 'The second.');
  await publish('post-back');
  app.agents.restore(version, 'owner');
  // Bringing it back is writing: readers have it once it is published.
  expect(words('post-back')[1]).toBe('The second.');
  await publish('post-back');
  expect(words('post-back')[1]).toBe('The first.');
});

test('what is taken back is gone for readers, and can go out again where it was', async () => {
  draft('post-down');
  await publish('post-down');
  const { publishedAt } = read('post-down')!;
  expect(releases.unpublish('post-down', 'owner')).toHaveProperty('release');
  expect(read('post-down')).toBeNull();
  expect(releases.published(MAIN).map(({ id }) => id)).not.toContain('post-down');
  expect(store.get('post', 'post-down')).toMatchObject({ status: 'draft', live: null, publishedAt });
  expect(releases.unpublish('post-down', 'owner')).toBeNull();
  await publish('post-down');
  expect(read('post-down')).toMatchObject({ slug: 'post-down', publishedAt });
});

// What follows is wrong today. Each says what should be so: whoever mends it takes the `.failing` out.

// Should: taking it back is the last word, also over a publish that is on its way.
test.failing('what is taken back while it is published again stays back', async () => {
  draft('post-recalled');
  await publish('post-recalled');
  say('post-recalled', `More.\n\n${song()}`);
  songs.hold();
  const going = releases.publish('post-recalled', 'owner');
  const answer = await songs.asked();
  releases.unpublish('post-recalled', 'owner');
  answer(200);
  await going;
  expect(read('post-recalled')).toBeNull();
});

// Should: readers have what was sent last, however long the one before takes to put together.
test.failing('a publish that takes long does not undo one that was asked for after it', async () => {
  draft('post-raced', `Older words.\n\n${song()}`);
  songs.hold();
  const older = releases.publish('post-raced', 'owner');
  const answer = await songs.asked();
  say('post-raced', 'Newer words.');
  await publish('post-raced');
  answer(200);
  await older;
  expect(words('post-raced')[1]).toBe('Newer words.');
});

// Should: one that another has taken the place of stays replaced, whatever the site says of it later.
test.failing('a release that was replaced before it got there stays replaced', async () => {
  draft('post-slow');
  hook.hold('post-slow');
  const first = await publish('post-slow');
  const answer = await kept(first, hook.asked());
  const second = await publish('post-slow');
  expect(state(first)).toBe('replaced');
  await answer(500);
  await until(() => state(second) === 'live');
  expect(state(first)).toBe('replaced');
});

// The same, as whoever is told of new posts has it. Should: a post is new once.
test.failing('a post that was replaced on its way is not announced as new a second time', async () => {
  draft('post-news');
  const told = () => heard.filter(({ data }) => data.post.id === 'post-news').map(({ type }) => type);
  hook.hold('post-news');
  const first = await publish('post-news');
  const answer = await kept(first, hook.asked());
  await publish('post-news');
  await until(() => told().length === 1);
  await answer(500);
  await publish('post-news');
  await until(() => told().length === 2);
  expect(told()).toEqual(['post.published', 'post.updated']);
});
