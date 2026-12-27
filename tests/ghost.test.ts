import { afterAll, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-ghost-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { BROUGHT } = await import('#core/shared/words.ts');
const { ghostBody, isGhosts } = await import('#core/server/ghost.ts');
const { blockOf, formOf, gather } = await import('#core/server/returns.ts');

// --- Ghost, as far as its Admin API goes ---------------------------------------------------

interface Lexical { type: string; children?: Lexical[]; text?: string; format?: number | string; [more: string]: unknown }
interface Entry { id: string; slug: string; title: string; status: string; updated_at: string; published_at: string | null; url: string; lexical: string; [more: string]: unknown }
const KEY = { id: 'a'.repeat(24), secret: 'b'.repeat(64) };
const there = { posts: new Map<string, Entry>(), pages: new Map<string, Entry>() };
const uploads: string[] = [];
let clock = Date.parse('2026-01-01T00:00:00.000Z');
let made = 0;
const signed = (header: string | null) => {
  const [head, body, mark] = (header ?? '').replace(/^Ghost /u, '').split('.');
  if (!mark) return false;
  const { kid } = JSON.parse(Buffer.from(head!, 'base64url').toString()) as { kid: string };
  const { aud, exp, iat } = JSON.parse(Buffer.from(body!, 'base64url').toString()) as { aud: string; exp: number; iat: number };
  return kid === KEY.id && aud === '/admin/' && exp - iat <= 300 && createHmac('sha256', Buffer.from(KEY.secret, 'hex')).update(`${head}.${body}`).digest('base64url') === mark;
};
/** What its converter makes of HTML, as far as these texts go. */
const lexicalOf = (html: string) => JSON.stringify({ root: { children: [...html.matchAll(/<!--kg-card-begin: html-->\n([\s\S]*?)\n<!--kg-card-end: html-->|<(p|h2)[^>]*>([\s\S]*?)<\/\2>|<figure class="kg-card kg-image-card[\s\S]*?<\/figure>/gu)].map(([whole, card, tag, words = '']): Lexical => (
  card !== undefined ? { type: 'html', version: 1, html: card }
    : tag ? { type: tag === 'p' ? 'paragraph' : 'extended-heading', ...(tag === 'p' ? {} : { tag }), children: words.split(/<strong>([^<]*)<\/strong>/u).flatMap((text, index) => (text ? [{ type: 'extended-text', text, format: index % 2 } as Lexical] : [])) }
      : { type: 'image', src: whole.match(/ src="([^"]*)"/u)![1], alt: whole.match(/ alt="([^"]*)"/u)?.[1] ?? '', caption: '' })) } });
const refused = (status: number, message: string) => Response.json({ errors: [{ message }] }, { status });
const host: Bun.Server<undefined> = Bun.serve({ port: 0, async fetch(request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const web = `http://localhost:${host.port}`;
  if (pathname === '/ghost/api/admin/site/') return Response.json({ site: { title: 'Ada', url: `${web}/`, version: '6.85' } });
  const [, kind, ...path] = pathname.match(/^\/ghost\/api\/admin\/(posts|pages|images)\/(?:(slug|upload|[0-9a-f]{24})\/)?(?:([\w-]+)\/)?$/u) ?? [];
  if (!kind) {
    const post = [...there.posts.values(), ...there.pages.values()].find(({ slug, status }) => status === 'published' && pathname === `/${slug}/`);
    return post ? new Response(post.visibility === 'public' ? String(post.html) : String(post.html).split('<!--members-only-->')[0]) : new Response('', { status: 404 });
  }
  if (!signed(request.headers.get('authorization'))) return refused(401, 'Invalid token');
  if (kind === 'images') {
    const file = (await request.formData()).get('file') as File;
    if (file.name.endsWith('.gif')) return refused(415, 'Please select a valid image.');
    uploads.push(file.name);
    return Response.json({ images: [{ url: `${web}/content/images/${file.name}` }] }, { status: 201 });
  }
  const all = there[kind as 'posts' | 'pages'];
  const [at, slug] = path;
  const found = at === 'slug' ? [...all.values()].find((one) => one.slug === slug) : at ? all.get(at) : undefined;
  const sent = request.method === 'GET' ? null : (await request.json() as Record<string, (Partial<Entry> & { html?: string })[]>)[kind]![0]!;
  if (at && !found) return refused(404, 'Post not found.');
  if (!sent) return Response.json({ [kind]: found ? [found] : [...all.values()] });
  if (found && sent.updated_at !== found.updated_at) return refused(409, 'Saving failed! Someone else is editing this post.');
  const { html, ...fields } = sent;
  const id = found?.id ?? (made += 1).toString(16).padStart(24, '0');
  let free = fields.slug ?? found?.slug ?? '';
  while ([...there.posts.values(), ...there.pages.values()].some((one) => one.id !== id && one.slug === free)) free = `${free}-2`;
  const entry: Entry = { title: '', status: 'draft', lexical: '', published_at: found?.published_at ?? new Date(clock).toISOString(), ...found, ...fields, ...(html === undefined ? {} : { lexical: lexicalOf(html), html }), id, slug: free, url: `${web}/${free}/`, updated_at: new Date(clock += 1000).toISOString() };
  all.set(id, entry);
  return Response.json({ [kind]: [entry] }, { status: found ? 200 : 201 });
} });
const web = `http://localhost:${host.port}`;
const bySlug = (slug: string) => [...there.posts.values()].find((one) => one.slug === slug);
/** Somebody at work in Ghost itself. */
const change = (entry: Entry, fields: Partial<Entry>) => { there.posts.set(entry.id, { ...entry, ...fields, updated_at: new Date(clock += 1000).toISOString() }); };

const port = 4790;
const origin = `http://localhost:${port}`;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: origin }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')), times: { every: 20, late: 200 } });
afterAll(() => { void server.stop(true); void host.stop(true); });
const { key: agent } = app.auth.addAgent('Ghost', 'publish', null)! as { key: string };
const tool = async (name: string, args: object = {}) => {
  const answer = await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${agent}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json() as { result: { content: { text: string }[]; isError?: boolean } };
  return answer.result.isError ? { error: answer.result.content[0]!.text } : JSON.parse(answer.result.content[0]!.text);
};
const cookie = (await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { origin }, body: JSON.stringify({ code: new URL(app.auth.makeLink()).hash.slice(1) }) })).headers.get('set-cookie')!.split(';')[0]!;
const owner = (method: string, path: string, body?: object) => fetch(`${origin}/api/${path}`, { method, headers: { cookie, origin }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async (answer) => ({ status: answer.status, ...await answer.json() as Record<string, unknown> }));
const outlet = (method: string, body?: object) => owner(method, 'sites/default/outlet', body);
/** How the last one went. */
const settled = async (post: string) => {
  for (let n = 0; n < 200 && (app.busy || app.store.list('release').some(({ state }) => state === 'sent')); n += 1) await Bun.sleep(10);
  const { id, state, error } = app.store.by('release', 'post', post).toSorted((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1)!;
  return { id, state, error };
};
const publish = async (post: string) => { await owner('POST', `posts/${post}/publish`, {}); return settled(post); };
const key = `${KEY.id}:${KEY.secret}`;
const CHANGED = 'It was changed in Ghost. Try again to replace that with this';
const TAKEN = 'Ghost has another post at this address. Try again to replace it with this';

// --- The body --------------------------------------------------------------------------------

test('what Ghost has a shape for goes in as that, and the rest whole', () => {
  const none = new Set<string>();
  for (const html of ['<p>A <strong>bold</strong> <a href="/x">day</a></p>', '<ul><li><p>one</p><ul><li><p>in it</p></li></ul></li></ul>', '<blockquote><p>said</p></blockquote>', '<figure class="kg-card kg-image-card"><img src="a.png" alt=""></figure>']) expect(isGhosts(html, none)).toBe(true);
  for (const html of ['<p>A <mark>bright</mark> day</p>', '<p><math><mi>x</mi></math></p>', '<p style="text-align:center">middle</p>', '<blockquote><p>one</p><p>two</p></blockquote>', '<ul><li><p>one</p><p>more</p></li></ul>', '<table><tr><td>1</td></tr></table>', '<details><summary>a</summary></details>']) expect(isGhosts(html, none)).toBe(false);
  const file = (size: string) => `<div class="kg-card kg-file-card"><span class="kg-file-card-filesize">${size}</span></div>`;
  expect(isGhosts(file('PDF · 2.1 KB'), none)).toBe(true);
  expect(isGhosts(file('PDF'), none)).toBe(false);
  // Ghost gives headings ids of its own.
  expect(isGhosts('<h2 id="rain">Rain</h2>', none)).toBe(true);
  expect(isGhosts('<h2 id="rain">Rain</h2>', new Set(['rain']))).toBe(false);
});

test('a text keeps its order, its notes and the mark of its release', () => {
  const parts = ['<p>See[^1]</p>', '<p> </p>', '<p>A <mark>bright</mark> day</p>', '', '<p>[^1]: Why</p>'].map((html) => ({ html, markdown: null, plain: '' }));
  const body = ghostBody({ styles: { a: '.a{color:red}' }, parts, release: 'r1' });
  expect(body.indexOf('data:text/css')).toBeLessThan(body.indexOf('See<sup>'));
  expect(body).toContain('<!--kg-card-begin: html-->\n<p>A <mark>bright</mark> day</p>\n<!--kg-card-end: html-->');
  expect(body).toContain('<ol class="notes"><li id="fn1">Why');
  expect(body).not.toContain('[^1]');
  expect(body).toEndWith('<!--kg-card-begin: html-->\n<div hidden data-inkstone-release="r1"></div>\n<!--kg-card-end: html-->');
  // Nothing in a text ends the card it is in.
  expect(ghostBody({ styles: {}, parts: [{ html: '<div>a<!--kg-card-end: html-->b</div>', markdown: null, plain: '' }], release: 'r1' })).toContain('<div>ab</div>');
});

test('what stands there is a block here again, where there is one', () => {
  const block = (node: Lexical) => blockOf(node, (address) => address.replace('https://ghost.example', ''));
  const text = (words: string, format = 0): Lexical => ({ type: 'extended-text', text: words, format });
  expect(block({ type: 'paragraph', format: 'center', children: [text('a', 3), { type: 'linebreak' }, { type: 'link', url: 'https://ghost.example/b', children: [text('b')] }] })).toEqual({
    type: 'paragraph', attrs: { align: 'center' }, content: [{ type: 'text', text: 'a', marks: [{ type: 'bold' }, { type: 'italic' }] }, { type: 'hardBreak' }, { type: 'text', text: 'b', marks: [{ type: 'link', attrs: { href: '/b' } }] }],
  });
  const point = (...children: Lexical[]): Lexical => ({ type: 'listitem', children });
  expect(block({ type: 'list', listType: 'bullet', children: [point(text('one')), point({ type: 'list', listType: 'number', start: 3, children: [point(text('in it'))] })] })).toMatchObject({
    type: 'bulletList', content: [{ content: [{ type: 'paragraph' }, { type: 'orderedList', attrs: { start: 3 } }] }],
  });
  expect(block({ type: 'image', src: 'https://ghost.example/a.png', alt: 'A', cardWidth: 'wide', caption: '<span style="white-space: pre-wrap;">Said &amp; </span><b><strong style="x">done</strong></b>' })).toMatchObject({
    type: 'figure', attrs: { src: '/a.png', alt: 'A', width: 'wide' }, content: [{ text: 'Said & ' }, { text: 'done', marks: [{ type: 'bold' }] }],
  });
  expect(block({ type: 'product' })).toBe(null);
  expect(block({ type: 'paragraph', children: [{ type: 'at-link' }] })).toBe(null);
});

test('a part that nobody touched keeps the words it was written in', () => {
  const nodes: Lexical[] = ['a', 'b', 'c'].map((html) => ({ type: 'html', html }));
  const sent = nodes.map((node) => ({ form: formOf(node), blocks: [`:::${String(node.html)}`] }));
  const blocks = (now: Lexical[]) => { const { now: all, whole } = gather(sent, now, (node) => (node.type === 'paragraph' ? 'new' : node.type === 'html' ? 'as html' : null)); return [all.flatMap((one) => one.blocks), whole]; };
  expect(blocks(nodes)).toEqual([[':::a', ':::b', ':::c'], true]);
  expect(blocks([nodes[0]!, { type: 'paragraph' }, nodes[1]!, nodes[2]!])).toEqual([[':::a', 'new', ':::b', ':::c'], true]);
  expect(blocks([nodes[2]!])).toEqual([[':::c'], true]);
  // One changed as HTML is no block here any more, so the one here stays.
  expect(blocks([nodes[0]!, { type: 'html', html: 'b!' }, nodes[2]!])).toEqual([[':::a', ':::b', ':::c'], false]);
  expect(blocks([nodes[0]!, { type: 'product' }, { type: 'paragraph' }, nodes[2]!])).toEqual([[':::a', ':::b', 'new', ':::c'], false]);
});

// --- A site that Ghost runs -----------------------------------------------------------------------

test('Ghost is tried before it is taken, and says where its posts are', async () => {
  expect(await outlet('PUT', { host: 'ghost', address: web, key: 'nonsense' })).toMatchObject({ status: 400, field: 'key' });
  expect(await outlet('PUT', { address: web, key: `${KEY.id}:${'c'.repeat(64)}` })).toMatchObject({ status: 400, field: 'key', error: 'Ghost does not take this key' });
  expect(await outlet('PUT', { address: `${web}/elsewhere`, key })).toMatchObject({ status: 400, field: 'address', error: 'There is no Ghost at this address' });
  expect(app.store.db.query('SELECT outlet FROM sites').all()).toEqual([]);
  // The address of its admin will do.
  const now = await outlet('PUT', { address: `${web}/ghost/#/settings`, key });
  expect(now).toMatchObject({ status: 200, ghost: web, outlet: null });
  expect(JSON.stringify(now)).not.toContain(KEY.secret);
  expect(app.store.get('space', 'default')).toMatchObject({ address: `${web}/{slug}/`, translation: `${web}/{slug}-{lang}/`, pages: `${web}/{slug}/` });
  // Without the key, only for the same one.
  expect(await outlet('PUT', { host: 'ghost', address: web })).toMatchObject({ status: 200 });
  expect(await outlet('PUT', { host: 'ghost', address: `http://127.0.0.1:${host.port}` })).toMatchObject({ status: 400, field: 'key' });
});

const { id } = await tool('create_post', { title: 'Rain', slug: 'rain', markdown: 'It **rains**.\n\nA ==bright== day.' });

test('a post is one there, is seen live, and is a draft again when it is taken back', async () => {
  expect(await publish(id)).toMatchObject({ state: 'live' });
  const post = bySlug('rain')!;
  expect(post).toMatchObject({ title: 'Rain', status: 'published' });
  expect(post.html).toContain('<p>It <strong>rains</strong>.</p>');
  // Nobody is sent a letter.
  expect(JSON.stringify(post)).not.toMatch(/newsletter|email/u);
  await tool('set_post', { post: id, title: 'More rain', slug: 'more-rain' });
  expect(await publish(id)).toMatchObject({ state: 'live' });
  expect(there.posts.size).toBe(1);
  expect(there.posts.get(post.id)).toMatchObject({ title: 'More rain', slug: 'more-rain' });
  await owner('POST', `posts/${id}/unpublish`, {});
  expect(await settled(id)).toMatchObject({ state: 'live' });
  expect(there.posts.get(post.id)!.status).toBe('draft');
  expect(await publish(id)).toMatchObject({ state: 'live' });
  expect(there.posts.get(post.id)!.status).toBe('published');
});

/** The nodes of a text there, changed by hand. */
const edit = (slug: string, by: (nodes: Lexical[]) => Lexical[]) => {
  const entry = bySlug(slug)!;
  change(entry, { lexical: JSON.stringify({ root: { children: by((JSON.parse(entry.lexical) as { root: { children: Lexical[] } }).root.children) } }) });
};
const said = (text: string, format = 0): Lexical => ({ type: 'extended-text', text, format, detail: 0, mode: 'normal', style: '' });
const read = async (post: string) => (await tool('read_post', { post })).markdown as string;
const look = async () => { app.outlets.look(0); for (let n = 0; n < 200 && app.busy; n += 1) await Bun.sleep(5); };

test('what was changed there comes into the text here, and goes out with it', async () => {
  await tool('edit_post', { post: id, markdown: 'It **rains**.\n\nA ==bright== day.\n\n## Then\n\nThe last.' });
  expect(await publish(id)).toMatchObject({ state: 'live' });
  await look();
  const before = await read(id);
  // Opened and saved there, with nothing done to it.
  edit('more-rain', (nodes) => nodes.map((node) => ({ ...node, direction: 'ltr' })));
  await look();
  expect(await read(id)).toBe(before);
  expect(await outlet('POST')).toMatchObject({ error: null });

  edit('more-rain', (nodes) => nodes.flatMap((node) => (node.type === 'paragraph' && JSON.stringify(node).includes('rains')
    ? [{ ...node, children: [said('It '), said('pours', 2), { type: 'link', url: 'https://example.com/', children: [said(' there')] }] }, { type: 'extended-quote', children: [said('One more *line*')] }] : [node])));
  change(bySlug('more-rain')!, { title: 'Rain in Ghost' });
  // Meanwhile somebody writes at the end of it here.
  await tool('edit_post', { post: id, edits: [{ find: 'The last.', replace: 'The very last.' }] });
  await look();
  const now = await read(id);
  expect(now).toBe(before.replace('It **rains**.', 'It *pours* [there](https://example.com/)\n\n> One more \\*line\\*').replace('The last.', 'The very last.'));
  expect(app.store.get('post', id)).toMatchObject({ title: 'Rain in Ghost', unread: { by: ['Ghost'] } });
  // Once is enough.
  await look();
  expect(await read(id)).toBe(now);
  change(bySlug('more-rain')!, { title: 'More rain in Ghost' });
  await look();
  expect(app.store.get('post', id)).toMatchObject({ title: 'More rain in Ghost' });
  expect(await publish(id)).toMatchObject({ state: 'live' });
  expect(bySlug('more-rain')!.html).toContain('very last');
  expect(bySlug('more-rain')!.html).toContain('<em>pours</em>');
});

test('a post is looked at before it is written over, and what was sent earlier does not undo what came back', async () => {
  edit('more-rain', (nodes) => nodes.map((node) => (JSON.stringify(node).includes('very last') ? { ...node, children: [said('Written there.')] } : node)));
  const told = await publish(id);
  expect(told).toMatchObject({ state: 'failed', error: BROUGHT });
  expect(await read(id)).toContain('Written there.');
  await owner('POST', `releases/${told.id}/retry`);
  expect(await settled(id)).toMatchObject({ state: 'failed', error: BROUGHT });
  expect(await publish(id)).toMatchObject({ state: 'live' });
  expect(bySlug('more-rain')!.html).toContain('Written there.');
});

test('where both changed the same block, the one here stays and the other is laid beside it', async () => {
  edit('more-rain', (nodes) => nodes.map((node) => (JSON.stringify(node).includes('Written there') ? { ...node, children: [said('Theirs.')] } : node)));
  await tool('edit_post', { post: id, edits: [{ find: 'Written there.', replace: 'Mine.' }] });
  await look();
  expect(await read(id)).toContain('Mine.');
  expect(app.store.by('remark', 'post', id).filter(({ by, edit: wanted }) => by === 'Ghost' && wanted)).toHaveLength(1);
  expect(await publish(id)).toMatchObject({ state: 'live' });
});

test('a stop while a post is on its way does not keep it from getting there', async () => {
  const noted = () => app.store.db.query<Record<string, string>, [string]>('SELECT * FROM ghosted WHERE post = ?').get(id)!;
  const before = { row: noted(), entry: bySlug('more-rain')! };
  await tool('edit_post', { post: id, markdown: `${await read(id)}\n\nOn its way.` });
  const { id: release } = await publish(id);
  const now = await read(id);
  /** As it stood when the server stopped. */
  const stop = () => {
    app.store.db.query(`UPDATE ghosted SET ${Object.keys(before.row).map((name) => `${name} = ?`).join(', ')} WHERE post = ?`).run(...Object.values(before.row), id);
    app.store.set('release', release, { state: 'sent', told: false } as Record<string, unknown>);
  };
  // It had got there, and nobody noted it: that is no change somebody made in Ghost.
  stop();
  await look();
  expect(await read(id)).toBe(now);
  app.releases.resume();
  expect(await settled(id)).toMatchObject({ id: release, state: 'live', error: null });
  expect(noted().print).not.toBe(before.row.print);
  // It had not.
  stop();
  there.posts.set(before.entry.id, before.entry);
  app.releases.resume();
  expect(await settled(id)).toMatchObject({ id: release, state: 'live', error: null });
  expect(bySlug('more-rain')!.html).toContain('On its way.');
  // One that was told of already is only looked for.
  const { updated_at: at } = bySlug('more-rain')!;
  app.store.set('release', release, { state: 'sent' });
  app.releases.resume();
  expect(await settled(id)).toMatchObject({ state: 'live' });
  expect(bySlug('more-rain')!.updated_at).toBe(at);
});

test('what has no place here stays there until somebody has heard of it', async () => {
  change(bySlug('more-rain')!, { feature_image: 'https://example.com/other.jpg' });
  // Sending all of them is not asking for this one.
  for (let n = 0; n < 2; n += 1) expect(await outlet('POST')).toMatchObject({ error: CHANGED });
  const told = await publish(id);
  expect(told).toMatchObject({ state: 'failed', error: CHANGED });
  // It was changed once more in between, which nobody has heard of.
  change(bySlug('more-rain')!, { feature_image: 'https://example.com/another.jpg' });
  await owner('POST', `releases/${told.id}/retry`);
  expect(await settled(id)).toMatchObject({ state: 'failed', error: CHANGED });
  expect(bySlug('more-rain')!.feature_image).toBe('https://example.com/another.jpg');
  await owner('POST', `releases/${told.id}/retry`);
  expect(await settled(id)).toMatchObject({ state: 'live' });
  expect(bySlug('more-rain')!.feature_image).toBe(null);
  expect(await outlet('POST')).toMatchObject({ status: 200, sent: 1, error: null } as object);
});

test('a post that was there before is not written over, nor taken back', async () => {
  const theirs: Entry = { id: 'f'.repeat(24), slug: 'snow', title: 'Theirs', status: 'published', updated_at: new Date(clock).toISOString(), published_at: null, url: `${web}/snow/`, lexical: 'theirs' };
  there.posts.set(theirs.id, theirs);
  const { id: snow } = await tool('create_post', { title: 'Snow', slug: 'snow', markdown: 'It snows.' });
  expect(await publish(snow)).toMatchObject({ state: 'failed', error: TAKEN });
  await owner('POST', `posts/${snow}/unpublish`, {});
  await settled(snow);
  expect(bySlug('snow')).toMatchObject({ title: 'Theirs', status: 'published' });
  expect(await publish(snow)).toMatchObject({ state: 'live' });
  expect(there.posts.get(theirs.id)!.title).toBe('Snow');
});

test('one that was deleted there comes back only when it is asked for', async () => {
  there.posts.delete(bySlug('snow')!.id);
  expect(await outlet('POST')).toMatchObject({ error: CHANGED });
  expect(bySlug('snow')).toBeUndefined();
  const { id: snow } = app.store.list('post').find(({ slug }) => slug === 'snow')!;
  expect(await publish(snow)).toMatchObject({ state: 'live' });
  expect(bySlug('snow')!.title).toBe('Snow');
});

test('a paywall goes over whole with who may read on, and a tier chosen there stays', async () => {
  const { id: walled } = await tool('create_post', { title: 'Walled', slug: 'walled', markdown: 'Free.\n\n<!--members-only-->\n\nPaid.' });
  expect(await publish(walled)).toMatchObject({ state: 'live' });
  expect(bySlug('walled')).toMatchObject({ visibility: 'paid' });
  expect(bySlug('walled')!.html).toMatch(/<!--members-only-->\s*<p>Paid\.<\/p>$/u);
  // Inkstone sees the page as somebody who has not paid, and has to find its mark there.
  expect(String(bySlug('walled')!.html).split('<!--members-only-->')[0]).toMatch(/^<p>Free\.<\/p>[\s\S]*data-inkstone-release/u);
  change(bySlug('walled')!, { visibility: 'tiers' });
  await tool('edit_post', { post: walled, edits: [{ find: 'Paid.', replace: 'All paid.' }] });
  expect(await publish(walled)).toMatchObject({ state: 'live' });
  expect(bySlug('walled')).toMatchObject({ visibility: 'tiers' });
  await tool('set_post', { post: walled, paywall: 'members' });
  expect(await publish(walled)).toMatchObject({ state: 'live' });
  expect(bySlug('walled')).toMatchObject({ visibility: 'members' });
  await tool('edit_post', { post: walled, markdown: 'Free.' });
  expect(await publish(walled)).toMatchObject({ state: 'live' });
  expect(bySlug('walled')).toMatchObject({ visibility: 'public' });
  // One that was never gated from here is left as somebody set it there.
  change(bySlug('walled')!, { visibility: 'members' });
  await tool('edit_post', { post: walled, markdown: 'Free again.' });
  expect(await publish(walled)).toMatchObject({ state: 'live' });
  expect(bySlug('walled')).toMatchObject({ visibility: 'members' });
});

test('pictures go along, and one that Ghost does not take is read from here', async () => {
  const media = async (name: string, type: string, bytes: Buffer<ArrayBuffer>) => (await (await fetch(`${origin}/api/media`, { method: 'POST', headers: { cookie, origin, 'Content-Type': type, 'X-Name': name }, body: bytes })).json() as { url: string }).url;
  const png = await media('a.png', 'image/png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  const gif = await media('b.gif', 'image/gif', Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
  const { id: shown } = await tool('create_post', { title: 'Shown', slug: 'shown', markdown: `![one](${png})\n\n![two](${gif})\n\n![three](${png})` });
  expect(await publish(shown)).toMatchObject({ state: 'live' });
  const html = String(bySlug('shown')!.html);
  expect(html.split(`${web}/content/images/`)).toHaveLength(3);
  expect(html).toContain(`${origin}/media/`);
  await tool('set_post', { post: shown, title: 'Shown again' });
  await publish(shown);
  // Once is enough.
  expect(uploads).toHaveLength(1);
});

test('a hidden post is on no list, and a page is a page', async () => {
  await tool('set_post', { post: id, visibility: 'unlisted' });
  expect(await publish(id)).toMatchObject({ state: 'failed', error: 'This site cannot hide posts from its lists' });
  expect(bySlug('more-rain')!.status).toBe('draft');
  const { id: about } = await tool('create_post', { title: 'About', slug: 'about', visibility: 'page', markdown: 'Me.' });
  expect(await publish(about)).toMatchObject({ state: 'live' });
  expect([...there.pages.values()].map(({ slug }) => slug)).toEqual(['about']);
});

test('an agent connects it with the same two things, and lets go of it', async () => {
  expect(await tool('list_spaces')).toMatchObject({ spaces: [{ ghost: web, repository: null }] });
  expect(await outlet('DELETE')).toMatchObject({ ghost: null, outlet: null });
  expect(app.store.db.query('SELECT * FROM ghosted').all()).toEqual([]);
  expect(bySlug('snow')!.status).toBe('published');
});
