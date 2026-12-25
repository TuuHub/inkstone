// A site that turns programs away, but lets in the Inkstone it has a key of.

import { createHmac } from 'node:crypto';
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signed } from '#core/server/asking.ts';
import { configFrom } from '#core/server/config.ts';
import { Folder, openDatabase, start } from '#core/server/machine.ts';
import { Sites } from '#core/server/sites.ts';
import { MAIN } from '#core/shared/model.ts';

const KEY = 'the key of the site';
const asked: { path: string; agent: string; isIt: boolean }[] = [];
/** What the site shows for each address. */
const pages = new Map<string, () => string>();
const site = Bun.serve({ port: 0, fetch: ({ url, headers }) => {
  const { pathname } = new URL(url);
  const time = headers.get('X-Inkstone-Time') ?? '';
  const isIt = Math.abs(Date.now() / 1000 - Number(time)) < 300 && headers.get('X-Inkstone-Signature') === `sha256=${createHmac('sha256', KEY).update(`${time}.${url}`).digest('hex')}`;
  asked.push({ path: pathname, agent: headers.get('User-Agent') ?? '', isIt });
  const html = (body: string, status = 200) => new Response(`<!doctype html><title>${body}</title>`, { status, headers: { 'Content-Type': 'text/html' } });
  if (!isIt) return html('Browsers only');
  if (pathname.startsWith('/moved/')) return new Response(null, { status: 301, headers: { Location: pathname.replace('/moved', '/blog') } });
  const page = pages.get(pathname);
  return page ? html(page()) : html('Not here', 404);
} });

const free = Bun.serve({ port: 0, fetch: () => new Response('') });
const { port } = free;
await free.stop(true);
const ORIGIN = `http://localhost:${port}`;
const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const config = configFrom({ site: { post: `http://localhost:${site.port}/moved/{slug}` } }, { PORT: String(port), ORIGIN, SITE_TOKEN: KEY });
const { app, server } = start(config, { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')), times: { every: 20, late: 1500 } });
const { store, texts, releases } = app;
const sites = new Sites(store, config);
afterAll(() => { void server.stop(true); void site.stop(true); });

function draft(id: string, slug: string) {
  store.apply({ id: `tx-${id}`, model: 'post', record: id, op: 'create', set: { title: 'Rain', slug, lang: 'en', langs: [] }, at: new Date().toISOString() }, 'owner');
  store.write(id, texts.difference(store.doc(id), texts.piece('It rains.'))!, 'owner');
}
const last = (post: string) => store.list('release').filter((release) => release.post === post).at(-1)!;
async function settled(id: string) {
  for (const end = Date.now() + 4000; store.get('release', id)!.state === 'sent' && Date.now() < end;) await Bun.sleep(10);
  return store.get('release', id)!;
}

test('what is signed is the address and the time', () => {
  const { 'X-Inkstone-Time': time, 'X-Inkstone-Signature': signature } = signed('https://example.com/a b?c#d', KEY, 1_767_225_600_000) as Record<string, string>;
  expect(time).toBe('1767225600');
  expect(signature).toBe(`sha256=${createHmac('sha256', KEY).update('1767225600.https://example.com/a%20b?c').digest('hex')}`);
  expect(signed('https://example.com/', null)).toEqual({ 'User-Agent': 'inkstone' });
});

test('a post is seen to be live, and to be gone, past a door that is shut to programs', async () => {
  draft('post-rain', 'rain');
  pages.set('/blog/rain', () => last('post-rain').id);
  await releases.publish('post-rain', 'owner');
  // Nobody was told of it, so nobody is said to have been.
  expect(last('post-rain').quiet).toBe(true);
  expect(await settled(last('post-rain').id)).toMatchObject({ state: 'live' });
  // It was sent on, and what was asked there was signed as well.
  expect(asked.filter(({ path }) => path === '/blog/rain').every(({ agent, isIt }) => isIt && agent === 'inkstone')).toBe(true);
  pages.delete('/blog/rain');
  const { release } = releases.unpublish('post-rain', 'owner')!;
  expect(await settled(release)).toMatchObject({ kind: 'unpublish', state: 'live' });
});

test('a page that never changes is late, and says that nobody was told', async () => {
  draft('post-snow', 'snow');
  await releases.publish('post-snow', 'owner');
  expect(await settled(last('post-snow').id)).toMatchObject({ state: 'late', error: 'The page has not changed yet, and no deploy hook is set' });
});

test('only pages of the site are asked for with its key', () => {
  expect(sites.keyAt(`http://localhost:${site.port}/projects`)).toBe(KEY);
  expect(sites.keyAt('https://elsewhere.example/')).toBeNull();
  expect(sites.keyAt('no address')).toBeNull();
});

test('the pages here can be shut once the posts are somewhere else', async () => {
  const get = async (path: string) => (await fetch(`${ORIGIN}${path}`)).status;
  const all = ['/read', '/read/snow', '/read/feed.xml', '/read/sitemap.xml'];
  expect(await Promise.all(all.map(get))).toEqual([200, 200, 200, 200]);
  store.set('space', MAIN, { reader: false });
  expect(await Promise.all(all.map(get))).toEqual([404, 404, 404, 404]);
  store.set('space', MAIN, { reader: true });
  expect(await get('/read/snow')).toBe(200);
});

test('days are those of the owner, or of the site where it says so', async () => {
  store.set('post', 'post-snow', { publishedAt: '2026-01-02T20:00:00Z' });
  await releases.publish('post-snow', 'owner');
  const day = async () => (await (await fetch(`${ORIGIN}/read/snow`)).text()).match(/<time[^>]*>([^<]*)</u)![1];
  store.db.query("INSERT INTO reminded (person, zone, tongue) VALUES ('owner', 'Asia/Shanghai', 'zh')").run();
  expect(await day()).toBe('January 3, 2026');
  store.set('space', MAIN, { zone: 'America/New_York' });
  expect(await day()).toBe('January 2, 2026');
});
