import { afterAll, expect, test } from 'bun:test';

import { createHmac } from 'node:crypto';

import { inkstone, type Call, type Post } from '../src/index.ts';

const text = (title: string, html: string): Post['texts'][string] => ({ title, excerpt: '', seo: { title, description: `About ${title}` }, html, markdown: title, words: 1, url: null });
const post = (slug: string, more: Partial<Post> = {}): Post => ({
  release: `r-${slug}`, id: `id-${slug}`, slug, visibility: 'public', featured: false, authors: [], tags: [{ slug: 'a', name: '甲', names: { en: 'A' } }], shareImage: '', shareImageAlt: '', shareImageCaption: '', shareImageBy: null,
  canonical: '', noindex: false, comments: 'open', publishedAt: '2026-01-02T03:04:05.000Z', updatedAt: '2026-01-02T03:04:05.000Z', lang: 'zh', texts: { zh: text('夏', '<p>夏[^1]</p><p>[^1]: 注</p>') }, ...more,
});
const posts = [post('summer', { texts: { ...post('').texts, en: text('Summer', '<p>Summer</p>') } }), post('late'), post('paid', { access: 'paid', texts: { zh: text('雨', '<p>免费</p>') } }), post('quiet', { visibility: 'unlisted' }), post('about', { visibility: 'page' })];

let status = 200;
const server = Bun.serve({ port: 0, fetch: (request) => {
  const { pathname, search } = new URL(request.url);
  if (request.headers.get('authorization') !== 'Bearer k') return new Response('', { status: 401 });
  if (pathname === '/ink/api/site/posts') return Response.json({ posts }, { status });
  if (pathname === '/ink/api/site/drafts/open') return Response.json({ post: { ...posts[0], release: 'draft' } });
  const found = posts.find(({ id, slug }) => [id, slug].includes(pathname.replace('/ink/api/site/posts/', '')));
  if (found && search === '?clean') return Response.json({ post: { ...found, texts: Object.fromEntries(Object.entries(found.texts).map(([lang, one]) => [lang, { ...one, url: `https://example.com/${lang}/${found.slug}`, ...(found.slug === 'late' ? {} : { clean: `**${one.title}**` }) }])) } });
  if (found?.slug === 'paid' && search === '?paid') return Response.json({ post: { ...found, texts: { zh: { ...found.texts.zh, paid: { html: '<p>免费</p><p>付费</p>', headings: [], markdown: '' } } } } });
  return found ? Response.json({ post: found }) : new Response('', { status: 404 });
} });
afterAll(() => void server.stop(true));
const url = `http://localhost:${server.port}/ink`;
const ink = inkstone({ url, key: 'k' });

test('a list has what lists show, and unlisted posts only when asked', async () => {
  const all = await ink.posts();
  expect(all.map(({ slug }) => slug)).toEqual(['summer', 'late', 'paid']);
  expect(all[0]).toMatchObject({ title: '夏', lang: 'zh', langs: ['zh', 'en'], tags: [{ slug: 'a', name: '甲' }] });
  expect(all[0]).not.toHaveProperty('html');
  expect((await ink.posts({ lang: 'en' })).map(({ title, tags }) => [title, tags[0]!.name])).toEqual([['Summer', 'A']]);
  expect((await ink.pages()).map(({ slug, page }) => [slug, page])).toEqual([['about', true]]);
  expect((await ink.posts({ unlisted: true })).at(-1)).toMatchObject({ slug: 'quiet', unlisted: true, noindex: true });
});

test('a post is finished and says which version it is', async () => {
  const { html } = (await ink.post('summer'))!;
  expect(html).toContain('<li id="fn1">注');
  expect(html).toEndWith('<div hidden data-inkstone-release="r-summer"></div>');
  expect((await ink.post('summer', 'en'))!.title).toBe('Summer');
  expect(await ink.post('late', 'en')).toBeNull();
  expect(await ink.post('none')).toBeNull();
  expect(await ink.post('id-late')).toBeNull();
});

test('a post with a paywall is its beginning, and all of it only for whoever says so', async () => {
  expect(await ink.post('paid')).toMatchObject({ access: 'paid', html: expect.not.stringContaining('付费') });
  expect(await ink.post('paid', undefined, { paid: true })).toMatchObject({ access: 'paid', html: expect.stringContaining('付费') });
  expect(await ink.post('summer', undefined, { paid: true })).toMatchObject({ access: 'public', html: expect.stringContaining('夏') });
});

test('a post is there for agents too, and says where it is from', async () => {
  const answer = await ink.markdown('summer', 'en');
  expect(answer.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
  expect(answer.headers.get('link')).toBe('<https://example.com/en/summer>; rel="canonical"');
  expect(answer.headers.has('x-robots-tag')).toBe(false);
  expect(await answer.text()).toBe('# Summer\n\n- Published: 2026-01-02T03:04Z\n- Original: <https://example.com/en/summer>\n- Language: en\n- Also in: [zh](https://example.com/zh/summer)\n- Tags: A\n\n**Summer**\n\n---\n\nThe original is at <https://example.com/en/summer>.\n');
  expect((await ink.markdown('quiet')).headers.get('x-robots-tag')).toBe('noindex');
  for (const none of [ink.markdown('late'), ink.markdown('summer', 'fr'), ink.markdown('none'), ink.markdown('id-late')]) expect((await none).status).toBe(404);
});

test('a draft follows what is written, for as long as it is open', async () => {
  expect(await ink.draft('open', 'fr')).toMatchObject({ title: '夏', noindex: true, html: expect.stringContaining('inkstone:ready') });
  expect(await ink.draft('old')).toBeNull();
});

test('not being able to read is an error, not an empty site', async () => {
  status = 500;
  await expect(ink.posts()).rejects.toThrow('answered 500');
  await expect(inkstone({ url, key: 'x' }).posts()).rejects.toThrow('does not know this site key');
  await expect(inkstone({ url: `${url}/no`, key: 'k' }).posts()).rejects.toThrow('There is no Inkstone at');
});

test('only Inkstone is listened to', async () => {
  const heard: Call[] = [];
  const answer = ink.hook((call) => heard.push(call));
  const call = (body: string, signature?: string) => answer(new Request('https://example.com/api/inkstone', { method: 'POST', body, headers: signature ? { 'X-Inkstone-Signature': signature } : {} }));
  const body = JSON.stringify({ event: 'publish', release: 'r' });
  const sign = (key: string) => `sha256=${createHmac('sha256', key).update(body).digest('hex')}`;
  for (const wrong of [undefined, 'sha256=', sign('other')]) expect((await call(body, wrong)).status).toBe(401);
  expect((await call(`${body} `, sign('k'))).status).toBe(401);
  expect(heard).toEqual([]);
  expect((await call(body, sign('k'))).status).toBe(204);
  expect(heard).toEqual([{ event: 'publish', release: 'r' }]);
});
