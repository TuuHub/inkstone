import { afterAll, expect, test } from 'bun:test';

import { inkstone, markdownOf, type Post } from '../src/index.ts';

const text = (title: string, html: string) => ({ title, excerpt: '', seo: { title, description: `About ${title}` }, html, markdown: title, words: 1, url: null, styles: {}, parts: [{ markdown: title, html }] });
const post = (slug: string, more: Partial<Post> = {}): Post => ({
  release: `r-${slug}`, id: slug, slug, visibility: 'public', featured: false, authors: [], tags: [{ slug: 'a', name: '甲', names: { en: 'A' } }], shareImage: '', shareImageAlt: '', shareImageCaption: '', shareImageBy: null,
  canonical: '', noindex: false, comments: 'open', publishedAt: '2026-01-02T03:04:05.000Z', updatedAt: '2026-01-02T03:04:05.000Z', lang: 'zh', texts: { zh: text('夏', '<p>夏[^1]</p><p>[^1]: 注</p>'), en: text('Summer', '<p>Summer</p>') }, ...more,
});

let posts = [post('summer'), post('quiet', { visibility: 'unlisted' }), post('about', { visibility: 'page' })];
let status = 200;
const server = Bun.serve({ port: 0, fetch: (request) => {
  const { pathname, search } = new URL(request.url);
  if (request.headers.get('authorization') !== 'Bearer k') return new Response('', { status: 401 });
  if (pathname === '/ink/api/site/posts' && search === '?parts&clean') return Response.json({ posts }, { status });
  if (pathname === '/ink/api/site/drafts/open') return Response.json({ post: { ...post('summer'), release: 'draft' } });
  return new Response('', { status: 404 });
} });
afterAll(() => void server.stop(true));
const url = `http://localhost:${server.port}/ink`;

const kept = new Map<string, any>();
let drawn = 0;
const load = (options: Partial<Parameters<typeof inkstone>[0]> = {}, more: { pages?: boolean; watcher?: object } = {}) => inkstone({ url, key: 'k', ...options })[more.pages ? 'pages' : 'posts']().load({
  store: { keys: () => [...kept.keys()], get: (id: string) => kept.get(id), set: (entry: any) => kept.set(entry.id, entry), delete: (id: string) => kept.delete(id) },
  parseData: async ({ data }: any) => data, generateDigest: (value: string) => String(Bun.hash(value)), logger: { warn() {} },
  renderMarkdown: async (html: string) => { drawn += 1; return { html }; }, ...more,
} as never);

test('posts are entries, drawn again only when they changed', async () => {
  await load();
  expect([...kept.keys()]).toEqual(['summer']);
  expect(kept.get('summer').data).toMatchObject({ title: '夏', description: 'About 夏', pubDate: new Date('2026-01-02T03:04:05Z'), tags: ['甲'] });
  expect(kept.get('summer').data).not.toHaveProperty('heroImage');
  expect(kept.get('summer').rendered.html).toBe('---\n---\n\n夏\n\n<div hidden data-inkstone-release="r-summer"></div>\n');
  await load();
  expect(drawn).toBe(1);
  await load({ translations: true, unlisted: true, data: (_, { title }) => ({ name: title }) });
  expect(Object.fromEntries([...kept].map(([id, { data }]) => [id, data.name]))).toEqual({ summer: '夏', 'en/summer': 'Summer', quiet: '夏', 'en/quiet': 'Summer' });
  kept.clear();
  await load({}, { pages: true });
  expect([...kept.keys()]).toEqual(['about']);
  posts = [post('late')];
  await load();
  expect([...kept.keys()]).toEqual(['late']);
});

test('an entry has a page for agents, unless the site wants none', async () => {
  posts = [post('late'), post('told', { authors: [{ name: 'Moss', url: '', avatar: '', bio: '' }], texts: { zh: { ...text('夏', '<p>夏</p>'), markdown: ':::callout\n夏\n:::', clean: '> 夏', url: 'https://example.com/told' } } })];
  await load();
  expect(kept.get('told').body).toBe('> 夏');
  const answer = markdownOf(kept.get('told'));
  expect(answer.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
  expect(await answer.text()).toBe('# 夏\n\n- Author: Moss\n- Published: 2026-01-02T03:04Z\n- Original: <https://example.com/told>\n- Language: zh\n- Tags: 甲\n\n> 夏\n\n---\n\nBy Moss. The original is at <https://example.com/told>.\n');
  expect(markdownOf(kept.get('late')).status).toBe(404);
  posts = [post('late')];
  await load();
});

test('a build without the posts fails, and work on the site goes on', async () => {
  status = 500;
  expect(load()).rejects.toThrow('answered 500');
  await load({}, { watcher: {} });
  expect([...kept.keys()]).toEqual(['late']);
  expect(load({ key: 'x' })).rejects.toThrow('does not know this site key');
  expect(load({ url: `${url}/no` })).rejects.toThrow('There is no Inkstone at');
});

test('a draft is for the frame in Inkstone', async () => {
  const ink = inkstone({ url, key: 'k' });
  const headers = new Headers();
  const draft = await ink.draft({ params: { key: 'open', lang: 'fr' }, response: { headers } } as never);
  if (draft instanceof Response) throw new Error();
  expect(draft.data.title).toBe('夏');
  expect(draft.html).toContain('<li id="fn1">注');
  expect(draft.html).toContain("inkstone:ready");
  expect(headers.get('content-security-policy')).toBe(`frame-ancestors http://localhost:${server.port}`);
  expect(headers.get('x-robots-tag')).toBe('noindex');
  expect(((await ink.draft({ params: { key: 'old' }, response: { headers } } as never)) as Response).status).toBe(404);
});
