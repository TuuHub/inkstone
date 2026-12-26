// What is published, as an agent reads it: on the built-in pages by its address
// or by asking for it, and for a site that asks.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { inkstone } from '../packages/site/src/index.ts';
import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { blocksIn } from '#core/server/plain.ts';
import { takeBlock } from '#core/shared/blocks/file.ts';
import { MAIN } from '#core/shared/model.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const port = 4793;
const origin = `http://localhost:${port}`;
const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin, SITE_TOKEN: 'secret' }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(() => void server.stop(true));

let made = 0;
const apply = (op: 'create' | 'update', record: string, set: Record<string, unknown>, model: 'post' | 'space' | 'block' = 'post') =>
  expect(app.store.apply({ id: `change-${made += 1}`, model, record, op, set, at: new Date().toISOString() }, 'owner')).not.toHaveProperty('refused');
const out = async (id: string, markdown?: string) => {
  if (markdown !== undefined) app.store.write(id, app.texts.difference(app.store.doc(id), app.texts.piece(markdown))!, 'owner');
  expect(await app.releases.publish(id, 'owner')).toHaveProperty('release');
};
const get = (path: string, accept?: string) => fetch(`${origin}${path}`, { redirect: 'manual', headers: accept ? { accept } : {} });
const words = async (path: string, accept?: string) => (await get(path, accept)).text();
const BROWSER = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const AGENT = 'text/markdown, text/html, */*';

test('a post has a page of Markdown at its address with .md, in each language', async () => {
  apply('create', 'post-other', { title: 'Other', slug: 'other', lang: 'en' });
  await out('post-other', 'Words.');
  apply('create', 'post-rain', { title: 'Rain', slug: 'rain', lang: 'en', langs: ['zh'], 'title:zh': '雨', excerpt: 'Wet', numbering: 'sections' });
  app.store.write('post-rain:zh', app.texts.difference(app.store.doc('post-rain:zh'), app.texts.piece('> [!poem] 雨\n> 下雨了'))!, 'owner');
  await out('post-rain', `## Why\n\nSee [the other](${origin}/p/post-other).\n\n:::callout 💡\nTake care\n:::`);
  const answer = await get('/read/rain.md');
  expect(answer.status).toBe(200);
  expect(answer.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
  expect(answer.headers.get('link')).toBe(`<${origin}/read/rain>; rel="canonical"`);
  expect(Number(answer.headers.get('x-markdown-tokens'))).toBeGreaterThan(20);
  const text = await answer.text();
  expect(text).toStartWith('# Rain\n\n> Wet\n\n- ');
  expect(text).toContain(`Original: <${origin}/read/rain>`);
  expect(text).toContain(`Also in: [zh](${origin}/read/rain/zh)`);
  expect(text).toContain(`## 1 Why\n\nSee [the other](${origin}/read/other).\n\n> 💡 Take care`);
  expect(await words('/read/rain/zh.md')).toContain('\n\n**雨**\n\n下雨了\n\n');
  expect((await get('/read/rain/fr.md')).status).toBe(404);
  expect((await get('/read/none.md')).status).toBe(404);
});

test('the same address gives a browser the page and an agent the Markdown, whoever came first', async () => {
  for (const path of ['/read/rain', '/read']) {
    for (const accept of [BROWSER, AGENT, BROWSER, undefined, AGENT, 'text/markdown']) {
      const answer = await get(path, accept);
      expect(answer.headers.get('content-type')).toStartWith(accept?.startsWith('text/markdown') ? 'text/markdown' : 'text/html');
      // Without it a cache in front would give one of them what is for the other.
      expect(answer.headers.get('vary')).toContain('Accept,');
    }
  }
  const { headers } = await get('/read/rain', AGENT);
  const again = await fetch(`${origin}/read/rain`, { headers: { accept: AGENT, 'if-none-match': headers.get('etag')! } });
  expect([again.status, again.headers.get('vary')]).toEqual([304, 'Accept']);
  expect((await fetch(`${origin}/read/rain`, { headers: { accept: BROWSER, 'if-none-match': headers.get('etag')! } })).status).toBe(200);
});

test('a page says where its Markdown is, and a list names all that may be found', async () => {
  expect(await words('/read/rain')).toContain(`<link rel="alternate" type="text/markdown" href="${origin}/read/rain.md">`);
  expect(await words('/read/rain/zh')).toContain(`<link rel="alternate" type="text/markdown" href="${origin}/read/rain/zh.md">`);
  expect(await words('/read')).toContain(`<link rel="alternate" type="text/markdown" href="${origin}/read/llms.txt">`);
  apply('create', 'post-about', { title: 'About', slug: 'about', lang: 'en', visibility: 'page' });
  await out('post-about', 'Us.');
  apply('create', 'post-quiet', { title: 'Quiet', slug: 'quiet', lang: 'en', visibility: 'unlisted' });
  await out('post-quiet', 'Hush.');
  for (const path of ['/llms.txt', '/read/llms.txt']) {
    const list = await words(path);
    expect(list).toContain(`- [Rain](${origin}/read/rain.md): Wet`);
    expect(list).toContain(`## Pages\n\n- [About](${origin}/read/about.md)`);
    expect(list).not.toContain('Quiet');
  }
  expect((await get('/read/quiet.md')).headers.get('x-robots-tag')).toBe('noindex');
});

test('what changed is there at once, and an old address leads on', async () => {
  await out('post-other', 'Other words.');
  expect(await words('/read/other.md')).toContain('Other words.');
  apply('update', 'post-other', { slug: 'moved' });
  expect((await get('/read/moved.md')).status).toBe(404);
  await out('post-other');
  expect((await get('/read/other.md')).headers.get('location')).toBe(`${origin}/read/moved.md`);
  expect(await words('/read/rain.md')).toContain(`(${origin}/read/moved)`);
});

test('a site gets it when it asks, and a draft never', async () => {
  const ask = async (path: string) => (await fetch(`${origin}/api/site/${path}`, { headers: { authorization: 'Bearer secret' } })).json() as Promise<any>;
  expect((await ask('posts/rain')).post.texts.en).not.toHaveProperty('clean');
  expect((await ask('posts/rain?clean')).post.texts.en.clean).toStartWith('## 1 Why');
  expect((await ask('posts?clean')).posts.every((post: any) => Object.values(post.texts).every(({ clean }: any) => clean))).toBe(true);
  expect(await (await inkstone({ url: origin, key: 'secret' }).markdown('rain')).text()).toBe(await words('/read/rain.md'));
});

test('a block of one\'s own is said with what it is to feeds', async () => {
  const block = takeBlock(readFileSync(new URL('../demo/blocks/book.html', import.meta.url), 'utf8'))!;
  apply('create', 'block-book', { ...block }, 'block');
  await out('post-rain', '- one\n\n[!book title="Rain" by="Moss"]\n\n```conversation\nAda: Rain?\nme: Rain & *more*\n```\n\n```html raw\n<div class="x"><script>no()</script><p>Raw <a href="/a">link</a></p><img src="/a.png" alt="A"></div>\n```');
  const text = await words('/read/rain.md');
  expect(text).toContain('**Rain**');
  expect(text).toContain('**Ada**: Rain?\n\n**me**: Rain & *more*');
  expect(text).toContain('Raw [link](/a)\n\n![A](/a.png)');
  expect(text).not.toContain('no()');
});

test('one switch takes all of it away', async () => {
  apply('update', MAIN, { markdown: false }, 'space');
  for (const path of ['/read/rain.md', '/read/llms.txt', '/llms.txt']) expect((await get(path)).status).toBe(404);
  const page = await get('/read/rain', AGENT);
  expect(page.headers.get('content-type')).toStartWith('text/html');
  expect(await page.text()).not.toContain('text/markdown');
  expect((await inkstone({ url: origin, key: 'secret' }).markdown('rain')).status).toBe(404);
  apply('update', MAIN, { markdown: true }, 'space');
  expect((await get('/read/rain.md')).status).toBe(200);
});

test('markup becomes the blocks it is made of', () => {
  const said = (html: string) => app.texts.toCleanMarkdown(app.texts.fromJSON({ type: 'doc', content: [{ type: 'htmlBlock', attrs: { html } }] }), { instead: () => blocksIn(html) });
  expect(said('<h3>Head</h3> loose <b>bold <i>both</i></b><br>line<hr><ul><li>one<ul><li>two</li></ul></li><li><p>three</p></li></ul>')).toBe('### Head\n\nloose **bold *both***  \nline\n\n---\n\n- one\n  - two\n- three');
  expect(said('<a href="https://example.com/"><img src="a.png" alt="x"><div><b>Card</b> <small>of it</small></div></a>')).toBe('[Card of it](https://example.com/)');
  expect(said('<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table><blockquote><p>q</p></blockquote><pre><code>x\n  y</code></pre>')).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n\n> q\n\n```\nx\n  y\n```');
  expect(said('<a href="javascript:alert(1)">no</a><video><source src="a.mp4"></video><svg aria-label="Drops"><g></g></svg>')).toBe('no\n\n[Video](a.mp4)\n\nDrops');
});
