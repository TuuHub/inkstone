// Links that somebody has made stay good, and whoever follows along is told.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { inkstone } from '../packages/site/src/index.ts';
import type { Published } from '#core/server/release.ts';
import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { addressOf, firstOf, MAIN, NEW_SPACE, readFields } from '#core/shared/model.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const port = 4787;
const origin = `http://localhost:${port}`;
const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin, SITE_TOKEN: 'secret' }, folder), { db: openDatabase(':memory:'), dist: folder });
// Whether a page is there yet is asked for as long as the app is open, also while the tests of another file run.
afterAll(() => { app.close(); void server.stop(true); });

let made = 0;
const apply = (op: 'create' | 'update' | 'delete', record: string, set: Record<string, unknown> = {}, model: 'post' | 'space' = 'post') =>
  expect(app.store.apply({ id: `change-${made += 1}`, model, record, op, set, at: new Date().toISOString() }, 'owner')).not.toHaveProperty('refused');
const out = async (id: string) => expect(await app.releases.publish(id, 'owner')).toHaveProperty('release');
const say = (body: string, markdown: string) => app.store.write(body, app.texts.difference(app.store.doc(body), app.texts.piece(markdown))!, 'owner');
const get = (path: string, headers: Record<string, string> = {}) => fetch(`${origin}${path}`, { redirect: 'manual', headers });
const asked = (path: string, headers: Record<string, string> = {}) => get(`/api/site/${path}`, { authorization: 'Bearer secret', ...headers });

test('an old address leads to the new one, in the language that was asked for', async () => {
  apply('create', 'post-rain', { title: 'Rain & <b>', slug: 'rain', lang: 'en', langs: ['zh'], 'title:zh': '雨', excerpt: 'Wet' });
  say('post-rain', 'It *rains*.');
  say('post-rain:zh', '下雨了。');
  await out('post-rain');
  expect((await get('/read/rain')).status).toBe(200);
  apply('update', 'post-rain', { slug: '雨-rain' });
  // Until it goes out, nothing has moved for readers.
  expect((await get('/read/rain')).status).toBe(200);
  await out('post-rain');
  const moved = await get('/read/rain');
  expect(moved.status).toBe(301);
  expect(moved.headers.get('location')).toBe(`${origin}/read/${encodeURIComponent('雨-rain')}`);
  expect((await get('/read/rain/zh')).headers.get('location')).toBe(`${origin}/read/${encodeURIComponent('雨-rain')}/zh`);
  expect((await fetch(`${origin}/read/rain/zh`)).status).toBe(200);
});

test('a site is told the old ones, and finds a post by them', async () => {
  const { post } = await (await asked('posts/rain')).json() as { post: Published };
  expect(post).toMatchObject({ id: 'post-rain', slug: '雨-rain', former: ['rain'] });
  const ink = inkstone({ url: origin, key: 'secret' });
  expect(await ink.post('rain')).toMatchObject({ slug: '雨-rain', former: ['rain'] });
  expect(await ink.post('post-rain')).toBeNull();
});

test('a post that takes an address has it, and going back makes no ring', async () => {
  apply('create', 'post-other', { title: 'Other', slug: 'rain', lang: 'en' });
  say('post-other', 'Words.');
  await out('post-other');
  expect(await (await get('/read/rain')).text()).toContain('Other');
  expect(app.releases.publishedAs('post-rain')!.former).toEqual([]);
  apply('update', 'post-other', { slug: 'other' });
  await out('post-other');
  apply('update', 'post-other', { slug: 'rain' });
  await out('post-other');
  expect((await get('/read/rain')).status).toBe(200);
  expect((await get('/read/other')).headers.get('location')).toBe(`${origin}/read/rain`);
  app.releases.unpublish('post-other', 'owner');
  expect((await get('/read/other')).status).toBe(404);
  expect((await get('/read/rain')).status).toBe(404);
});

test('a feed and a map hold what anybody may find', async () => {
  apply('create', 'post-quiet', { title: 'Quiet', slug: 'quiet', lang: 'en', visibility: 'unlisted' });
  say('post-quiet', 'Words.');
  await out('post-quiet');
  apply('create', 'post-shy', { title: 'Shy', slug: 'shy', lang: 'en', noindex: true });
  say('post-shy', 'Words.');
  await out('post-shy');
  apply('create', 'post-about', { title: 'About us', slug: 'about', lang: 'en', visibility: 'page' });
  say('post-about', '## Who we are\n\nWords.');
  await out('post-about');
  const feed = await get('/read/feed.xml');
  expect(feed.headers.get('content-type')).toContain('application/atom+xml');
  const text = await feed.text();
  expect(text).toContain('<title>Rain &#38; &#60;b&#62;</title>');
  expect(text).toContain('Shy');
  expect(text).not.toContain('Quiet');
  expect(text).not.toContain('About us');
  const map = await (await get('/read/sitemap.xml')).text();
  expect(map).toContain('hreflang="zh"');
  expect(map).not.toContain('/shy');
  expect(map).not.toContain('/quiet');
  // A page wants to be found, and says neither who nor when.
  expect(map).toContain('/read/about<');
  const page = await (await get('/read/about')).text();
  expect(page).not.toContain('noindex');
  expect(page).not.toContain('<time');
  expect(page).toContain('<h2 id="who-we-are">');
  const { post } = await (await asked('posts/about')).json() as { post: Published };
  expect(post.texts.en!.headings).toEqual([{ id: 'who-we-are', level: 2, text: 'Who we are' }]);
  const list = await (await get('/read')).text();
  expect(list).toContain(`<nav class="pages"><a href="${origin}/read/about">About us</a></nav>`);
  expect(list.match(/About us/gu)).toHaveLength(1);
  for (const [name, xml] of [['feed.xml', text], ['sitemap.xml', map]] as const) {
    const file = join(folder, name);
    writeFileSync(file, xml);
    expect(Bun.spawnSync(['python3', '-c', 'import sys, xml.dom.minidom as m; m.parse(sys.argv[1])', file]).exitCode).toBe(0);
  }
  expect(await (await get('/read')).text()).toContain(`href="${origin}/read/feed.xml"`);
});

test('a site that asks again is told when nothing is new', async () => {
  const first = await asked('posts?brief');
  const { posts } = await first.json() as { posts: Published[] };
  expect(posts[0]!.texts.en).not.toHaveProperty('html');
  expect(posts[0]!.texts.en).not.toHaveProperty('markdown');
  expect(posts[0]!.texts.en).toHaveProperty('title');
  // Whoever packs an answer on the way says so in the mark.
  const mark = first.headers.get('etag')!.replace('W/', '');
  const again = await asked('posts?brief', { 'if-none-match': `W/${mark}` });
  expect(again.status).toBe(304);
  expect(await again.text()).toBe('');
  await out('post-shy');
  expect((await asked('posts?brief', { 'if-none-match': mark })).status).toBe(200);
});

test('an address can have the day in it, where the site is', () => {
  const space = { ...NEW_SPACE, kind: 'site' as const, address: 'https://example.com/{year}/{month}/{day}/{slug}/' };
  const post = { slug: 'rain', lang: 'en', space: MAIN, publishedAt: '2026-03-04T18:30:00.000Z' };
  expect(addressOf(post, 'en', space, null, origin)).toBe('https://example.com/2026/03/04/rain/');
  expect(addressOf(post, 'en', { ...space, zone: 'Asia/Shanghai' }, null, origin)).toBe('https://example.com/2026/03/05/rain/');
  expect(readFields('space', { zone: 'Asia/Shanghai' })).not.toHaveProperty('bad');
  expect(readFields('space', { zone: 'Nowhere/Town' })).toHaveProperty('bad');
});

test('a page can have an address of its own, in every language', () => {
  const site = { ...NEW_SPACE, kind: 'site' as const, address: 'https://example.com/{year}/{slug}/', pages: 'https://example.com/{slug}/' };
  const page = { slug: 'about', lang: 'en', space: MAIN, publishedAt: '2026-03-04T18:30:00.000Z', visibility: 'page' as const };
  const at = (set: object, lang = 'en', post = page) => addressOf(post, lang, { ...site, ...set }, null, origin);
  expect(at({})).toBe('https://example.com/about/');
  expect(at({ pages: '' })).toBe('https://example.com/2026/about/');
  expect(addressOf({ ...page, visibility: 'public' }, 'en', site, null, origin)).toBe('https://example.com/2026/about/');
  // Where the others have theirs.
  expect(at({ translation: 'https://example.com/{lang}/{year}/{slug}/' }, 'zh')).toBe('https://example.com/zh/about/');
  expect(at({}, 'zh')).toBe('https://example.com/about/zh/');
  expect(at({ pages: 'https://example.com/{lang}/{slug}' }, 'zh')).toBe('https://example.com/zh/about');
  expect(at({ pages: 'https://example.com/{lang}/{slug}' })).toBe('https://example.com/en/about');
});

test('an address on its own site is never taken for the place where a post was first', async () => {
  const own = 'https://example.com/blog/rain';
  for (const wrong of ['https://example.com/rain', 'http://www.example.com/blog/rain/', own, '']) expect(firstOf(wrong, own)).toBe('');
  for (const good of ['https://other.example/rain', 'https://news.example.com/rain']) expect(firstOf(good, own)).toBe(good);

  // One that was typed in before nobody could: it does not reach readers, who would be sent to a page that is not there, nor search engines.
  apply('create', 'post-shut', { title: 'Shut', slug: 'shut', lang: 'en', canonical: `${origin}/shut` });
  apply('create', 'post-first', { title: 'First', slug: 'first', lang: 'en', canonical: 'https://other.example/first' });
  for (const id of ['post-shut', 'post-first']) { say(id, 'Words.'); await out(id); }
  const canonical = async (slug: string) => (await (await get(`/read/${slug}`)).text()).match(/rel="canonical" href="([^"]*)"/u)?.[1];
  expect(await canonical('shut')).toBe(`${origin}/read/shut`);
  expect(await canonical('first')).toBe('https://other.example/first');
});

test('what a post left behind is free once it is gone for good', async () => {
  app.releases.unpublish('post-rain', 'owner');
  apply('delete', 'post-rain');
  app.store.forget('post-rain');
  expect(app.store.db.query('SELECT 1 FROM addresses WHERE post = ?').all('post-rain')).toEqual([]);
});

test('a page that is held ready has the card of a film from when it goes out with its name', async () => {
  const real = globalThis.fetch;
  let known = false;
  globalThis.fetch = Object.assign((async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).startsWith('https://www.youtube.com/oembed')) return real(input, init);
    return known ? Response.json({ title: 'Rain on a roof', author_name: 'Ada', author_url: 'https://www.youtube.com/@ada' }) : new Response('', { status: 404 });
  }) as typeof fetch, { preconnect: real.preconnect });
  try {
    apply('create', 'post-film', { title: 'A film', slug: 'film', lang: 'en' });
    say('post-film', 'Listen.\n\n:::embed {src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ"}\n:::');
    await out('post-film');
    const before = await get('/read/film');
    expect(await before.text()).not.toContain('srcdoc');
    known = true;
    await out('post-film');
    const after = await get('/read/film', { 'if-none-match': before.headers.get('etag')! });
    expect(after.status).toBe(200);
    expect(await after.text()).toContain('title="Rain on a roof"');
  } finally { globalThis.fetch = real; }
});
