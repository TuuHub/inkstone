import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-pages-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('../src/server/config.ts');
const { openDatabase, start, Folder } = await import('../src/server/machine.ts');
const { bodyOf } = await import('../src/server/body.ts');
const { frontOf, frontTrouble, isPlace, pathOf, PROFILES, recognise, saysTheSame } = await import('../src/server/pages.ts');
const { cardStyles } = await import('../src/shared/blocks/cards.ts');
const { themed } = await import('../src/shared/blocks/theme.ts');

// --- A repository, as Gitea and GitHub answer for one ------------------------------------

const lies = new Map<string, string>();
const commits: { message: string; author: string }[] = [];
let tip = 1;
/** Runs once, between somebody's look and their commit. */
let meanwhile: (() => void) | null = null;
const shaOf = (text: string) => new Bun.CryptoHasher('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
const host: Bun.Server<undefined> = Bun.serve({ port: 0, async fetch(request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const key = request.headers.get('authorization')?.replace(/^token /u, '');
  if (key !== 'good' && key !== 'reader') return new Response('{}', { status: 401 });
  const path = decodeURIComponent(pathname.replace('/api/v1/repos/ada/blog', ''));
  if (path === '') return Response.json({ default_branch: 'main', html_url: `http://localhost:${host.port}/ada/blog`, permissions: { push: key === 'good' } });
  if (path.startsWith('/branches/')) return path === '/branches/main' ? Response.json({ commit: { id: String(tip) } }) : new Response('{}', { status: 404 });
  if (path === '/contents' && request.method === 'POST') {
    const { message, files } = await request.json() as { message: string; files: { operation: string; path: string; sha?: string; content?: string }[] };
    if (meanwhile) { meanwhile(); meanwhile = null; tip += 1; return new Response('{}', { status: 403 }); }
    for (const file of files) if ((lies.has(file.path) ? shaOf(lies.get(file.path)!) : undefined) !== file.sha) return new Response('{}', { status: 422 });
    for (const file of files) if (file.operation === 'delete') lies.delete(file.path); else lies.set(file.path, Buffer.from(file.content!, 'base64').toString());
    commits.push({ message, author: key });
    tip += 1;
    return Response.json({}, { status: 201 });
  }
  const wanted = path.replace(/^\/contents\/?/u, '');
  if (lies.has(wanted)) return Response.json({ sha: shaOf(lies.get(wanted)!) });
  const inside = [...lies.keys()].filter((one) => !wanted || one.startsWith(`${wanted}/`)).map((one) => one.slice(wanted ? wanted.length + 1 : 0));
  if (!inside.length) return new Response('{}', { status: 404 });
  return Response.json([...new Set(inside.map((one) => one.split('/')[0]!))].map((name) => ({ name, type: inside.includes(name) ? 'file' : 'dir', sha: '' })));
} });

const port = 4793;
const origin = `http://localhost:${port}`;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: origin, SITE_TOKEN: 'site' }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')), times: { every: 20, late: 200 } });
afterAll(() => { void server.stop(true); void host.stop(true); });
const { key: agent } = app.auth.addAgent('Pages', 'publish', null)! as { key: string };
const tool = async (name: string, args: object = {}) => {
  const answer = await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${agent}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json() as { result: { content: { text: string }[]; isError?: boolean } };
  return answer.result.isError ? { error: answer.result.content[0]!.text } : JSON.parse(answer.result.content[0]!.text);
};
const cookie = (await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { origin }, body: JSON.stringify({ code: new URL(app.auth.makeLink()).hash.slice(1) }) })).headers.get('set-cookie')!.split(';')[0]!;
const owner = (method: string, body?: object) => fetch(`${origin}/api/sites/default/outlet`, { method, headers: { cookie, origin }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (answer) => ({ status: answer.status, ...await answer.json() as Record<string, unknown> }));
const settled = async () => { for (let n = 0; n < 200 && (app.busy || app.store.list('release').some(({ state }) => state === 'sent')); n += 1) await Bun.sleep(10); };
const front = (path: string) => parse(lies.get(path)!.split('---\n')[1]!) as Record<string, unknown>;

// --- Pages -----------------------------------------------------------------------------------

test('Markdown is used only where any site reads the same in it', () => {
  expect(saysTheSame('A **bold** word', '<p>A <strong>bold</strong> word</p>')).toBe(true);
  expect(saysTheSame('**重点：**后面', '<p><strong>重点：</strong>后面</p>')).toBe(false);
  expect(saysTheSame('- one\n- two', '<ul><li><p>one</p></li><li><p>two</p></li></ul>')).toBe(true);
  expect(saysTheSame('a\nb', '<p>a<br>b</p>')).toBe(false);
  expect(saysTheSame('a  \nb', '<p>a<br>b</p>')).toBe(true);
  expect(saysTheSame('![x](https://a.b/c.png "said")', '<figure><img src="https://a.b/c.png" alt="x"><figcaption>said</figcaption></figure>')).toBe(false);
  expect(saysTheSame('See[^1]', '<p>See[^1]</p>')).toBe(true);
});

const body = (parts: { markdown: string | null; html: string }[], how: 'hugo' | 'hexo', styles = {}) => bodyOf({ styles, parts, release: 'r1' }, PROFILES[how]);

test('markup gets through each kind of site whole', () => {
  const block = { markdown: null, html: '<div><p>a</p>\n\n<pre>x\n\ny</pre></div>' };
  // An empty line would end it.
  expect(body([block], 'hexo')).toStartWith('<div><p>a</p>\n<pre>x&#10;\ny</pre></div>\n\n');
  expect(body([block], 'hugo')).toStartWith('{{< inkstone >}}\n<div><p>a</p>\n<pre>x&#10;\ny</pre></div>\n{{< /inkstone >}}\n\n');
  expect(body([{ markdown: null, html: '<svg></svg>' }], 'hexo')).toStartWith('<div><svg></svg></div>');
  expect(body([], 'hexo')).toBe('<div hidden data-inkstone-release="r1"></div>\n');
  // No text of theirs in summaries and search.
  const styled = body([block], 'hexo', { a: '.a::before{content:"\\201C {{x}}"}#b{}' });
  expect(styled).not.toContain('<style');
  expect(styled).not.toContain('{{');
  expect(decodeURIComponent(styled.match(/data:text\/css,([^"]*)"/u)![1]!)).toBe('.a::before{content:"\\201C {{x}}"}#b{}');
});

test('underline and highlight reach a site that lets no tags through its Markdown', () => {
  const said = { markdown: 'A <mark>bright</mark> day', html: '<p>A <mark>bright</mark> day</p>' };
  expect(body([said], 'hugo')).toStartWith('{{< inkstone >}}\n<p>A <mark>bright</mark> day</p>');
  expect(body([said], 'hexo')).toStartWith(said.markdown);
  // Emphasis that signs could not say stands in the Markdown as tags.
  expect(body([{ markdown: 'A“<strong>big</strong>”day', html: '<p>A“<strong>big</strong>”day</p>' }], 'hugo')).toStartWith('{{< inkstone >}}');
  expect(body([{ markdown: 'Write `<strong>`, **big**', html: '<p>Write <code>&lt;strong&gt;</code>, <strong>big</strong></p>' }], 'hugo')).toStartWith('Write `<strong>`, **big**');
  expect(body([{ markdown: 'Write `<mark>`', html: '<p>Write <code>&lt;mark&gt;</code></p>' }], 'hugo')).toStartWith('Write `<mark>`');
});

test('a text about Hugo is not carried out by Hugo', () => {
  const said = (markdown: string) => body([{ markdown, html: '<p>as html {{< x >}}</p>' }], 'hugo').split('\n\n')[0]!;
  expect(said('Write `{{< youtube 1 >}}` or {{% note %}}')).toBe('Write `{{</* youtube 1 */>}}` or {{%/* note */%}}');
  expect(said('{{ .Title }}')).toBe('{{ .Title }}');
  // Cannot be told apart: goes out as markup, which only has to be kept from opening one.
  for (const odd of ['only {{< open', '{{</* x */>}}']) expect(said(odd)).toBe('{{< inkstone >}}\n<p>as html {&#123;< x >}}</p>\n{{< /inkstone >}}');
});

test('footnotes are left to sites that know them, and links elsewhere', () => {
  const parts = [{ markdown: 'See[^1]', html: '<p>See[^1]</p>' }, { markdown: 'Plain', html: '<p>Plain</p>' }, { markdown: '[^1]: Why', html: '<p>[^1]: Why</p>' }];
  expect(body(parts, 'hugo')).toStartWith('See[^1]\n\nPlain\n\n[^1]: Why\n\n');
  const links = body(parts, 'hexo');
  expect(links).toStartWith('<p>See<sup><a href="#fn1" id="ref1">1</a></sup></p>\n\nPlain\n\n<ol class="notes"><li id="fn1">Why ');
  // One that Hugo would not get to read makes all of them links.
  expect(body([{ markdown: null, html: '<p>**重：**x[^1]</p>' }, ...parts], 'hugo')).not.toContain('[^1]');
});

test('the lines on top are filled in, and say nothing where there is nothing', () => {
  const values = { title: 'yes: "no"', slug: 'a', lang: 'en', date: new Date('2026-01-02T03:04:05Z'), updated: new Date('2026-01-02T03:04:05Z'), description: '', excerpt: 'on', tags: ['a, b', 'c'], authors: [], cover: '', cover_alt: '', cover_caption: '', share_image: '', canonical: '', featured: '', noindex: '', unlisted: '', list: '', comments: false, former: [], words: 3 };
  const text = frontOf('title: {title}\nsaid: {excerpt}\ndate: {date}\ntags: {tags}\nauthor: {authors}\nimages: [{cover}]\ncover: { image: {cover}, alt: {cover_alt} }\ncomments: {comments}\nurl: /blog/{slug}/\nlayout: post\n', values);
  expect(parse(text.split('---\n')[1]!)).toEqual({ title: 'yes: "no"', said: 'on', date: '2026-01-02T03:04:05Z', tags: ['a, b', 'c'], comments: false, url: '/blog/a/', layout: 'post' });
  // A word that older YAML takes for a switch is quoted.
  expect(text).toContain('said: "on"');
  expect(frontTrouble('title: {titel}')).toEqual({ blank: 'titel' });
  expect(frontTrouble('url: /{slug}/{year}')).toEqual({ blank: 'year' });
  expect(frontTrouble('a: [')).toHaveProperty('yaml');
  for (const { front: usual, place } of Object.values(PROFILES)) expect([frontTrouble(usual), isPlace(place)]).toEqual([null, true]);
});

test('a page lies where the site looks, and nowhere above it', () => {
  const at = (place: string, lang: string) => pathOf(place, { slug: 'x', lang, usual: 'zh', date: '2026-01-02T00:00:00Z' });
  expect([at('c/{slug}.{lang}.md', 'zh'), at('c/{slug}.{lang}.md', 'en'), at('c/{lang}/{slug}.md', 'zh'), at('_posts/{date}-{slug}-{lang}.md', 'en')]).toEqual(['c/x.md', 'c/x.en.md', 'c/zh/x.md', '_posts/2026-01-02-x-en.md']);
  for (const bad of ['../{slug}.md', '/a/{slug}.md', 'a/../{slug}.md', 'a//{slug}.md', '.github/workflows/{slug}.yml', 'a/post.md', '{slug}/{year}.md', 'a\\{slug}.md']) expect([bad, isPlace(bad)]).toEqual([bad, false]);
  expect(recognise(['hugo.toml', 'content', 'themes'])).toBe('hugo');
  // One with no posts in it yet: git keeps no empty folder.
  expect(recognise(['hugo.toml', 'themes'])).toBe('hugo');
  expect(recognise(['_config.yml', 'source', 'package.json'])).toBe('hexo');
  expect(recognise(['_config.yml', '_posts'])).toBe('other');
});

// --- Into the repository -------------------------------------------------------------------------

test('a repository is tried before it is taken, and known for what it is', async () => {
  const address = `localhost:${host.port}/ada/blog`;
  const web = `http://${address}`;
  expect(await owner('PUT', { address: web, key: 'bad' })).toMatchObject({ status: 400, field: 'key' });
  expect(await owner('PUT', { address: web, key: 'reader' })).toMatchObject({ status: 400, field: 'key' });
  expect(await owner('PUT', { address: `${web}s`, key: 'good' })).toMatchObject({ status: 400, field: 'address' });
  expect(await owner('PUT', { address: web, key: 'good', branch: 'nope' })).toMatchObject({ status: 400, field: 'branch' });
  expect(await owner('PUT', { address: web, key: 'good', place: '../{slug}.md' })).toMatchObject({ status: 400, field: 'place' });
  expect(await owner('PUT', { address: web, key: 'good', front: 'a: {b}' })).toMatchObject({ status: 400, field: 'front', error: 'There is no {b}' });
  expect(app.store.db.query('SELECT outlet FROM sites').all()).toEqual([]);
  lies.set('hugo.toml', '').set('content/blog/mine.md', 'by hand');
  expect(await owner('PUT', { address: web, key: 'good' })).toMatchObject({ status: 200, outlet: { address: web, branch: 'main', generator: 'hugo', place: 'content/blog/{slug}.{lang}.md' } });
  // The key is not told again, and changing something else does not ask for it.
  const again = await owner('PUT', { place: 'content/posts/{slug}.{lang}.md' });
  expect(again).toMatchObject({ outlet: { generator: 'hugo', place: 'content/posts/{slug}.{lang}.md' } });
  expect(JSON.stringify(again)).not.toContain('good');
  expect((await fetch(`${origin}/api/sites/default/outlet`, { method: 'PUT', body: '{}' })).status).toBe(401);
  expect((await tool('connect_site', { repository: 'http://127.0.0.1:9/a/b', repository_key: 'x' })).error).toContain('out on the web');
});

test('a post is a page there, moves with its address, and goes when it does', async () => {
  const { id } = await tool('create_post', { title: 'Summer', slug: 'summer', lang: 'en', markdown: 'Hi **there**\n\n```conversation\nme: hi\n```' });
  await tool('publish_post', { post: id });
  await settled();
  expect(commits.map(({ message }) => message)).toEqual(['Publish: Summer']);
  expect(lies.get('layouts/shortcodes/inkstone.html')).toBe('{{- .Inner | safeHTML -}}\n');
  const page = lies.get('content/posts/summer.md')!;
  expect(front('content/posts/summer.md')).toMatchObject({ title: 'Summer', slug: 'summer' });
  expect(page).toContain('\n\nHi **there**\n\n{{< inkstone >}}\n<div class="ink-block ink-conversation"');
  expect(page).toContain(`data-inkstone-release="${app.store.get('post', id)!.live!.release}"`);

  expect(front('content/posts/summer.md').images).toHaveLength(1);
  expect(front('content/posts/summer.md')).not.toHaveProperty('cover');

  // Somebody else commits at the same moment: both stay.
  meanwhile = () => { lies.set('content/posts/theirs.md', 'x'); };
  await tool('set_post', { post: id, slug: 'late-summer' });
  await tool('publish_post', { post: id });
  await settled();
  expect([...lies.keys()].sort()).toEqual(['content/blog/mine.md', 'content/posts/late-summer.md', 'content/posts/theirs.md', 'hugo.toml', 'layouts/shortcodes/inkstone.html']);

  // Unlisted has a place in Hugo.
  await tool('set_post', { post: id, visibility: 'unlisted' });
  await tool('publish_post', { post: id });
  await settled();
  expect(front('content/posts/late-summer.md')).toMatchObject({ build: { list: 'never' }, robotsNoIndex: true });

  // A page that has no address of its own lies among the posts, in no list. With one it lies where the site has its own.
  await tool('set_post', { post: id, visibility: 'page' });
  await tool('publish_post', { post: id });
  await settled();
  expect(front('content/posts/late-summer.md')).toMatchObject({ build: { list: 'never' } });
  expect(front('content/posts/late-summer.md')).not.toHaveProperty('robotsNoIndex');
  await tool('save_space', { space: 'default', pages: 'https://example.com/{slug}/' });
  expect(await owner('POST')).toMatchObject({ sent: 1, error: null });
  expect(lies.has('content/posts/late-summer.md')).toBe(false);
  expect(front('content/late-summer.md')).not.toHaveProperty('build');
  expect(await owner('PUT', { generator: 'hexo' })).toHaveProperty('outlet');
  expect(await owner('POST')).toMatchObject({ sent: 1, error: null });
  expect(lies.has('source/late-summer/index.md')).toBe(true);
  await owner('PUT', { generator: 'hugo' });
  await tool('save_space', { space: 'default', pages: '' });
  await tool('set_post', { post: id, visibility: 'unlisted' });
  await tool('publish_post', { post: id });
  await settled();

  // It has none in Hexo, and better no page than one in every list.
  expect(await owner('PUT', { generator: 'hexo' })).toMatchObject({ outlet: { place: 'source/_posts/{slug}-{lang}.md' } });
  expect(await owner('POST')).toMatchObject({ sent: 1, error: 'This site cannot keep a post out of its lists' });
  expect(lies.has('content/posts/late-summer.md')).toBe(false);
  await tool('set_post', { post: id, visibility: 'public' });
  await tool('publish_post', { post: id });
  await settled();
  expect(front('source/_posts/late-summer.md')).toMatchObject({ disableNunjucks: true, comments: true });
  const before = commits.length;
  expect(await owner('POST')).toMatchObject({ sent: 1, error: null });
  expect(commits).toHaveLength(before);

  // One that leads to it is brought along when it moves.
  const { id: other, link } = { ...await tool('create_post', { title: 'Autumn', slug: 'autumn', lang: 'en', markdown: 'x' }), link: `${origin}/p/${id}` } as { id: string; link: string };
  await tool('edit_post', { post: other, edits: [{ find: 'x', replace: `After [summer](${link})` }] });
  await tool('publish_post', { post: other });
  await settled();
  const autumn = 'source/_posts/autumn.md';
  expect(lies.get(autumn)).toContain('After [summer](');
  expect(lies.get(autumn)).toContain('/late-summer');
  await tool('set_post', { post: id, slug: 'last-summer' });
  await tool('publish_post', { post: id });
  await settled();
  expect(lies.get(autumn)).toContain('/last-summer');
  await tool('set_post', { post: id, slug: 'late-summer' });
  await tool('publish_post', { post: id });
  await tool('unpublish_post', { post: other });
  await settled();
  const later = commits.length;

  // What somebody changed there is theirs, also when the post goes.
  const page2 = lies.get('source/_posts/late-summer.md')!;
  lies.set('source/_posts/late-summer.md', 'their words');
  const said = 'Somebody else wrote source/_posts/late-summer.md: delete it there to have it from here';
  expect(await owner('POST')).toMatchObject({ sent: 1, error: said });
  await tool('unpublish_post', { post: id });
  await settled();
  expect(lies.get('source/_posts/late-summer.md')).toBe('their words');
  expect(commits).toHaveLength(later);
  // Deleted there, it is written again.
  lies.delete('source/_posts/late-summer.md');
  await tool('publish_post', { post: id });
  await settled();
  expect(lies.get('source/_posts/late-summer.md')).toContain(page2.split('---')[2]!.slice(0, 20));

  await tool('unpublish_post', { post: id });
  await settled();
  expect(commits.at(-1)!.message).toBe('Unpublish: Summer');
  expect([...lies.keys()].filter((path) => path.includes('summer'))).toEqual([]);
  expect(await owner('DELETE')).toMatchObject({ outlet: null });
});

test('GitHub is told of a commit piece by piece, and again when somebody was faster', async () => {
  const real = globalThis.fetch;
  const asked: [string, any][] = [];
  let [at, moves] = ['tip1', 0];
  globalThis.fetch = (async (input: string, { method = 'GET', body, headers }: RequestInit & { headers: Record<string, string> }) => {
    const path = String(input).replace('https://api.github.com/repos/ada/blog', '');
    expect(headers.Authorization).toBe('Bearer k');
    if (method !== 'GET') asked.push([`${method} ${path}`, JSON.parse(String(body))]);
    if (path === '') return Response.json({ default_branch: 'main', html_url: 'https://github.com/ada/blog', permissions: { push: true } });
    if (path === '/branches/new/look') return Response.json({ commit: { sha: at } });
    if (path.startsWith('/contents/')) return path.includes('old.md') ? Response.json({ sha: 'aaa' }) : path.includes('same.md') ? Response.json({ sha: shaOf('same') }) : new Response('{}', { status: 404 });
    if (path.startsWith('/git/commits/')) return Response.json({ tree: { sha: `tree of ${path.split('/').at(-1)}` } });
    if (path === '/git/refs/heads/new/look') { if (!moves) { moves = 1; at = 'tip2'; return new Response('{}', { status: 422 }); } return Response.json({}); }
    return Response.json({ sha: `${path} ${asked.length}` }, { status: 201 });
  }) as unknown as typeof fetch;
  try {
    const { commit, openRepo } = await import('../src/server/repos.ts');
    const repo = await openRepo({ address: 'github.com/ada/blog.git', branch: 'new/look', key: 'k' });
    asked.length = 0;
    expect(await commit(repo, new Map([['a/夏.md', 'x'], ['old.md', null], ['same.md', 'same'], ['never.md', null]]), 'Publish: x', new Map([['old.md', 'aaa']]))).toEqual([]);
    const pieces = [{ path: 'a/夏.md', mode: '100644', type: 'blob', content: 'x' }, { path: 'old.md', mode: '100644', type: 'blob', sha: null }];
    expect(asked).toEqual(['tip1', 'tip2'].flatMap((tip, index): [string, any][] => [
      ['POST /git/trees', { base_tree: `tree of ${tip}`, tree: pieces }],
      ['POST /git/commits', { message: 'Publish: x', tree: `/git/trees ${index * 3 + 1}`, parents: [tip] }],
      ['PATCH /git/refs/heads/new/look', { sha: `/git/commits ${index * 3 + 2}`, force: false }],
    ]));
    asked.length = 0;
    expect(await commit(repo, new Map([['same.md', 'same'], ['old.md', 'new']]), 'x', new Map())).toEqual(['old.md']);
    expect(asked).toEqual([]);
  } finally { globalThis.fetch = real; }
});

test('a text can be had in its order, each part with what it is', async () => {
  await tool('save_block', { file: '---\nblock: mark\nform: mark\nfields:\n  - { key: n, label: N, type: number }\n  - { key: all, label: All, type: list }\n  - { key: none, label: None, type: text }\n---\n<p>{{n}}</p>' });
  const { id } = await tool('create_post', { title: 'Parts', slug: 'parts', markdown: '## One\n\nText\n\n```conversation\nme: hi\n```\n\n- in a list\n\n> [!poem center=on] T\n> a\n\n[!mark n=4 all="a, b"]' });
  await tool('publish_post', { post: id });
  const read = async (query: string) => ((await (await fetch(`${origin}/api/site/posts/parts${query}`, { headers: { authorization: 'Bearer site' } })).json()) as { post: { lang: string; texts: Record<string, { html: string; styles?: Record<string, string>; parts?: { html: string; markdown: string | null; plain: string; module?: { name: string; fields: object } }[] }> } }).post;
  const { texts, lang } = await read('?parts');
  const { html, parts, styles } = texts[lang]!;
  expect(parts!.map(({ markdown }) => markdown)).toEqual(['## One', 'Text', null, '- in a list', null, null]);
  expect(parts!.map(({ module }) => module?.name)).toEqual([undefined, undefined, 'conversation', undefined, 'poem', 'mark']);
  expect(parts![4]!.module!.fields).toEqual({ title: 'T', center: true });
  expect(parts![5]!.module!.fields).toEqual({ n: 4, all: ['a', 'b'] });
  expect(parts![2]!.plain).toBe('<p><strong>me</strong>: hi</p>');
  expect(Object.entries(styles!).map(([, css]) => `<style>${css}</style>`).join('') + parts!.map((part) => part.html).join('')).toBe(html);
  expect((await read('')).texts[lang]).not.toHaveProperty('parts');

  // What Claude made is a block too, but none with styles or fields.
  const src = `${origin}/media/${'a'.repeat(32)}.html`;
  const made = await tool('create_post', { title: 'W', slug: 'w', markdown: `Hi\n\n:::widget {src="${src}" title="W"}\n:::` });
  await tool('publish_post', { post: made.id });
  const shown = Object.values(((await (await fetch(`${origin}/api/site/posts/w?parts`, { headers: { authorization: 'Bearer site' } })).json()) as any).post.texts)[0] as any;
  expect(Object.keys(shown.styles)).toEqual(['cards']);
  expect(shown.parts).toHaveLength(2);
  expect(shown.parts[1]).toMatchObject({ markdown: null, html: expect.stringMatching(/^<figure[^>]*>.*<iframe data-widget=.*height:/u), plain: expect.stringContaining('<a href=') });
});

test('what a site says of its look reaches every block, and nothing is missing where it says nothing', () => {
  expect(themed('a{color:var(--ink-soft);border-radius:var( --ink-radius )}')).toBe('a{color:var(--ink-soft,color-mix(in srgb,currentColor 65%,transparent));border-radius:var(--ink-radius,12px)}');
  expect(themed('a{color:var(--ink-soft, red);b:var(--mine);c:var(--ink-unknown)}')).toBe('a{color:var(--ink-soft, red);b:var(--mine);c:var(--ink-unknown)}');
  expect(themed('var(--ink-on-accent)')).toContain('from var(--ink-accent,currentColor)');
  expect(cardStyles('<div class="kg-callout-card">')).toContain('var(--ink-fill,color-mix(');
});
