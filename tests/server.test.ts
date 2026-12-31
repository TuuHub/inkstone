import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { createHmac } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
process.env.DATA_DIR = folder;
writeFileSync(join(folder, 'config.json'), JSON.stringify({
  directives: { video: { kind: 'block', attributes: { id: { required: true }, start: {} } } },
  code: { chat: { label: 'Chat', about: 'One line per message.', start: 'me: hi' } },
}));

// The page as it is before a build, so that the tests need none and one may run beside them.
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { Backups } = await import('#core/server/backup.ts');
const { openDatabase, readConfig, start } = await import('#core/server/machine.ts');
const { hasNews, SETTINGS } = await import('#core/shared/model.ts');
const { BLOCKS, BODY, readBody, writeBody } = await import('#core/shared/protocol.ts');
type FromServer = import('#core/shared/protocol.ts').FromServer;

const hooks: { path: string; body: string; signature: string | null }[] = [];
let hookStatus = 200;
let shows: (piece: { html: string; lang: string }) => Response = () => new Response(null, { status: 404 });
/** An address where an agent waits to be told. */
const ears: { url: string; headers: Record<string, string>; body: string }[] = [];
let ear = (_url: string, body: string) => ({ status: 200, text: body });
const photosAsked: string[] = [];
let photosStatus = 200;
const site = Bun.serve({ port: 0, async fetch(request): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  if (pathname.startsWith('/unsplash/')) {
    photosAsked.push(`${pathname.slice(10)}${search}`);
    if (request.headers.get('authorization') !== 'Client-ID photo-key' || photosStatus !== 200) return new Response(null, { status: photosStatus === 200 ? 401 : photosStatus });
    if (pathname.endsWith('/download')) return Response.json({ url: '' });
    const photo = { width: 6000, height: 4000, color: '#26404d', alt_description: 'waves "at" dusk', description: null, urls: { raw: 'https://images.unsplash.com/photo-1?ixid=M3w&ixlib=rb-4.1.0' }, links: { download_location: `http://localhost:${site.port}/unsplash/photos/one/download?ixid=M3w` }, user: { name: 'Ada (Sea)', links: { html: 'https://unsplash.com/@ada' } } };
    return Response.json(pathname.includes('/search/') ? { results: [photo], total_pages: 3 } : [photo]);
  }
  if (new URL(request.url).pathname === '/preview') return request.headers.get('authorization') === 'Bearer secret' ? shows(await request.json() as { html: string; lang: string }) : new Response(null, { status: 401 });
  hooks.push({ path: pathname, body: await request.text(), signature: request.headers.get('x-inkstone-signature') });
  return new Response(null, { status: hookStatus });
} });

const port = 4789;
const origin = `http://localhost:${port}`;
const config = JSON.parse(readFileSync(join(folder, 'config.json'), 'utf8')) as object;
writeFileSync(join(folder, 'config.json'), JSON.stringify({ ...config, preview: `http://localhost:${site.port}/preview` }));
const { app, server } = start(
  readConfig({ PORT: String(port), ORIGIN: origin, SITE_HOOK: `http://localhost:${site.port}/hook`, SITE_TOKEN: 'secret', UNSPLASH_ACCESS_KEY: 'photo-key', UNSPLASH_ADDRESS: `http://localhost:${site.port}/unsplash` }, folder),
  { db: openDatabase(':memory:'), dist, times: { every: 40, late: 400 }, reach: { waits: [20, 20], send: async (url, headers, body) => { ears.push({ url, headers, body: String(body) }); return ear(url, String(body)); } } },
);
let cookie = '';

const call = (path: string, init: RequestInit = {}) => fetch(`${origin}${path}`, { ...init, headers: { cookie, ...(init.headers as Record<string, string>) } });
const post = (path: string, body?: unknown, headers: Record<string, string> = {}) => call(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers });
const until = async <T>(read: () => T | undefined | null | false, ms = 2000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > end) throw new Error('waited too long');
    await Bun.sleep(5);
  }
};

function connect(sync = 0) {
  const heard: FromServer[] = [];
  const frames: ReturnType<typeof readBody>[] = [];
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/sync`, { headers: { cookie } } as never);
  socket.binaryType = 'arraybuffer';
  socket.onmessage = ({ data }) => {
    // Who one is comes first, and is looked at in people.test.ts.
    if (typeof data === 'string') { const said = JSON.parse(data) as FromServer; if (said.type !== 'you') heard.push(said); }
    else frames.push(readBody(new Uint8Array(data as ArrayBuffer)));
  };
  const open = new Promise<void>((resolve, reject) => { socket.onopen = () => resolve(); socket.onerror = () => reject(new Error('refused')); });
  return {
    socket, heard, frames,
    async hello() { await open; socket.send(JSON.stringify({ type: 'hello', sync, db: sync ? app.store.id : '', blocks: BLOCKS })); await until(() => heard.length); },
    tx(record: string, set: object, op = 'update', id: string = crypto.randomUUID(), model = 'post') {
      socket.send(JSON.stringify({ type: 'tx', tx: { id, model, record, op, set, at: new Date().toISOString() } }));
      return id;
    },
  };
}

let agentKey = '';
let rpc = 0;
const mcp = async (method: string, params: object = {}) => {
  const response = await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${agentKey}` }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpc, method, params }) });
  return (await response.json()) as { result: { content: { text: string }[]; isError?: boolean; tools?: { name: string }[] } };
};
const tool = async (name: string, args: object = {}) => {
  const { result } = await mcp('tools/call', { name, arguments: args });
  return { error: result.isError ? result.content[0]!.text : null, data: result.isError ? null : JSON.parse(result.content[0]!.text) };
};

afterAll(() => { void server.stop(true); void site.stop(true); });

test('the link signs in once, and nothing answers without it', async () => {
  expect((await call('/api/agents')).status).toBe(401);
  expect((await call('/sync')).status).toBe(401);
  expect((await call('/api/site/posts')).status).toBe(401);
  const code = app.auth.makeLink().split('#')[1]!;
  const first = await post('/api/login/link', { code }, { 'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8' });
  expect(first.status).toBe(200);
  expect((await post('/api/login/link', { code })).status).toBe(401);
  cookie = first.headers.get('set-cookie')!.split(';')[0]!;
  expect((await call('/api/agents')).status).toBe(200);
  // Where posts begin is told by the browser that comes in first, until the owner says otherwise.
  expect(app.store.settings).toMatchObject({ languages: ['zh'], translate: false });
  expect((await post('/api/agents', { name: 'x' }, { origin: 'https://elsewhere.example' })).status).toBe(403);
});

test('a page that does not know every block is sent for a new one, and given no text', async () => {
  const old = connect();
  const closed = new Promise<number>((resolve) => { old.socket.onclose = ({ code }) => resolve(code); });
  old.socket.onopen = () => old.socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '' }));
  expect(await closed).toBe(4426);
  expect(old.heard).toEqual([{ type: 'old' }]);
});

test('two browsers agree, a change sent twice counts once', async () => {
  const [a, b] = [connect(), connect()];
  await Promise.all([a.hello(), b.hello()]);
  const id = 'post-one-1';
  const tx = a.tx(id, { title: '砚台', slug: 'yantai', lang: 'zh' }, 'create');
  await until(() => b.heard.find((message) => message.type === 'sync'));
  a.tx(id, { title: '砚台', slug: 'yantai', lang: 'zh' }, 'create', tx);
  a.tx(id, { title: '甲' });
  b.tx(id, { excerpt: '乙' });
  await until(() => app.store.get('post', id)?.title === '甲' && app.store.get('post', id)?.excerpt === '乙');
  expect(app.store.since(0).filter((action) => action.op === 'create' && action.model === 'post')).toHaveLength(1);
  a.tx(id, { slug: 'Not A Slug' });
  expect((await until(() => a.heard.find((message) => message.type === 'refused')))).toMatchObject({ reason: 'slug' });

  a.tx('settings', { languages: ['zh', 'en'], font: 'serif', accent: '#4c62b8' }, 'update', undefined, 'settings');
  await until(() => b.heard.find((message) => message.type === 'sync' && message.actions[0]!.model === 'settings'));
  expect(app.store.settings).toMatchObject({ languages: ['zh', 'en'], font: 'serif', name: 'Inkstone' });
  for (const [set, op] of [[{ accent: 'url(x)' }, 'update'], [{ languages: [] }, 'update'], [{}, 'delete'], [{ logo: 'javascript:1' }, 'update']] as const) {
    const refused = a.tx('settings', set, op, undefined, 'settings');
    await until(() => a.heard.find((message) => message.type === 'refused' && message.tx === refused));
  }

  const late = connect(1);
  await late.hello();
  expect(late.heard.map(({ type }) => type).slice(0, 2)).toEqual(['prefs', 'since']);
  for (const one of [a, b, late]) one.socket.close();
});

test('text written in one browser reaches the other and the disk', async () => {
  const [a, b] = [connect(), connect()];
  await Promise.all([a.hello(), b.hello()]);
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('default');
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText('墨分五色。')]);
  fragment.insert(0, [paragraph]);
  a.socket.send(writeBody({ kind: BODY.update, body: 'post-one-1', number: 7, data: Y.encodeStateAsUpdate(doc) }));
  expect(await until(() => a.frames[0])).toMatchObject({ kind: BODY.ack, number: 7 });
  expect(await until(() => b.frames[0])).toMatchObject({ kind: BODY.update, body: 'post-one-1', by: 'owner' });
  b.socket.send(writeBody({ kind: BODY.ask, body: 'post-one-1' }));
  const answer = await until(() => b.frames[1]);
  const copy = new Y.Doc();
  Y.applyUpdate(copy, answer.data);
  expect(app.texts.read(copy).textContent).toBe('墨分五色。');
  a.socket.close(); b.socket.close();
});

test('an agent writes under its own name and asks to publish', async () => {
  const made = (await (await post('/api/agents', { name: 'Quill', may: 'write' })).json()) as { key: string; agent: { id: string } };
  agentKey = made.key;
  expect((await mcp('tools/list')).result.tools!.map((entry) => entry.name)).toContain('write');

  const read = await tool('read_post', { post: 'yantai' });
  expect(read.data).toMatchObject({ title: '甲', markdown: '墨分五色。' });
  const watcher = connect();
  await watcher.hello();
  expect((await tool('edit_post', { post: 'yantai', edits: [{ find: '五色', replace: '**六彩**' }] })).data.changed).toBe(true);
  const frame = await until(() => watcher.frames[0]);
  expect(frame.by).toBe('Quill');
  expect(watcher.heard.some((message) => message.type === 'presence' && message.presence.by === 'Quill')).toBe(true);
  watcher.socket.close();
  expect((await tool('read_post', { post: 'yantai' })).data.markdown).toBe('墨分**六彩**。');
  expect((await tool('edit_post', { post: 'yantai', edits: [{ find: '没有', replace: '' }] })).error).toContain('0 times');
  expect((await tool('set_post', { post: 'yantai', tags: ['笔记'], featured: true, seo_title: '砚' })).data).toMatchObject({ tags: ['笔记'], featured: true });
  expect((await tool('set_post', { post: 'yantai', lang: 'en', title: 'Inkstone' })).error).toBeNull();
  expect(app.store.get('post', 'post-one-1')).toMatchObject({ title: '甲', 'title:en': 'Inkstone', seoTitle: '砚', langs: ['en'] });
  // What is switched off under settings is not on offer.
  const fields = async () => Object.keys(((await mcp('tools/list')).result.tools as unknown as { name: string; inputSchema: { properties: object } }[]).find((entry) => entry.name === 'write')!.inputSchema.properties);
  expect(await fields()).not.toContain('credits');
  app.store.set('settings', 'settings', { credits: true });
  expect(await fields()).toContain('credits');

  expect((await tool('publish_post', { post: 'yantai', note: '改完了' })).data).toMatchObject({ published: false, asked: true });
  expect(app.store.get('post', 'post-one-1')!.asked).toMatchObject({ by: 'Quill', note: '改完了' });

  const { versions, note } = (await tool('list_versions', { post: 'yantai' })).data;
  expect(versions[0].then_changed_by).toBe('Quill');
  expect(note).toContain(`Version ${versions[0].version} is how it was before Quill did.`);
  expect((await tool('restore_version', { version: versions[0].version })).data.changed).toBe(true);
  expect((await tool('read_post', { post: 'yantai' })).data.markdown).toBe('墨分五色。');

  const { version } = (await tool('name_version', { post: 'yantai', name: '定稿' })).data;
  expect((await tool('list_versions', { post: 'yantai' })).data.versions[0]).toMatchObject({ version, name: '定稿', is_how_it_is_now: true });
  // A name that is there is not an agent's to change.
  expect((await tool('name_version', { version, name: '初稿' })).error).toContain('"定稿" already');
});

test('what an agent did can be taken back without touching what the owner wrote', async () => {
  const id = 'post-two-2';
  const watcher = connect();
  await watcher.hello();
  watcher.tx(id, { title: '两只手', slug: 'two-hands' }, 'create');
  await until(() => app.store.get('post', id));
  const doc = new Y.Doc();
  doc.on('update', (data: Uint8Array, from: unknown) => { if (from !== 'server') watcher.socket.send(writeBody({ kind: BODY.update, body: id, data })); });
  const lines = (...texts: string[]) => texts.map((text) => { const line = new Y.XmlElement('paragraph'); line.insert(0, [new Y.XmlText(text)]); return line; });
  doc.getXmlFragment('default').insert(0, lines('第一段。', '第二段。'));
  await until(() => app.texts.read(app.store.doc(id)).childCount === 2);

  await tool('edit_post', { post: 'two-hands', edits: [{ find: '第一段。', replace: '第一段，改过。' }, { find: '第二段。', replace: '第二段。\n\n多出来的。' }] });
  await tool('set_post', { post: 'two-hands', excerpt: '摘要', title: '四只手' });
  for (const frame of await until(() => watcher.frames.filter((entry) => entry.by === 'Quill'))) Y.applyUpdate(doc, frame.data, 'server');
  // The owner goes on in the very paragraph the agent changed.
  ((doc.getXmlFragment('default').get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0, '【我】');
  watcher.tx(id, { title: '六只手' });
  await until(() => app.store.get('post', id)!.title === '六只手' && app.texts.read(app.store.doc(id)).textContent.includes('【我】'));
  expect(app.store.get('post', id)!.unread).toMatchObject({ by: ['Quill'], bodies: [id], fields: ['title', 'excerpt'].sort((a, b) => b.localeCompare(a)) });

  const { doc: without } = (await (await post(`/api/posts/${id}/without`, { body: id })).json()) as { doc: object };
  expect(JSON.stringify(without)).toContain('【我】第一段。');
  expect((await post(`/api/posts/${id}/take-back`)).status).toBe(200);
  expect(app.texts.toMarkdown(app.texts.read(app.store.doc(id)))).toBe('【我】第一段。\n\n第二段。');
  expect(app.store.get('post', id)).toMatchObject({ title: '六只手', excerpt: '', unread: null });

  // What waits for its time waits until all of an agent's is looked over, not only what it did for one matter.
  app.store.set('post', id, { due: { at: '2099-01-01T00:00:00Z', by: 'owner', held: ['Quill'], trouble: null } }, 'owner');
  await tool('read_post', { post: 'two-hands' });
  await tool('set_post', { post: 'two-hands', excerpt: '摘要', why: '补摘要' });
  await tool('set_post', { post: 'two-hands', title: '八只手' });
  for (const [why, held] of [['补摘要', ['Quill']], ['', []]] as const) {
    expect((await post(`/api/posts/${id}/keep`, { by: 'Quill', why })).status).toBe(200);
    expect(app.store.get('post', id)!.due!.held).toEqual([...held]);
  }
  // Whoever wants to look again has not said yes to its going out either.
  await tool('set_post', { post: 'two-hands', title: '九只手' });
  const { kept } = (await (await post(`/api/posts/${id}/keep`)).json()) as { kept: string };
  await post(`/api/posts/${id}/keep`, { by: 'Quill' });
  expect(app.store.get('post', id)!.due!.held).toEqual([]);
  expect((await post(`/api/posts/${id}/unkeep`, { kept })).status).toBe(200);
  expect(app.store.get('post', id)).toMatchObject({ unread: { by: ['Quill'], fields: ['title'] }, due: { held: ['Quill'] } });
  expect((await post(`/api/posts/${id}/unkeep`, { kept })).status).toBe(404);
  await tool('set_post', { post: 'two-hands', title: '八只手' });
  expect((await post(`/api/posts/${id}/keep`, { by: 'Quill' })).status).toBe(200);
  expect(app.store.get('post', id)).toMatchObject({ title: '八只手', excerpt: '摘要', unread: null });
  app.store.set('post', id, { due: null, title: '六只手', excerpt: '' }, 'owner');
  watcher.socket.close();
});

test('publishing is over when a reader can see it', async () => {
  const answer = (await (await post('/api/posts/post-one-1/publish')).json()) as { release: string };
  expect(app.store.get('post', 'post-one-1')).toMatchObject({ status: 'published', asked: null });
  await until(() => app.store.get('release', answer.release)?.state === 'live');
  const hook = hooks.at(-1)!;
  expect(JSON.parse(hook.body)).toMatchObject({ event: 'publish', release: answer.release, post: { slug: 'yantai' } });
  expect(hook.signature).toBe(`sha256=${new Bun.CryptoHasher('sha256', 'secret').update(hook.body).digest('hex')}`);

  const page = await (await fetch(`${origin}/read/yantai`)).text();
  expect(page).toContain('<title>砚</title>');
  // The last two characters stand in a span that keeps them on one line.
  expect(page).toContain('<p>墨分<span class="together">五色。</span></p>');
  const { posts } = (await (await fetch(`${origin}/api/site/posts`, { headers: { authorization: 'Bearer secret' } })).json()) as { posts: { id: string; featured: boolean }[] };
  expect(posts).toMatchObject([{ id: 'post-one-1', featured: true }]);
  expect((await tool('release_status', { post: 'yantai' })).data.state).toBe('live');
});

test('a site has the picture of a tag at once, and hears that there is another', async () => {
  const id = 'post-one-1';
  const ours = app.store.get('post', id)!.tags;
  const by = { name: 'Lin', url: 'https://example.com/lin' };
  app.store.add('tag', 'tag-sea', { name: '海', slug: 'sea' });
  app.store.set('post', id, { tags: ['tag-sea'] });
  const { release } = (await (await post(`/api/posts/${id}/publish`)).json()) as { release: string };
  await until(() => app.store.get('release', release)?.state === 'live');
  const sea = async () => {
    const answer = await fetch(`${origin}/api/site/posts`, { headers: { authorization: 'Bearer secret' } });
    const { posts } = (await answer.json()) as { posts: { id: string; tags: object[] }[] };
    return posts.find((one) => one.id === id)!.tags;
  };
  expect(await sea()).toMatchObject([{ slug: 'sea', image: '', imageBy: null }]);
  const before = hooks.length;
  // Its name waits for the next release, and is nobody's call.
  app.store.set('tag', 'tag-sea', { name: '大海' });
  app.store.set('tag', 'tag-sea', { image: '/media/sea.jpg', imageBy: by });
  await until(() => hooks.length > before);
  expect(hooks.slice(before).map(({ body }) => JSON.parse(body) as object)).toMatchObject([{ event: 'tags', posts: [{ id, slug: 'yantai' }] }]);
  expect(await sea()).toMatchObject([{ slug: 'sea', name: '海', image: `${origin}/media/sea.jpg`, imageBy: by }]);
  app.store.set('tag', 'tag-sea', { image: '', imageBy: null });
  await until(() => hooks.length > before + 1);
  expect(await sea()).toMatchObject([{ slug: 'sea', image: '', imageBy: null }]);
  app.store.set('post', id, { tags: ours });
});

test('a site hears once that its shared links show other pictures, however many settings were changed', async () => {
  const id = 'post-one-1';
  const space = app.store.get('post', id)!.space;
  const { card, cardTheme } = app.store.get('space', space)!;
  const before = hooks.length;
  app.store.set('space', space, { card: 'https://og.example/api/og?date=' });
  app.store.set('space', space, { cardTheme: 'minimal' });
  app.store.set('space', space, { cardOver: true });
  // Its name for people here is no matter of the site's.
  app.store.set('space', space, { icon: '🌊' });
  await until(() => hooks.length > before);
  await Bun.sleep(300);
  expect(hooks.slice(before).map(({ body }) => JSON.parse(body) as object)).toMatchObject([{ event: 'cards', posts: [{ id, slug: 'yantai' }] }]);
  app.store.set('space', space, { card, cardTheme, cardOver: false, icon: '' });
  await until(() => hooks.length > before + 1);
});

test('readers learn who a post is by, and the first author stands in for nobody', async () => {
  const id = 'post-one-1';
  const ada = { id: 'author-ada', name: 'Ada', url: 'https://example.com/ada', avatar: '', bio: '' };
  const lin = { id: 'author-lin', name: 'Lin', url: '', avatar: '', bio: '' };
  app.store.set('settings', app.store.list('settings')[0]!.id, { authors: [ada, lin] });
  const by = async () => {
    const { release } = (await (await post(`/api/posts/${id}/publish`)).json()) as { release: string };
    await until(() => app.store.get('release', release)?.state === 'live');
    const answer = (await (await fetch(`${origin}/api/site/posts/${id}`, { headers: { authorization: 'Bearer secret' } })).json()) as { post: { authors: { name: string }[] } };
    return answer.post.authors.map(({ name }) => name);
  };
  expect(await by()).toEqual(['Ada']);
  app.store.set('post', id, { authors: ['author-lin', 'author-ada', 'author-gone'] });
  expect(await by()).toEqual(['Lin', 'Ada']);
  expect(await (await fetch(`${origin}/read/yantai`)).text()).toContain('rel="author" href="https://example.com/ada"');
  app.store.set('post', id, { authors: [] });
  await by();
  app.store.set('settings', app.store.list('settings')[0]!.id, { authors: [] });
});

test('the built-in pages wear what the owner chose', async () => {
  const settings = app.store.list('settings')[0]!.id;
  app.store.set('settings', settings, { font: 'kai', accent: '#3366cc' });
  const answer = await fetch(`${origin}/read/yantai`);
  const page = await answer.text();
  expect(page).toContain('data-font="kai" data-own style="--own:#3366cc"');
  expect(page).toContain('href="/faces/face-kai.css"');
  expect(answer.headers.get('content-security-policy')).toContain(`font-src ${origin}/assets/`);
  app.store.set('settings', settings, { font: 'mono', accent: '' });
  const plain = await (await fetch(`${origin}/read/yantai`)).text();
  expect(plain).not.toContain('data-own style');
  expect(plain).not.toContain('face-mono');
  app.store.set('settings', settings, { font: 'sans' });
});

test('a draft is seen with its key and in no other way', async () => {
  const id = 'post-one-1';
  const title = app.store.get('post', id)!.title;
  app.store.set('post', id, { title: 'Not out yet' });
  expect((await fetch(`${origin}/api/posts/${id}/draft`, { method: 'POST', body: '{}' })).status).toBe(401);
  const { url } = (await (await post(`/api/posts/${id}/draft`, { lang: app.store.get('post', id)!.lang })).json()) as { url: string };
  const page = await fetch(url);
  expect(await page.text()).toContain('Not out yet');
  expect(page.headers.get('x-robots-tag')).toContain('noindex');
  expect(page.headers.get('cache-control')).toContain('no-store');
  const key = new URL(url).pathname.split('/')[2]!;
  // The site shows it in its own dress, and needs its token for that too.
  expect((await fetch(`${origin}/api/site/drafts/${key}`)).status).toBe(401);
  const { post: draft } = (await (await fetch(`${origin}/api/site/drafts/${key}`, { headers: { authorization: 'Bearer secret' } })).json()) as { post: { id: string; titles: Record<string, string> } };
  expect(draft).toMatchObject({ id });
  expect((await fetch(`${origin}/draft/${'x'.repeat(key.length)}/zh`)).status).toBe(404);
  expect(await (await fetch(`${origin}/read/yantai`)).text()).not.toContain('Not out yet');
  app.store.set('post', id, { title });
});

test('nothing in between remembers that something was not there', async () => {
  for (const path of ['/theme-of-tomorrow.js', '/assets/index-tomorrow.js', '/media/none.png', '/face/none.svg', '/widget/none.js', '/read/none', '/api/none']) {
    const answer = await fetch(`${origin}${path}`, { headers: { cookie } });
    expect([path, answer.status, answer.headers.get('cache-control')]).toEqual([path, 404, 'no-store']);
  }
});

test('all of it leaves as a zip any other program opens', async () => {
  const { url: behind } = await (await call('/api/media', { method: 'POST', body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7]), headers: { 'content-type': 'image/png' } })).json() as { url: string };
  app.store.add('tag', 'tag-pictured', { name: 'Pictured', slug: 'pictured', image: behind });
  const response = await call('/api/export');
  expect(response.headers.get('content-type')).toBe('application/zip');
  const file = join(folder, 'export.zip');
  writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
  expect(Bun.spawnSync(['python3', '-m', 'zipfile', '-t', file]).stdout.toString()).toContain('Done testing');
  const { unzip } = await import('#import/zip.ts');
  const files = await unzip(new Blob([readFileSync(file)]) as File);
  expect([...files.keys()]).toContain('posts/yantai.md');
  expect(await files.get('posts/yantai.md')!.text()).toContain('id: "post-one-1"');
  const whole = JSON.parse(await files.get('inkstone.json')!.text()) as { entries: object[]; tags: { slug: string; image: string }[] };
  expect(whole.entries.length).toBeGreaterThan(0);
  // The picture behind a tag lies in it too, and is named from there.
  const { image } = whole.tags.find(({ slug }) => slug === 'pictured')!;
  expect(image).toStartWith('media/');
  expect(files.get(image)?.size).toBe(9);
  expect((await fetch(`${origin}/api/export`)).status).toBe(401);
});

test('what a model answers is told apart from what goes into the text', async () => {
  const { readParts } = await import('#core/server/ask.ts');
  const { Texts } = await import('#core/server/text.ts');
  const parts = readParts('Like so:\n\n````insert\n```js\nlet a;\n```\n````\nDone.', app.texts as InstanceType<typeof Texts>);
  expect(parts).toMatchObject([{ said: 'Like so:' }, { markdown: '```js\nlet a;\n```', nodes: [{ type: 'codeBlock' }] }, { said: 'Done.' }]);
});

test('a language goes out only while the post has it', async () => {
  const id = 'post-one-1';
  const published = async () => ((await (await fetch(`${origin}/api/site/posts/${id}`, { headers: { authorization: 'Bearer secret' } })).json()) as { post: { texts: object; titles: object } }).post;
  const send = async () => { const { release } = (await (await post(`/api/posts/${id}/publish`)).json()) as { release: string }; await until(() => app.store.get('release', release)?.state === 'live'); };
  const news = () => hasNews(app.store.get('post', id)!, app.store.revisions());

  expect(Object.keys((await published()).texts)).toEqual(['zh']);
  // On, but with nothing written: no reader could tell.
  expect(news()).toBe(false);
  expect((await tool('edit_post', { post: 'yantai', lang: 'en', markdown: 'Ink has five shades.' })).error).toBeNull();
  expect(news()).toBe(true);
  await send();
  expect(Object.keys((await published()).texts)).toEqual(['zh', 'en']);
  expect((await tool('set_post', { post: 'yantai', translations: [] })).data.translations).toEqual([]);
  expect(news()).toBe(true);
  await send();
  expect(await published()).toMatchObject({ texts: { zh: {} }, titles: { zh: '甲' } });
  expect(Object.keys((await published()).texts)).toEqual(['zh']);
  // Kept, for when it is wanted again.
  expect((await tool('read_post', { post: 'yantai', lang: 'en' })).data.markdown).toBe('Ink has five shades.');
  expect((await tool('create_post', { title: '新的' })).data).toMatchObject({ lang: 'zh', translations: [] });
  app.store.set('settings', 'settings', { translate: true });
  expect((await tool('create_post', { title: 'New', lang: 'en' })).data).toMatchObject({ lang: 'en', translations: ['zh'] });
});

test('a site that refuses is reported, and can be tried again', async () => {
  hookStatus = 500;
  const { release } = (await (await post('/api/posts/post-one-1/publish')).json()) as { release: string };
  await until(() => app.store.get('release', release)?.state === 'failed');
  expect(app.store.get('release', release)!.error).toContain('500');
  hookStatus = 200;
  expect((await post(`/api/releases/${release}/retry`)).status).toBe(200);
  await until(() => app.store.get('release', release)?.state === 'live');
});

test('taking it down is checked too, and a post with a gap does not go out', async () => {
  const { release } = (await (await post('/api/posts/post-one-1/unpublish')).json()) as { release: string };
  await until(() => app.store.get('release', release)?.state === 'live');
  expect((await fetch(`${origin}/read/yantai`)).status).toBe(404);
  app.store.set('post', 'post-one-1', { slug: '' });
  const refused = await post('/api/posts/post-one-1/publish');
  expect(refused.status).toBe(422);
  expect(((await refused.json()) as { issues: { field: string }[] }).issues[0]!.field).toBe('slug');
});

test('a backup with no library in it is refused before the wait begins', async () => {
  const at = join(folder, 'older');
  mkdirSync(at);
  const name = '2026-03-01.db';
  const path = join(at, name);
  const taken = Promise.withResolvers<void>();
  const backups = new Backups(app.store.db, at, Infinity, undefined, () => taken.resolve());
  writeFileSync(path, '');
  expect(backups.restore(name)).toBe(false);
  const copy = new Database(path);
  try {
    copy.exec('CREATE TABLE about (id TEXT NOT NULL)');
    expect(backups.restore(name)).toBe(false);
    // An earlier library may not say which version it needs.
    copy.exec("INSERT INTO about VALUES ('old')");
  } finally { copy.close(); }
  expect(backups.restore(name)).toBe(true);
  await taken.promise;
  writeFileSync(path, 'not a copy');
  expect(backups.restore(name)).toBe(false);
});

test('a day is backed up once, whole, and only two weeks are kept', () => {
  const at = join(folder, 'backups');
  const backups = new Backups(app.store.db, at);
  for (let day = 1; day <= 16; day += 1) expect(backups.run(new Date(Date.UTC(2026, 0, day)))).not.toBeNull();
  expect(backups.run(new Date(Date.UTC(2026, 0, 16, 9)))).toBeNull();
  expect(readdirSync(at).sort()[0]).toBe('2026-01-03.db');
  expect(readdirSync(at)).toHaveLength(14);
  const copy = new Database(join(at, '2026-01-16.db'), { readonly: true });
  expect(copy.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM records').get()!.n).toBeGreaterThan(0);
});

test('another request cannot change the backup already chosen', async () => {
  const db = openDatabase(':memory:');
  const taken = Promise.withResolvers<string>();
  const backups = new Backups(db, join(folder, 'copies'), Infinity, undefined, (path) => {
    const copy = new Database(path, { readonly: true });
    try { taken.resolve(copy.query<{ id: string }, []>('SELECT id FROM about').get()!.id); } finally { copy.close(); }
  });
  try {
    db.exec("UPDATE about SET id = 'first'");
    backups.run(new Date('2026-03-01'));
    db.exec("UPDATE about SET id = 'second'");
    backups.run(new Date('2026-03-02'));
    expect(backups.restore('2026-03-01.db')).toBe(true);
    const again = backups.restore('2026-03-02.db');
    expect([await taken.promise, again]).toEqual(['first', false]);
  } finally { db.close(); }
});

test('the site shows a block the way it would go out, or says what is wrong', async () => {
  const chat = { type: 'codeBlock', attrs: { language: 'chat' }, content: [{ type: 'text', text: 'me: <hi>' }] };
  const piece = async (node: object) => { const answer = await post('/api/piece', { node, lang: 'zh' }); return { status: answer.status, data: await answer.json() }; };
  let asked = {};
  shows = (question) => { asked = question; return Response.json({ html: '<p>hi</p>' }); };
  expect(await piece(chat)).toEqual({ status: 200, data: { html: '<p>hi</p>' } });
  expect(asked).toEqual({ html: '<pre><code class="language-chat">me: &lt;hi&gt;</code></pre>', lang: 'zh' });
  shows = () => Response.json({ frame: 'https://example.com/embed?theme={theme}', height: 200, extra: 1 });
  expect((await piece(chat)).data).toEqual({ frame: 'https://example.com/embed?theme={theme}', height: 200 });
  shows = () => Response.json({ problem: 'no such video' });
  expect((await piece({ type: 'paragraph', content: [{ type: 'text', text: '[!video id=1]' }] })).data).toEqual({ problem: 'no such video' });
  // A page that could run in the app's own place, no answer, and a block that is none.
  shows = () => Response.json({ frame: 'javascript:alert(1)' });
  expect((await piece(chat)).status).toBe(502);
  shows = () => new Response(null, { status: 500 });
  expect((await piece(chat)).status).toBe(502);
  expect((await piece({ type: 'nothing' })).status).toBe(502);
  expect((await fetch(`${origin}/api/piece`, { method: 'POST', body: '{}' })).status).toBe(401);
  const policy = (await fetch(`${origin}/`)).headers.get('content-security-policy')!;
  expect(policy).toContain(`style-src 'self' 'unsafe-inline' http://localhost:${site.port};`);
  expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval';");
});

test('an agent is told of the blocks only this site has', () => {
  const said = app.agents.instructions();
  expect(said).toContain('[!video id=… (start=…)] on a line of its own');
  expect(said).toContain('A fenced block marked "chat". One line per message. For example:\n```chat\nme: hi\n```');
});

test('a picture is kept by its content and served without scripts', async () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const keep = () => call('/api/media', { method: 'POST', body: bytes, headers: { 'content-type': 'image/png' } });
  const { url } = (await (await keep()).json()) as { url: string };
  expect(((await (await keep()).json()) as { url: string }).url).toBe(url);
  const served = await fetch(url);
  expect(served.headers.get('content-type')).toBe('image/png');
  expect(served.headers.get('content-security-policy')).toContain('sandbox');
  expect((await call('/api/media', { method: 'POST', body: 'x', headers: { 'content-type': 'text/html' } })).status).toBe(415);
  expect((await fetch(`${origin}/media/..%2Finkstone.db`)).status).toBe(404);
});

test('a file is fetched from an address out in the world, and from nowhere in here', async () => {
  const from = (address: string) => call('/api/media/from', { method: 'POST', body: JSON.stringify({ url: address }), headers: { 'content-type': 'application/json' } });
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = ((address: string | Request | URL, init?: RequestInit) => {
    const at = String(address instanceof Request ? address.url : address);
    if (!at.startsWith('http://93.184.215.14/')) return real(address, init);
    asked.push(at);
    if (at.endsWith('/moved.jpg')) return Promise.resolve(new Response(null, { status: 302, headers: { location: `${origin}/health` } }));
    if (at.endsWith('/gone.jpg')) return Promise.resolve(new Response('no', { status: 404 }));
    const type = at.endsWith('.wav') ? 'audio/x-wav' : at.endsWith('.webm') ? 'application/octet-stream' : 'text/html';
    return Promise.resolve(new Response('0123', { headers: { 'content-type': type } }));
  }) as typeof fetch;
  try {
    const status = async (address: string) => (await from(address)).status;
    const tone = await from('http://93.184.215.14/tone.wav');
    expect([tone.status, ((await tone.json()) as { url: string }).url.endsWith('.wav')]).toEqual([201, true]);
    expect(((await (await from('http://93.184.215.14/film.webm')).json()) as { url: string }).url).toEndWith('.webm');
    expect(await status('http://93.184.215.14/page')).toBe(415);
    expect(await status('http://93.184.215.14/gone.jpg')).toBe(404);
    expect(await status('http://93.184.215.14/moved.jpg')).toBe(404);
    expect(await status(`${origin}/health`)).toBe(404);
    expect(await status('file:///etc/passwd')).toBe(404);
    expect(asked).toHaveLength(5);
    expect((await fetch(`${origin}/api/media/from`, { method: 'POST', body: '{}' })).status).toBeGreaterThanOrEqual(400);
  } finally { globalThis.fetch = real; }
});

test('a film can be asked for in parts, and one that is no film is not kept', async () => {
  const { url } = await (await call('/api/media', { method: 'POST', body: new Blob(['0123456789'], { type: 'video/mp4' }) })).json() as { url: string };
  const part = await fetch(url, { headers: { Range: 'bytes=2-4' } });
  expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, 'bytes 2-4/10', '234']);
  expect(await (await fetch(url, { headers: { Range: 'bytes=-3' } })).text()).toBe('789');
  expect((await fetch(url, { headers: { Range: 'bytes=20-' } })).status).toBe(416);
  expect(await (await fetch(url)).text()).toBe('0123456789');
  expect((await call('/api/media', { method: 'POST', body: new Blob(['x'], { type: 'text/html' }) })).status).toBe(415);
});

test('a restatement from the browser is an edit and leaves the published revision in place', async () => {
  const { store } = app;
  const made = connect();
  await made.hello();
  const id = 'restated-1';
  made.tx(id, { title: 'T', slug: 'restated', lang: 'zh' }, 'create');
  await until(() => store.get('post', id));
  const doc = new Y.Doc();
  const write = (text: string) => {
    const vector = Y.encodeStateVector(doc);
    const line = new Y.XmlElement('paragraph');
    line.insert(0, [new Y.XmlText(text)]);
    doc.getXmlFragment('default').push([line]);
    return new Uint8Array(Y.encodeStateAsUpdate(doc, vector));
  };
  made.socket.send(writeBody({ kind: BODY.update, body: id, data: write('one') }));
  await until(() => store.revisions()[id]);
  expect((await post(`/api/posts/${id}/publish`)).status).toBe(200);
  const rev = store.revisions()[id]!;
  const restate = (at: number, update: Uint8Array) => call(`/api/restate/${id}?rev=${at}`, { method: 'POST', body: update as Uint8Array<ArrayBuffer> });

  expect((await restate(rev, write('two'))).status).toBe(200);
  const live = store.get('post', id)!;
  expect(live.live!.bodies[id]).toBe(rev);
  expect(hasNews(live, store.revisions())).toBe(true);
  // That one was made from a text that is no longer there.
  expect((await restate(rev, write('three'))).status).toBe(409);
  made.socket.close();
});

test('a link card reads a page, and never one inside the network', async () => {
  const { isInside, leadsOut, readFace, wanted } = await import('#core/server/face.ts');
  // Asked for as the site is written.
  expect([wanted(['en']), wanted(['zh', 'en']), wanted(['fr'])]).toEqual(['en', 'zh-CN,zh;q=0.9,en;q=0.8', 'fr,en;q=0.9']);
  expect(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1'].filter((address) => !isInside(address))).toEqual([]);
  expect(['1.1.1.1', '172.32.0.1', '2606:4700::1111'].filter(isInside)).toEqual([]);
  const names = (async () => [{ address: '192.168.0.4', family: 4 }]) as never;
  for (const address of ['http://localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'ftp://example.com/', 'http://printer/', 'http://2130706433/', 'https://example.com:22/']) expect(await leadsOut(address)).toBe(false);
  expect(await leadsOut('https://example.com/', names)).toBe(false);
  expect(await readFace('<head><title>Plain</title><meta property="og:title" content="A &amp; B"><meta name="description" content="  About\n it "><meta property="og:image" content="/i.png"><link rel="icon" href="fav.svg"><meta property="og:site_name" content="Site"></head>', 'https://e.com/x/y')).toEqual({
    title: 'A & B', description: 'About it', icon: 'https://e.com/x/fav.svg', site: 'Site', author: '', image: 'https://e.com/i.png',
  });
});

test('pictures come from Unsplash by its rules, for the owner and for agents', async () => {
  const find = async (query: string) => (await call(`/api/photos?${query}`)).json() as Promise<{ ok: boolean; reason?: string; more?: boolean; photos?: { src: string; w: number; h: number; alt: string; by: { name: string; url: string } }[] }>;
  expect((await fetch(`${origin}/api/photos?q=sea`)).status).toBe(401);

  const found = await find('q=Sea');
  expect(found).toMatchObject({ ok: true, more: true });
  const [photo] = found.photos!;
  expect(photo).toMatchObject({ w: 2000, h: 1333, alt: 'waves "at" dusk', by: { name: 'Ada (Sea)', url: 'https://unsplash.com/@ada?utm_source=inkstone&utm_medium=referral' } });
  // Its own address, with what it counts views by.
  expect(photo!.src).toStartWith('https://images.unsplash.com/photo-1?ixid=M3w');
  // The key stays here, and the same words are asked for once.
  expect(JSON.stringify(found)).not.toContain('photo-key');
  await find('q=sea');
  expect(photosAsked.filter((asked) => asked.includes('query=sea'))).toHaveLength(1);

  await post('/api/photos', { src: photo!.src });
  await until(() => photosAsked.includes('photos/one/download?ixid=M3w'));
  // Only what was found here is asked about.
  photosAsked.length = 0;
  await post('/api/photos', { src: `http://localhost:${site.port}/unsplash/anything` });
  await Bun.sleep(30);
  expect(photosAsked).toHaveLength(0);

  const { photos } = (await tool('find_photos', { query: 'sea', lang: 'en' })).data as { photos: { markdown: string; share_image: string }[] };
  expect(photos[0]!.markdown).toContain('Photo by [Ada (Sea)](https://unsplash.com/@ada?utm_source=inkstone&utm_medium=referral) / [Unsplash](');
  const made = (await tool('create_post', { title: 'With a picture', slug: 'with-a-picture', share_image: photos[0]!.share_image, markdown: photos[0]!.markdown })).data as { id: string };
  expect(app.store.get('post', made.id)).toMatchObject({ shareImageAlt: 'waves "at" dusk', shareImageBy: { name: 'Ada (Sea)' } });
  await until(() => photosAsked.filter((asked) => asked === 'photos/one/download?ixid=M3w').length === 2);
  const figure = app.texts.read(app.store.doc(made.id)).firstChild!;
  expect(figure.type.name).toBe('figure');
  expect(figure.textContent).toBe('Photo by Ada (Sea) / Unsplash');
  expect(figure.child(1).marks[0]!.attrs.href).toBe('https://unsplash.com/@ada?utm_source=inkstone&utm_medium=referral');

  photosStatus = 403;
  expect(await find('q=hills')).toEqual({ ok: false, reason: 'limit' });
  photosStatus = 500;
  expect(await find('q=hills')).toEqual({ ok: false, reason: 'unavailable' });
  photosStatus = 200;
  expect(await find('q=hills')).toMatchObject({ ok: true });
});

test('MCP: a client of today says everything in each request, one of before shakes hands', async () => {
  const at = (headers: Record<string, string>, body: object, method = 'POST') => fetch(`${origin}/mcp`, { method, headers: { authorization: `Bearer ${agentKey}`, ...headers }, ...(method === 'POST' ? { body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }) } : {}) });
  const meta = (version = '2026-07-28') => ({ _meta: { 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientInfo': { name: 't', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} } });
  const now = (method: string, more: Record<string, string> = {}) => ({ 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method, ...more });

  const found = await (await at(now('server/discover'), { method: 'server/discover', params: meta() })).json() as { result: Record<string, unknown> };
  expect(found.result).toMatchObject({ resultType: 'complete', supportedVersions: ['2026-07-28'], capabilities: { tools: {} }, cacheScope: 'private' });
  const list = await (await at(now('tools/list'), { method: 'tools/list', params: meta() })).json() as { result: Record<string, unknown> };
  expect(list.result).toMatchObject({ resultType: 'complete', ttlMs: 60_000, cacheScope: 'private', _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'inkstone' } } });
  const called = await (await at(now('tools/call', { 'Mcp-Name': `=?base64?${Buffer.from('list_posts').toString('base64')}?=` }), { method: 'tools/call', params: { name: 'list_posts', arguments: {}, ...meta() } })).json() as { result: { isError?: boolean } };
  expect(called.result.isError).toBeUndefined();

  const code = async (response: Response) => [response.status, ((await response.json()) as { error: { code: number } }).error.code];
  expect(await code(await at(now('tools/list'), { method: 'server/discover', params: meta() }))).toEqual([400, -32020]);
  expect(await code(await at(now('tools/call', { 'Mcp-Name': 'read_post' }), { method: 'tools/call', params: { name: 'list_posts', ...meta() } }))).toEqual([400, -32020]);
  expect(await code(await at({ ...now('tools/list'), 'MCP-Protocol-Version': '2027-01-01' }, { method: 'tools/list', params: meta('2027-01-01') }))).toEqual([400, -32022]);
  expect(await code(await at(now('x/y'), { method: 'x/y', params: meta() }))).toEqual([404, -32601]);
  expect((await at({}, {}, 'GET')).status).toBe(405);
  expect((await at({ origin: 'https://elsewhere.example' }, { method: 'ping' })).status).toBe(403);

  const hello = await (await at({}, { method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json() as { result: Record<string, unknown> };
  expect(hello.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'inkstone' } });
  expect((await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${agentKey}` }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) })).status).toBe(202);
});

test('an app is let in by the owner on a page, and keeps its own keys', async () => {
  expect((await fetch(`${origin}/mcp/`, { method: 'POST', headers: { authorization: `Bearer ${agentKey}` }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) })).status).toBe(202);
  const refused = await fetch(`${origin}/mcp`, { method: 'POST', body: '{}' });
  const where = refused.headers.get('www-authenticate')!.match(/resource_metadata="([^"]+)"/u)![1]!;
  const local = (address: string) => address.replace(app.config.origin, origin);
  const about = await (await fetch(local(where))).json() as { resource: string; authorization_servers: string[] };
  expect(about.resource).toBe(`${app.config.origin}/mcp`);
  const server_ = await (await fetch(local(`${about.authorization_servers[0]}/.well-known/oauth-authorization-server`))).json() as Record<string, string & string[]>;
  expect(server_).toMatchObject({ issuer: app.config.origin, code_challenge_methods_supported: ['S256'], client_id_metadata_document_supported: true });

  const register = (redirects: string[]) => fetch(local(server_.registration_endpoint!), { method: 'POST', body: JSON.stringify({ client_name: 'Writer', redirect_uris: redirects }) });
  expect((await register(['http://elsewhere.example/back'])).status).toBe(400);
  expect((await register(['javascript:alert(1)'])).status).toBe(400);
  const { client_id } = await (await register(['http://localhost/callback'])).json() as { client_id: string };

  const verifier = 'v'.repeat(50);
  const asked = { response_type: 'code', client_id, redirect_uri: 'http://localhost:9999/callback', state: 's&1', code_challenge_method: 'S256', code_challenge: new Bun.CryptoHasher('sha256').update(verifier).digest('base64url'), resource: about.resource };
  // Only the owner's own browser can say yes.
  expect((await fetch(`${origin}/api/oauth/allow`, { method: 'POST', body: JSON.stringify({ asked, may: 'write' }) })).status).toBe(401);
  expect(await (await post('/api/oauth/look', { asked })).json()).toMatchObject({ name: 'Writer', local: true, host: 'localhost', may: null, spaces: null, rooms: [{ id: 'default', kind: 'site' }] });
  for (const [change, problem] of [[{ client_id: 'x' }, 'app'], [{ redirect_uri: 'http://localhost:9999/other' }, 'address'], [{ redirect_uri: 'https://elsewhere.example/callback' }, 'address'], [{ code_challenge: '' }, 'request'], [{ code_challenge_method: 'plain' }, 'request'], [{ resource: 'https://elsewhere.example/mcp' }, 'request']] as const) {
    expect(await (await post('/api/oauth/allow', { asked: { ...asked, ...change }, may: 'write' })).json()).toEqual({ problem });
  }
  const no_ = new URL(((await (await post('/api/oauth/allow', { asked, may: null })).json()) as { to: string }).to);
  expect([no_.searchParams.get('error'), no_.searchParams.get('state'), no_.searchParams.get('iss')]).toEqual(['access_denied', 's&1', app.config.origin]);

  const allow = async () => new URL(((await (await post('/api/oauth/allow', { asked, may: 'read' })).json()) as { to: string }).to).searchParams.get('code')!;
  const token = (body: Record<string, string>) => fetch(local(server_.token_endpoint!), { method: 'POST', body: new URLSearchParams({ client_id, ...body }) });
  const code = await allow();
  // A code is spent by trying it, right or wrong.
  expect((await token({ grant_type: 'authorization_code', code, code_verifier: 'wrong', redirect_uri: asked.redirect_uri })).status).toBe(400);
  expect((await token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: asked.redirect_uri })).status).toBe(400);
  const first = await (await token({ grant_type: 'authorization_code', code: await allow(), code_verifier: verifier, redirect_uri: asked.redirect_uri, resource: about.resource })).json() as { access_token: string; refresh_token: string };
  const names = async (key: string) => {
    const response = await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
    return response.ok ? ((await response.json()) as { result: { tools: { name: string }[] } }).result.tools.map(({ name }) => name) : response.status;
  };
  expect(await names(first.access_token)).toEqual(['find', 'read']);
  // A refresh token is no key.
  expect(await names(first.refresh_token)).toBe(401);
  const second = await (await token({ grant_type: 'refresh_token', refresh_token: first.refresh_token })).json() as { access_token: string; refresh_token: string };
  expect(second.refresh_token).not.toBe(first.refresh_token);
  expect(await ((await token({ grant_type: 'refresh_token', refresh_token: 'inkr_made-up' })).json())).toMatchObject({ error: 'invalid_grant' });

  const writer = app.auth.agents().find((agent) => agent.name === 'Writer')!;
  expect(writer.may).toBe('read');
  await call(`/api/agents/${writer.id}`, { method: 'DELETE' });
  expect(await names(second.access_token)).toBe(401);
  expect((await token({ grant_type: 'refresh_token', refresh_token: second.refresh_token })).status).toBe(400);
});

test('an account is a name, an address and a way in that needs no mail', async () => {
  const me = async (as = cookie) => (await fetch(`${origin}/api/me`, { headers: { cookie: as } })).json() as Promise<{ owner: boolean; passwords: boolean; named: boolean; person?: { id: string; name: string; email: string; password: boolean } | null }>;
  expect(await me()).toMatchObject({ owner: true, passwords: false, person: null });
  expect((await fetch(`${origin}/api/account`, { method: 'POST', body: '{}' })).status).toBe(401);
  expect(await (await post('/api/account', { name: ' ', email: 'lin@example.com' })).json()).toEqual({ error: 'name' });
  for (const email of ['', 'lin', 'lin@localhost', 'a b@example.com', 'lin@@example.com']) expect(await (await post('/api/account', { name: '林一', email })).json()).toEqual({ error: 'email' });
  const authors = app.store.settings.authors.length;
  expect(await (await post('/api/account', { site: '海边', name: '林一', email: ' Lin@Example.com ', lang: 'en' })).json()).toEqual({ person: { id: 'owner', name: '林一', email: 'lin@example.com', password: false, avatar: expect.stringMatching(/^\/face\//u), isNew: false } });
  expect(app.store.settings.name).toBe('海边');
  // The language chosen at the door is the one that posts begin in.
  expect(app.store.settings.languages).toEqual(['en']);
  expect(app.store.settings.authors.length).toBe(Math.max(1, authors));
  // Later changes leave the site and its authors alone.
  await post('/api/account', { name: '林二', email: 'lin@example.com', lang: 'zh' });
  expect(app.store.settings.languages).toEqual(['en']);
  app.store.set('settings', SETTINGS, { languages: ['zh'] }, 'owner');
  expect(app.store.settings.name).toBe('海边');
  expect(app.store.settings.authors.length).toBe(Math.max(1, authors));

  const into = (email: string, password: string) => fetch(`${origin}/api/login/password`, { method: 'POST', body: JSON.stringify({ email, password }) });
  expect((await into('lin@example.com', '')).status).toBe(401);
  expect((await post('/api/account/password', { password: 'short' })).status).toBe(400);
  expect((await post('/api/account/password', { password: '海边的椅子倒了' + '两次' })).status).toBe(200);
  const good = await into('LIN@example.com', '海边的椅子倒了两次');
  expect(good.status).toBe(200);
  expect(await me(good.headers.get('set-cookie')!.split(';')[0])).toMatchObject({ owner: true, passwords: true, person: { name: '林二', password: true } });
  // Nobody outside is told what address there is.
  expect(JSON.stringify(await me(''))).not.toContain('lin@');

  // An address there is and one there is not answer alike, and both slow down.
  for (const email of ['lin@example.com', 'nobody@example.com']) {
    for (let time = 0; time < 5; time += 1) expect((await into(email, 'wrong')).status).toBe(401);
    expect((await into(email, '海边的椅子倒了两次')).status).toBe(429);
  }
  await call('/api/account/password', { method: 'DELETE' });
  expect(await me()).toMatchObject({ passwords: false, person: { password: false } });
  // A dozen passwords are tried, each of which is slow to try on purpose.
}, 20_000);

test('the owner sees where they are signed in, and can end it elsewhere', async () => {
  const { link } = await (await post('/api/devices')).json() as { link: string };
  const phone = await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1' }, body: JSON.stringify({ code: link.split('#')[1] }) });
  const theirs = phone.headers.get('set-cookie')!.split(';')[0]!;
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/sync`, { headers: { cookie: theirs } } as never);
  const ended = new Promise<number>((resolve) => { socket.onclose = ({ code }) => resolve(code); });
  await new Promise((resolve) => { socket.onopen = resolve; });
  const { devices } = await (await call('/api/devices')).json() as { devices: { id: string; device: string; here: boolean }[] };
  expect(devices.filter((device) => device.here)).toHaveLength(1);
  const other = devices.find((device) => device.device === 'Safari · iPhone')!;
  expect(other.here).toBe(false);
  await call(`/api/devices/${other.id}`, { method: 'DELETE' });
  expect(await ended).toBe(4401);
  expect((await fetch(`${origin}/api/devices`, { headers: { cookie: theirs } })).status).toBe(401);
  expect((await call('/api/devices')).status).toBe(200);
});

test('an agent that may only suggest leaves the text alone, and the owner decides', async () => {
  const id = 'post-margin-1';
  app.store.apply({ id: 'tx-margin-1', model: 'post', record: id, op: 'create', set: { title: '海边', lang: 'zh' }, at: new Date().toISOString() });
  const doc = new Y.Doc();
  app.store.write(id, app.texts.difference(doc, app.texts.piece('傍晚的海边没有人，风很大。\n\n第二段写了两次。\n\n第二段写了两次。'))!);
  agentKey = ((await (await post('/api/agents', { name: 'Reader', may: 'suggest' })).json()) as { key: string }).key;
  const names = (await mcp('tools/list')).result.tools!.map((entry) => entry.name);
  expect(names).toEqual(['find', 'read', 'comment', 'wait']);
  const text = async () => (await tool('read_post', { post: id })).data.markdown as string;
  const was = await text();

  // Two changes to one text, each its own, with the reason on the first of an edit.
  const made = await tool('suggest_edits', { post: id, edits: [{ find: '没有人', replace: '空无一人', why: '更干脆' }, { find: '风很大', replace: '风**很大**' }] });
  expect(made.data.suggested).toMatchObject([{ was: '没有', becomes: '空无一' }, { was: '很大', becomes: '**很大**' }]);
  expect(await text()).toBe(was);
  expect((await tool('suggest_edits', { post: id, edits: [{ find: '第二段', replace: '' }] })).error).toContain('2 times');
  // On the same words, the later one stands.
  await tool('suggest_edits', { post: id, edits: [{ find: '没有人', replace: '一个人也没有' }] });
  const open = () => app.store.list('remark').filter((remark) => remark.post === id && !remark.closed);
  expect(open()).toHaveLength(2);

  const said = await tool('add_comment', { post: id, on: '傍晚的海边', text: '哪一天？' });
  expect((await tool('add_comment', { post: id, on: '第二段', text: '重复' })).error).toContain('2 times');
  await tool('add_comment', { post: id, text: '整体很好' });
  expect(open()).toHaveLength(4);

  const owner = connect();
  await owner.hello();
  const answer = owner.tx('remark-answer-1', { post: id, body: id, parent: said.data.comment, text: '昨天' }, 'create', undefined, 'remark');
  await until(() => owner.heard.some((message) => message.type === 'sync' && message.actions.some((action) => action.tx === answer && action.set.by === 'owner')));
  // Nobody puts words in another's mouth, and only an agent proposes.
  const refused = async (tx: string) => (await until(() => owner.heard.find((message) => message.type === 'refused' && message.tx === tx)) as { reason: string }).reason;
  expect(await refused(owner.tx(said.data.comment, { text: '改了' }, 'update', undefined, 'remark'))).toBe('by');
  expect(await refused(owner.tx('remark-made-up', { post: id, body: id, text: 'x', edit: { content: [], inline: true } }, 'create', undefined, 'remark'))).toBe('edit');
  expect(await refused(owner.tx('remark-astray', { post: id, body: 'post-one-1', text: 'x' }, 'create', undefined, 'remark'))).toBe('body');

  const { threads } = (await tool('list_comments', { post: id })).data;
  expect(threads.find((thread: { comment: string }) => thread.comment === said.data.comment)).toMatchObject({ on: '傍晚的海边', text: '哪一天？', replies: [{ by: 'owner', text: '昨天' }] });
  expect((await tool('list_posts', { query: '海边' })).data.posts[0].open_comments).toBe(4);
  await tool('resolve_comment', { comment: said.data.comment, text: '好' });
  expect(open().filter((remark) => !remark.parent)).toHaveLength(3);

  // With its first remark goes what was said under it, and with the post everything.
  owner.tx(said.data.comment, {}, 'delete', undefined, 'remark');
  await until(() => !app.store.get('remark', 'remark-answer-1'));
  owner.tx(id, {}, 'delete');
  await until(() => !app.store.list('remark').length);
  owner.socket.close();
});

test('an agent can do whatever the owner does here, except to let others in', async () => {
  agentKey = ((await (await post('/api/agents', { name: 'Butler', may: 'publish' })).json()) as { key: string }).key;
  const { result } = await mcp('tools/list');
  const tools = result.tools as { name: string; annotations: Record<string, boolean> }[];
  expect(tools.filter(({ annotations }) => annotations.destructiveHint).map(({ name }) => name)).toEqual(['delete']);
  expect(tools.some(({ name }) => /device|agent|sign/u.test(name))).toBe(false);

  // Spaces and the notes in them.
  const { data: opened } = await tool('save_space', { name: '知识库', icon: '📚' });
  expect(opened).toMatchObject({ name: '知识库', kind: 'notes', holds: 0 });
  expect((await tool('save_space', { space: '知识库', name: '工作' })).data).toMatchObject({ space: opened.space, name: '工作', icon: '📚' });
  const { data: note } = await tool('create_post', { title: '服务器', space: '工作', markdown: '每天三点备份。' });
  const { data: inner } = await tool('create_post', { title: '恢复', under: note.id, markdown: '先停服务。' });
  expect((await tool('list_posts', { space: '工作', under: '' })).data.posts).toMatchObject([{ id: note.id, kind: 'note', space: '工作', notes_under: 1 }]);
  expect((await tool('list_posts', { status: 'draft', query: '备份' })).data.posts).toEqual([]);
  expect((await tool('read_post', { post: note.id })).data).not.toHaveProperty('slug');
  expect((await tool('publish_post', { post: note.id })).error).toContain('does not go out');
  expect((await tool('set_post', { post: note.id, under: inner.id })).error).toContain('not under itself');
  // What a space is for is changed in place.
  expect(opened).toMatchObject({ sort: 'hand', steps: false });
  expect((await tool('set_post', { post: note.id, stage: 'ready' })).error).toContain('does not say how far');
  expect((await tool('save_space', { space: '工作', kind: 'site', steps: true })).data).toMatchObject({ kind: 'site', sort: 'hand', steps: true });
  expect((await tool('set_post', { post: note.id, stage: 'ready' })).data).toMatchObject({ kind: 'post', status: 'draft', stage: 'ready', under: null, notes_under: 1 });
  expect((await tool('list_posts', { space: '工作', stage: 'ready' })).data.posts.map((entry: { id: string }) => entry.id)).toEqual([note.id]);
  expect((await tool('save_space', { space: '工作', kind: 'notes', steps: false })).data).toMatchObject({ kind: 'notes', sort: 'hand', steps: false });
  expect((await tool('save_space', { space: 'default', kind: 'notes' })).error).toContain('first space');
  expect((await tool('delete', { space: '工作' })).error).toContain('still holds');

  // Into the site it is a draft, and what lay under it stays.
  expect((await tool('set_post', { post: note.id, space: app.store.settings.name })).data).toMatchObject({ kind: 'post', status: 'draft' });
  expect((await tool('preview_post', { post: note.id })).data.url).toStartWith(origin);
  expect((await tool('export_post', { post: note.id })).data.markdown).toContain('每天三点备份。');
  expect(app.store.get('post', inner.id)).toMatchObject({ space: opened.space, under: '' });

  // How far along it is, and out of the way for a while.
  const inShelf = async (status: string, more = {}) => ((await tool('list_posts', { status, ...more })).data.posts as { id: string }[]).some(({ id }) => id === note.id);
  expect((await tool('set_post', { post: inner.id, stage: 'ready' })).error).toContain('does not say how far');
  expect((await tool('set_post', { post: inner.id, deferred: 'someday' })).error).toContain('Only a draft');
  expect((await tool('set_post', { post: note.id, stage: 'done' })).error).toContain('stage');
  expect((await tool('set_post', { post: note.id, stage: 'revising', deferred: '2999-01-01' })).data).toMatchObject({ status: 'deferred', stage: 'revising', deferred: '2999-01-01' });
  expect([await inShelf('deferred'), await inShelf('draft'), await inShelf('draft', { stage: 'revising' })]).toEqual([true, false, false]);
  expect((await tool('export_post', { post: note.id })).data.markdown).toContain('stage: "revising"\ndeferred: "2999-01-01"');
  // Its pages: what is left out stays.
  for (const sheet of [{}, { paper: 'a0' }, { size: 'big' }]) expect((await tool('set_post', { post: note.id, sheet })).error).toContain('paper: a4, a5');
  await tool('set_post', { post: note.id, sheet: { size: 12, header: '{author}' } });
  await tool('set_post', { post: note.id, sheet: { header: null, columns: 2 } });
  expect((await tool('read_post', { post: note.id })).data.sheet).toEqual({ size: 12, columns: 2 });
  expect((await tool('export_post', { post: note.id })).data.markdown).toContain('sheet: {"size":12,"columns":2}');
  await tool('set_post', { post: note.id, sheet: null });
  expect((await tool('read_post', { post: note.id })).data).not.toHaveProperty('sheet');
  const { data: back } = await tool('set_post', { post: note.id, deferred: '' });
  expect(back).toMatchObject({ status: 'draft', stage: 'revising' });
  expect(back).not.toHaveProperty('deferred');
  expect([await inShelf('draft', { stage: 'revising' }), await inShelf('draft', { stage: 'ready' })]).toEqual([true, false]);

  expect((await tool('delete', { post: inner.id })).data).toEqual({ deleted: true, can_be_restored_for_days: 30 });
  expect((await tool('delete', { space: '工作' })).data).toEqual({ deleted: true });
  expect(app.store.get('space', opened.space)).toBeNull();

  // Tags, authors and the rest of the settings.
  await tool('save_tag', { name: '厨房', slug: 'kitchen' });
  expect((await tool('save_tag', { tag: 'kitchen', name: '灶台' })).data).toMatchObject({ name: '灶台', slug: 'kitchen' });
  expect((await tool('delete', { tag: 'kitchen' })).error).toBeNull();
  const before = (await tool('get_settings')).data;
  expect((await tool('set_settings', { accent: 'red' })).error).toContain('accent');
  expect((await tool('set_settings', { accent: '#b4532a', authors: [{ name: '阿砚' }] })).data).toMatchObject({ accent: '#b4532a', authors: [{ name: '阿砚' }], languages: before.languages });
  expect((await tool('set_post', { post: note.id, authors: ['阿砚'] })).data.authors).toEqual(['阿砚']);
  expect((await tool('set_post', { post: note.id, authors: ['谁'] })).error).toContain('no author');
  // An agent changes the owner's face everywhere, and an author's own.
  const [first] = (await tool('set_settings', { authors: [{ name: '阿砚', person: 'owner' }] })).data.authors;
  expect((await tool('set_settings', { authors: [{ ...first, avatar: '/face/42.svg', bio: '写字的' }] })).data.authors).toMatchObject([{ id: first.id, person: 'owner', avatar: '/face/42.svg', bio: '写字的' }]);
  expect(app.auth.person('owner')?.avatar ?? '/face/42.svg').toBe('/face/42.svg');
  expect((await tool('set_settings', { authors: [{ ...first, avatar: 'nowhere' }] })).error).toContain('avatar');
  await tool('set_settings', { accent: before.accent, authors: before.authors });

  // What readers have can be taken back from them, and an old text read and restored.
  const dot = (await tool('add_file', { data: Buffer.from('GIF89a').toString('base64'), type: 'image/gif', shows: '点' })).data;
  expect(dot.markdown).toContain(dot.address);
  expect((await fetch(dot.address)).status).toBe(200);

  const paper = (await tool('add_file', { data: Buffer.from('%PDF-1.7').toString('base64'), type: 'application/pdf', name: 'rain-report.pdf' })).data;
  expect(paper.markdown).toBe(`:::file {src="${paper.address}" name="rain-report.pdf" size="8"}\nrain report\n:::`);
  expect((await tool('add_file', { data: 'PGI+', type: 'text/html' })).error).toContain('cannot be kept');

  // A picture cut down: the same shape as in the app, by what it is called or by where it lies.
  const wide = (await tool('add_file', { data: Buffer.from(await new Bun.Image(await Bun.file('demo/media/cloud.jpg').bytes()).resize(160, 90).png().bytes()).toString('base64'), type: 'image/png' })).data.address;
  const square = (await tool('crop_picture', { picture: wide, shape: '1:1', focus_x: 1, shows: '云' })).data;
  expect(square).toMatchObject({ width: 90, height: 90 });
  expect(square.markdown).toBe(`![云](${square.address})`);
  expect(square.address).not.toBe(wide);
  expect(await new Bun.Image(await (await fetch(square.address)).bytes()).metadata()).toMatchObject({ width: 90, height: 90 });
  expect((await fetch(wide)).status).toBe(200);
  expect((await tool('crop_picture', { picture: wide, left: 0.5, top: 0, width: 0.5, height: 1 })).data).toMatchObject({ width: 80, height: 90 });
  expect((await tool('crop_picture', { picture: wide })).error).toContain('shape');
  expect((await tool('crop_picture', { picture: wide, left: 0.5, top: 0, width: 0.6, height: 1 })).error).toContain('within');
  expect((await tool('crop_picture', { picture: wide, shape: 'wide' })).error).toContain('16:9');
  expect((await tool('crop_picture', { picture: dot.address, shape: '1:1' })).error).toContain('Only JPEG');
  await tool('set_post', { post: note.id, slug: 'server-notes', excerpt: '备份', seo_description: '备份' });
  const out = (await tool('publish_post', { post: note.id })).data;
  expect(out.release).toBeTruthy();
  expect((await tool('set_post', { post: note.id, archived: true })).error).toContain('Unpublish it first');
  expect((await tool('set_post', { post: note.id, stage: 'ready' })).error).toContain('Readers have it');
  expect((await tool('unpublish_post', { post: note.id })).data.unpublished).toBe(true);
  // Going out ended its stage.
  expect(app.store.get('post', note.id)).toMatchObject({ status: 'draft', live: null, stage: 'writing', deferred: '' });
  await tool('edit_post', { post: note.id, markdown: '改成四点。' });
  const { versions } = (await tool('list_versions', { post: note.id })).data;
  expect((await tool('read_version', { version: versions.at(-1).version })).data.markdown).toBeString();
  expect((await tool('undo_changes', { post: note.id })).data.taken_back.by).toContain('Butler');
  expect((await tool('undo_changes', { post: note.id })).error).toContain('nothing to take back');
});

test('an agent let into some spaces knows nothing of the others', async () => {
  const store = app.store;
  const by = 'owner';
  store.add('space', 'space-open', { name: '公开笔记', icon: '', kind: 'notes', order: 5, address: '', translation: '' }, by);
  store.add('space', 'space-shut', { name: '私事', icon: '', kind: 'notes', order: 6, address: '', translation: '' }, by);
  const owner = connect();
  await owner.hello();
  owner.tx('note-open-1', { title: '菜谱', space: 'space-open' }, 'create');
  owner.tx('note-shut-1', { title: '体检', space: 'space-shut' }, 'create');
  owner.tx('note-shut-2', { title: '复查', space: 'space-shut', under: 'note-shut-1' }, 'create');
  owner.tx('remark-shut-1', { post: 'note-shut-1', body: 'note-shut-1', text: '看看' }, 'create', undefined, 'remark');
  await until(() => store.get('remark', 'remark-shut-1'));
  owner.socket.close();
  agentKey = ((await (await post('/api/agents', { name: 'Cook', may: 'publish', spaces: ['space-open'] })).json()) as { key: string }).key;

  expect((await tool('list_spaces')).data.spaces).toMatchObject([{ name: '公开笔记', holds: 1 }]);
  expect((await tool('list_posts')).data.posts.map(({ title }: { title: string }) => title)).toEqual(['菜谱']);
  expect((await tool('list_comments')).data.threads).toEqual([]);
  for (const [name, input] of [
    ['read_post', { post: 'note-shut-1' }], ['set_post', { post: 'note-shut-1', title: 'x' }], ['edit_post', { post: 'note-shut-1', markdown: 'x' }],
    ['list_comments', { post: 'note-shut-1' }], ['add_comment', { reply_to: 'remark-shut-1', text: 'x' }], ['resolve_comment', { comment: 'remark-shut-1' }],
    ['delete', { comment: 'remark-shut-1' }], ['delete', { space: '私事' }], ['save_space', { space: 'space-shut', name: 'x' }], ['save_space', { name: '新的' }],
    ['set_post', { post: 'note-open-1', space: '私事' }], ['set_post', { post: 'note-open-1', under: 'note-shut-1' }], ['export_post', { post: 'note-shut-1' }], ['list_versions', { post: 'note-shut-1' }],
  ] as const) expect([name, (await tool(name, input)).error]).not.toEqual([name, null]);
  // Nothing said where: it goes where the agent is.
  const { data } = await tool('create_post', { title: '红烧肉' });
  expect(data).toMatchObject({ kind: 'note', space: '公开笔记' });
});

test('no two spaces go by the same name', async () => {
  const { store } = app;
  const owner = connect();
  await owner.hello();
  const name = async (id: string) => (await until(() => store.get('space', id))).name;
  owner.tx('space-name-1', { name: '厨房', kind: 'notes' }, 'create', undefined, 'space');
  owner.tx('space-name-2', { name: ' 厨 房', kind: 'notes' }, 'create', undefined, 'space');
  owner.tx('space-name-3', { name: '', kind: 'notes' }, 'create', undefined, 'space');
  owner.tx('space-name-4', { name: '', kind: 'site' }, 'create', undefined, 'space');
  expect([await name('space-name-1'), await name('space-name-2'), await name('space-name-3'), await name('space-name-4')]).toEqual(['厨房', '厨 房 2', '笔记', '网站']);
  const refused = async (id: string, set: object) => {
    const tx = owner.tx(id, set, 'update', undefined, 'space');
    return (await until(() => owner.heard.find((message) => message.type === 'refused' && message.tx === tx)) as { reason: string }).reason;
  };
  expect(await refused('space-name-2', { name: '' })).toBe('nameless');
  owner.tx('space-name-2', { name: '文章' }, 'update', undefined, 'space');
  await until(() => store.get('space', 'space-name-2')!.name === '文章 2');
  owner.tx('space-name-2', { name: '厨 房' }, 'update', undefined, 'space');
  await until(() => store.get('space', 'space-name-2')!.name === '厨 房 2');
  agentKey = ((await (await post('/api/agents', { name: 'Namer', may: 'publish' })).json()) as { key: string }).key;
  expect((await tool('save_space', { name: '厨房' })).error).toContain('goes by that name');
  expect((await tool('save_space', { space: '厨 房 2', name: 'KITCHEN' })).error).toBeNull();
  expect((await tool('save_space', { name: 'kitchen' })).error).toContain('goes by that name');
  for (const id of ['space-name-1', 'space-name-2', 'space-name-3', 'space-name-4']) await tool('delete', { space: id });
  owner.socket.close();

  // Those that went by the same name before get one each.
  const old = openDatabase(':memory:');
  const { Store } = await import('#core/server/store.ts');
  const first = new Store(old);
  first.set('settings', 'settings', { languages: ['zh'] });
  for (const id of ['space-old-1', 'space-old-2', 'space-old-3']) first.add('space', id, { name: id.endsWith('3') ? '日记' : '', icon: '', kind: 'notes', order: 1 });
  expect(new Store(old).list('space').map((space) => space.name)).toEqual(['', '笔记', '笔记 2', '日记']);
});

test('each site has its own address, hook and key, and reads only what is its own', async () => {
  const store = app.store;
  const by = 'owner';
  const id = 'post-second-1';
  const elsewhere = `http://localhost:${site.port}`;
  store.add('space', 'space-second', { name: '第二站', icon: '', kind: 'site', order: 3, address: '', translation: '', draft: '' }, by);
  const owner = connect();
  await owner.hello();
  owner.tx(id, { title: '另一处', space: 'space-second', slug: 'both-sites', lang: 'zh', langs: [] }, 'create');
  await until(() => store.get('post', id));
  owner.socket.close();
  agentKey = ((await (await post('/api/agents', { name: 'Courier', may: 'publish' })).json()) as { key: string }).key;
  await tool('edit_post', { post: id, markdown: '这边只有这一篇。' });
  const { data: first } = await tool('create_post', { title: '头一处', space: store.settings.name, markdown: '那边的一篇。' });
  await tool('set_post', { post: first.id, slug: 'both-sites' });
  expect(await (await post(`/api/posts/${first.id}/publish`)).json()).toHaveProperty('release');

  const links = async () => ((await (await call('/api/sites')).json()) as { sites: { space: string; hook: string | null; key: boolean; own: object; outlet: object | null; ghost: string | null; notices: object[] }[] }).sites.find(({ space }) => space === 'space-second');
  const patch = (space: string, hook: string) => call(`/api/sites/${space}`, { method: 'PATCH', body: JSON.stringify({ hook }) });
  expect((await fetch(`${origin}/api/sites`)).status).toBe(401);
  expect(await links()).toEqual({ space: 'space-second', hook: null, key: false, own: { hook: false, key: false }, outlet: null, ghost: null, notices: [] });
  expect((await patch('space-second', 'javascript:alert(1)')).status).toBe(400);
  expect((await patch('space-open', `${elsewhere}/hook`)).status).toBe(404);
  // The address of a hook is not told in full again.
  expect(await (await patch('space-second', `${elsewhere}/second/a-long-secret-9f3K`)).json()).toMatchObject({ hook: `localhost:${site.port}`, own: { hook: true } });

  const { key } = (await (await post('/api/sites/space-second/key')).json()) as { key: string };
  expect(await links()).toMatchObject({ key: true, own: { key: true } });
  expect(JSON.stringify(store.all())).not.toContain(key);
  const out = (await (await post(`/api/posts/${id}/publish`)).json()) as { release: string };
  const { release } = out;
  expect(out).not.toHaveProperty('issues');
  await until(() => store.get('release', release)?.state === 'live');
  const hook = hooks.at(-1)!;
  expect(hook.path).toBe('/second/a-long-secret-9f3K');
  expect(hook.signature).toBe(`sha256=${new Bun.CryptoHasher('sha256', key).update(hook.body).digest('hex')}`);
  expect(store.get('release', release)).toMatchObject({ space: 'space-second', url: `${origin}/read/~space-second/both-sites` });

  const ask = (path: string, token: string, init: RequestInit = {}) => fetch(`${origin}/api/site/${path}`, { ...init, headers: { authorization: `Bearer ${token}` } });
  const read = async (path: string, token: string) => (await (await ask(path, token)).json()) as { posts: { id: string }[]; post: { id: string } };
  expect((await read('posts', key)).posts.map((entry) => entry.id)).toEqual([id]);
  expect((await read('posts', 'secret')).posts.map((entry) => entry.id)).not.toContain(id);
  // The same address on both, and each gets its own.
  expect((await read('posts/both-sites', key)).post.id).toBe(id);
  expect((await read('posts/both-sites', 'secret')).post.id).toBe(first.id);
  expect((await ask(`posts/${first.id}`, key)).status).toBe(404);
  expect((await ask(`releases/${release}`, 'secret', { method: 'POST', body: '{"state":"failed"}' })).status).toBe(404);
  expect((await ask(`releases/${release}`, key, { method: 'POST', body: '{"state":"failed"}' })).status).toBe(200);

  // Put in order by hand, a site hears of the order, and of what lies under what among those that are out.
  const { data: chapter } = await tool('create_post', { title: 'Between', space: '第二站', slug: 'between' });
  store.set('space', 'space-second', { sort: 'hand' }, by);
  const { data: inside } = await tool('create_post', { title: '里面', under: chapter.id, slug: 'inside', excerpt: '里面。', markdown: '里面。' });
  const { data: before } = await tool('create_post', { title: '前面', space: '第二站', order: -1, slug: 'before', excerpt: '前面。', markdown: '前面。' });
  await tool('set_post', { post: chapter.id, under: id });
  for (const { id: one } of [inside, before]) expect(await (await post(`/api/posts/${one}/publish`)).json()).toHaveProperty('release');
  expect((await read('posts', key)).posts).toMatchObject([{ id: before.id, under: '' }, { id, under: '' }, { id: inside.id, under: id }]);
  expect(await (await call('/read/~space-second')).text()).toMatch(/前面<\/a><\/li><li><a[^>]*>另一处<\/a><ul><li><a[^>]*>里面/u);
  store.set('space', 'space-second', { sort: 'date' }, by);
  expect((await read('posts', key)).posts[0]).not.toHaveProperty('under');
  for (const one of [inside, before]) await tool('unpublish_post', { post: one.id });
  for (const one of [inside, chapter, before]) await tool('delete', { post: one.id });

  store.set('space', 'space-second', { address: 'https://second.example/{slug}', draft: 'https://second.example/draft/{key}/{lang}' }, by);
  const { url } = (await (await post(`/api/posts/${id}/draft`)).json()) as { url: string };
  expect(url).toStartWith('https://second.example/draft/');
  const ticket = new URL(url).pathname.split('/')[2]!;
  expect((await ask(`drafts/${ticket}`, 'secret')).status).toBe(404);
  expect((await ask(`drafts/${ticket}`, key)).status).toBe(200);
  expect((await post(`/api/posts/${first.id}/draft`).then((answer) => answer.json()) as { url: string }).url).toStartWith(`${origin}/draft/`);

  // A new key does not end the one before until the site has it. An agent can do all of it, but not point inside the network.
  expect((await tool('connect_site', { space: '第二站', hook: 'http://127.0.0.1:9/x' })).error).toContain('out on the web');
  const { data } = await tool('connect_site', { space: '第二站', new_key: true });
  expect(data).toMatchObject({ name: '第二站', address: 'https://second.example/{slug}', key: true, reads_from: `${origin}/api/site/posts` });
  expect((await ask('posts', key)).status).toBe(200);
  expect((await ask('posts', data.new_key)).status).toBe(200);
  expect((await tool('connect_site', { space: '公开笔记' })).error).toContain('does not go out');
  expect((await tool('connect_site', { space: '第二站', hook: '' })).data).toMatchObject({ hook: null });
  await tool('unpublish_post', { post: first.id });
  await tool('unpublish_post', { post: id });
  await tool('delete', { post: id });
  await tool('delete', { space: '第二站' });
  expect((await ask('posts', data.new_key)).status).toBe(401);
});

test('a note is read by whoever has its link, and guests speak under a name they give', async () => {
  const id = 'note-lent-1';
  const store = app.store;
  if (!store.get('space', 'space-lent')) store.add('space', 'space-lent', { name: '手册', icon: '', kind: 'notes', order: 9, address: '', translation: '' }, 'owner');
  const owner = connect();
  await owner.hello();
  owner.tx(id, { title: '出门前', space: 'space-lent', lang: 'zh', langs: [] }, 'create');
  await until(() => store.get('post', id));
  agentKey = ((await (await post('/api/agents', { name: 'Porter', may: 'publish' })).json()) as { key: string }).key;
  await tool('edit_post', { post: id, markdown: '这句会删掉。' });
  await tool('edit_post', { post: id, markdown: '关好窗户，带上钥匙。\n\n煤气也要关。' });
  // What the owner and agents say to each other is not for guests.
  await tool('add_comment', { post: id, on: '带上钥匙', text: '备用的在抽屉里' });

  const share = async (open: boolean, remarks?: boolean) => ((await (await post(`/api/posts/${id}/share`, { open, remarks })).json()) as { shared: { key: string; remarks: boolean } | null }).shared;
  const first = (await share(true))!;
  expect(first).toMatchObject({ remarks: true });
  expect((await share(true, true))!.key).toBe(first.key);
  expect((await post('/api/posts/post-none-1/share', { open: true })).status).toBe(404);

  let guest = '';
  const at = (key: string, path = '', init: RequestInit = {}, as = guest) => fetch(`${origin}/api/note/${key}${path}`, { ...init, headers: { cookie: as, ...init.headers as Record<string, string> } });
  const say = (body: object, as = guest) => at(first.key, '/remarks', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), ...body }) }, as);
  const look = async (as = guest) => await (await at(first.key, '', {}, as)).json() as import('#core/shared/protocol.ts').GuestNote;

  const seen = await look();
  expect(seen).toMatchObject({ note: { title: '出门前' }, me: null, remarks: [] });
  expect(JSON.stringify(seen.text)).toContain('煤气也要关。');
  expect(JSON.stringify(seen)).not.toContain('这句会删掉');
  expect(JSON.stringify(seen)).not.toContain('抽屉');
  const tag = (await at(first.key)).headers.get('etag')!;
  expect((await at(first.key, '', { headers: { 'if-none-match': tag } })).status).toBe(304);

  // Where they saw it, or where those words are by now.
  const { findPlace } = await import('#text/places.ts');
  const place = { at: { from: 16, to: 20 }, quote: '带上钥匙' };
  expect(await (await say({ text: '车钥匙呢？', ...place })).json()).toEqual({ error: 'name' });
  const said = await say({ text: '车钥匙呢？', name: ' 小林\n', ...place });
  expect(said.status).toBe(201);
  guest = said.headers.get('set-cookie')!.split(';')[0]!;
  const remark = store.list('remark').find((entry) => entry.by === 'guest')!;
  expect(remark).toMatchObject({ post: id, text: '车钥匙呢？', quote: '带上钥匙', guest: { name: '小林' }, edit: null });
  const doc = store.doc(id);
  expect(findPlace(app.texts.fragment(doc), app.texts.read(doc), remark)).toEqual({ from: 6, to: 10 });

  // The owner answers there, and an agent is told it is a guest it hears.
  owner.tx('remark-to-guest', { post: id, body: id, parent: remark.id, text: '也带上' }, 'create', undefined, 'remark');
  await until(() => store.get('remark', 'remark-to-guest'));
  const { remarks, me } = await look();
  expect(me).toBe('小林');
  expect(remarks).toMatchObject([{ text: '车钥匙呢？', guest: { id: 'me', name: '小林' } }, { text: '也带上', by: 'owner', guest: null }]);
  const mine = remarks![0]!;
  expect(mine.at).toEqual({ from: 6, to: 10 });
  const { threads } = (await tool('list_comments', { post: id })).data;
  expect(threads.find((thread: { comment: string }) => thread.comment === remark.id)).toMatchObject({ by: 'guest', guest: '小林' });

  expect((await tool('read_post', { post: id })).data.shared.url).toBe(`${origin}/n/${first.key}`);
  agentKey = ((await (await post('/api/agents', { name: 'Clerk', may: 'write' })).json()) as { key: string }).key;
  expect((await tool('add_comment', { reply_to: remark.id, text: '好' })).error).toContain('Leave it to the owner');
  expect((await tool('publish', { post: id, link: true })).error).toContain('does not let you');

  // One guest cannot speak for another, nor take away what the owner said.
  const other = (await say({ text: '伞', name: '阿周' }, '')).headers.get('set-cookie')!.split(';')[0]!;
  const change = (method: string, which: string, as: string) => at(first.key, `/remarks/${which}`, { method, body: JSON.stringify({ text: '改' }) }, as);
  expect((await change('PATCH', remark.id, other)).status).toBe(400);
  expect((await change('PATCH', remark.id, guest)).status).toBe(200);
  expect((await change('DELETE', remark.id, guest)).status).toBe(400);
  expect((await change('DELETE', 'remark-to-guest', guest)).status).toBe(400);
  expect((await look(other)).remarks!.map(({ guest: by }) => by?.id ?? null)).toEqual(['guest-1', null, 'me']);
  expect((await at(first.key, '/remarks', { method: 'POST', headers: { origin: 'https://elsewhere.example' }, body: '{}' })).status).toBe(403);
  expect((await say({ text: 'x', parent: store.list('remark').find((entry) => entry.by === 'Porter')!.id })).status).toBe(400);
  for (let i = 0; i < 9; i += 1) await say({ text: `第 ${i} 句` });
  expect((await say({ text: '太快了' })).status).toBe(429);

  // Closed for words, then closed altogether. It is the same link all along.
  await share(true, false);
  expect((await look()).remarks).toBeNull();
  expect((await say({ text: 'x' }, other)).status).toBe(400);
  await share(false);
  expect((await at(first.key)).status).toBe(403);
  expect((await share(true))!.key).toBe(first.key);
  // A site's post is not lent out.
  owner.tx(id, { archivedAt: new Date().toISOString() });
  await until(() => store.get('post', id)!.archivedAt);
  expect((await at(store.get('post', id)!.shared!.key)).status).toBe(404);
  owner.socket.close();
});

// --- An agent hears the owner ---------------------------------------------------------

/** One request as clients of today make it. */
const events = (method: string, params: Record<string, unknown> = {}, signal?: AbortSignal) => fetch(`${origin}/mcp`, {
  method: 'POST', signal,
  headers: { authorization: `Bearer ${agentKey}`, 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method, ...(params.name ? { 'Mcp-Name': String(params.name) } : {}) },
  body: JSON.stringify({ jsonrpc: '2.0', id: 'ear', method, params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } } }),
});
type Told = { eventId: string; name: string; data: Record<string, unknown>; cursor: string };
const ask = async (method: string, params: Record<string, unknown> = {}) => (await (await events(method, params)).json()) as { result: Record<string, unknown> & { events: Told[]; cursor: string }; error?: { code: number; data: object } };
const HEAR = { name: 'comment.created', arguments: {} };

async function withNote(name: string, may = 'suggest') {
  const made = ((await (await post('/api/agents', { name, may })).json()) as { key: string; agent: { id: string } });
  agentKey = made.key;
  const owner = connect();
  await owner.hello();
  const id = crypto.randomUUID();
  owner.tx(id, { title: '听' }, 'create');
  await until(() => app.store.get('post', id));
  const say = async (text: string, asks: string | null = name, parent: string | null = null) => {
    const remark = crypto.randomUUID();
    owner.tx(remark, { post: id, body: id, text, asks, parent }, 'create', undefined, 'remark');
    await until(() => app.store.get('remark', remark));
    return remark;
  };
  const listens = () => owner.heard.filter((message) => message.type === 'agents').at(-1)!.agents.find((agent) => agent.name === name)?.listens;
  return { id, owner, say, listens, agent: made.agent.id };
}

test('an agent that asks again and again is given what is put to it, once', async () => {
  const { id, owner, say, listens } = await withNote('Poller');
  expect(listens()).toBe(false);
  const found = (await ask('server/discover')).result;
  expect(found.capabilities).toMatchObject({ extensions: { 'io.modelcontextprotocol/events': {} } });
  const [event] = (await ask('events/list')).result.events as unknown as { name: string; delivery: string[] }[];
  expect(event).toMatchObject({ name: 'comment.created', delivery: ['push', 'poll', 'webhook'] });

  await say('说在听之前');
  const start = (await ask('events/poll', { ...HEAR, cursor: null })).result;
  expect(start).toMatchObject({ resultType: 'complete', events: [], truncated: false, hasMore: false });
  await until(() => listens());

  const mine = await say('这句怎么改');
  await say('给别人的', 'Somebody');
  await say('只是记一下', null);
  const next = (await ask('events/poll', { ...HEAR, cursor: start.cursor })).result;
  expect(next.events).toMatchObject([{ eventId: `evt_${mine}`, name: 'comment.created', data: { comment: mine, thread: mine, post: id, title: '听', by: 'owner', for: 'Poller', text: '这句怎么改', url: `${origin}/p/${id}` } }]);
  expect(app.store.get('remark', mine)!.heard).toBeTruthy();
  expect((await ask('events/poll', { ...HEAR, cursor: next.cursor })).result.events).toEqual([]);
  // All of it, a part at a time.
  const all = { ...HEAR, arguments: { post: id, all: true } };
  const part = (await ask('events/poll', { ...all, cursor: start.cursor, maxEvents: 2 })).result;
  expect(part).toMatchObject({ hasMore: true, nextPollMs: 0 });
  expect((await ask('events/poll', { ...all, cursor: part.cursor })).result.events.map(({ data }) => data.text)).toEqual(['只是记一下']);

  // Nothing older than it wants, and a place that is not ours begins anew.
  await Bun.sleep(5);
  expect((await ask('events/poll', { ...HEAR, cursor: start.cursor, maxAgeMs: 1 })).result).toMatchObject({ events: [], truncated: true });
  expect((await ask('events/poll', { ...HEAR, cursor: 'elsewhere.4' })).result).toMatchObject({ events: [], truncated: true });

  expect((await ask('events/poll', { name: 'post.eaten' })).error!.code).toBe(-32023);
  expect((await ask('events/poll', { ...HEAR, arguments: { post: 'nowhere' } })).error!.code).toBe(-32602);
  expect((await ask('events/poll', { ...HEAR, arguments: { color: 'red' } })).error!.code).toBe(-32602);
  owner.socket.close();
});

test('an agent that holds the line open hears each comment as it is made', async () => {
  const { id, owner, say, listens, agent } = await withNote('Listener');
  const before = (await ask('events/poll', { ...HEAR, cursor: null })).result.cursor;
  const missed = await say('断线时说的');
  const line = new AbortController();
  const open = async (params: object, signal?: AbortSignal) => {
    const response = await events('events/stream', { ...HEAR, ...params }, signal);
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    const got: { id?: string; method?: string; params: { cursor: string; data: { comment: string; text: string }; error?: object; _meta: object }; result?: object }[] = [];
    const over = (async () => { for await (const chunk of response.body!.pipeThrough(new TextDecoderStream() as never) as unknown as AsyncIterable<string>) got.push(...chunk.split('\n\n').filter(Boolean).map((frame) => JSON.parse(frame.slice(6)))); })().catch(() => undefined);
    return { got, over };
  };
  const { got } = await open({ cursor: before }, line.signal);
  await until(() => got.length === 2);
  expect(got[0]).toMatchObject({ method: 'notifications/events/active', params: { truncated: false, heartbeatMs: 25_000, _meta: { 'io.modelcontextprotocol/subscriptionId': 'ear' } } });
  expect(got[1]!.params.data.comment).toBe(missed);
  await until(() => listens());

  const now = await say('现在说的');
  await until(() => got.length === 3);
  expect(got[2]).toMatchObject({ method: 'notifications/events/event', params: { data: { comment: now } } });
  // The page hears of the comment first, and then that it arrived.
  const seen = () => owner.heard.flatMap((message) => (message.type === 'sync' ? message.actions : [])).filter(({ record }) => record === now);
  const news = await until(() => seen().some(({ op }) => op === 'update') && seen());
  expect(news.slice(0, 2).map(({ op }) => op)).toEqual(['create', 'update']);
  expect(news[1]!.set.heard).toBeTruthy();

  // It answers, and what the owner says to that reaches it too.
  await tool('add_comment', { reply_to: now, text: '改短一点' });
  const answer = await say('好', 'Listener', now);
  await until(() => got.length === 4);
  expect(got[3]!.params.data).toMatchObject({ comment: answer, thread: now });
  expect((await tool('list_comments', { for_me: true })).data.threads.map(({ comment }: { comment: string }) => comment).sort()).toEqual([missed, now].sort());
  await tool('add_comment', { reply_to: now, text: '改了' });
  expect((await tool('list_comments', { post: id, for_me: true })).data.threads).toMatchObject([{ comment: missed, for: 'Listener' }]);

  line.abort();
  // Sent away, it is told so and the line is closed.
  const last = await open({});
  await until(() => last.got.length === 1);
  await call(`/api/agents/${agent}`, { method: 'DELETE' });
  await last.over;
  expect(last.got.slice(1)).toMatchObject([{ method: 'notifications/events/terminated', params: { error: { code: -32024 } } }, { id: 'ear', result: { resultType: 'complete' } }]);
  await until(() => listens() === undefined);
  owner.socket.close();
});

test('an agent that waits at an address is written to there, signed, once it said it wants that', async () => {
  const { owner, say, listens, agent } = await withNote('Hooked');
  const key = Buffer.alloc(32, 7);
  const hook = (more: object = {}, delivery: object = {}) => ({ ...HEAR, delivery: { mode: 'webhook', url: 'https://ears.example/one', secret: `whsec_${key.toString('base64')}`, ...delivery }, cursor: null, ...more });
  const signed = ({ headers, body }: (typeof ears)[number]) => headers['webhook-signature'] === `v1,${createHmac('sha256', key).update(`${headers['webhook-id']}.${headers['webhook-timestamp']}.${body}`).digest('base64')}`;

  expect((await ask('events/subscribe', hook({}, { url: 'http://ears.example/one' }))).error!.code).toBe(-32602);
  expect((await ask('events/subscribe', hook({}, { secret: 'whsec_c2hvcnQ=' }))).error!.code).toBe(-32602);
  expect((await ask('events/subscribe', hook({}, { mode: 'push' }))).error!.code).toBe(-32026);
  ear = () => ({ status: 200, text: '{"challenge":"guess"}' });
  expect((await ask('events/subscribe', hook())).error).toMatchObject({ code: -32027, data: { reason: 'challenge_failed' } });
  expect(listens()).toBe(false);

  ear = (_url, body) => ({ status: 200, text: body });
  ears.length = 0;
  const { result } = await ask('events/subscribe', hook({ ttlMs: null }));
  expect(ears).toHaveLength(1);
  expect(JSON.parse(ears[0]!.body)).toMatchObject({ type: 'verification' });
  expect(signed(ears[0]!)).toBe(true);
  expect(result).toMatchObject({ id: ears[0]!.headers['X-MCP-Subscription-Id'], truncated: false });
  expect(Date.parse(String(result.refreshBefore))).toBeGreaterThan(Date.now());
  await until(() => listens());

  // It fails twice, and the third time it arrives under the same name.
  let fails = 2;
  ear = (_url, body) => ({ status: fails-- > 0 ? 503 : 200, text: body });
  const said = await say('在吗');
  await until(() => app.store.get('remark', said)!.heard);
  const tries = ears.slice(1);
  expect(tries).toHaveLength(3);
  expect(new Set(tries.map(({ headers }) => headers['webhook-id'])).size).toBe(1);
  expect(tries.every(signed)).toBe(true);
  expect(JSON.parse(tries[2]!.body)).toMatchObject({ eventId: tries[2]!.headers['webhook-id'], name: 'comment.created', data: { comment: said, text: '在吗' } });
  await until(() => listens());

  // Renewed with its keys in another order it is the same one, and is not asked to prove itself again.
  const again = await ask('events/subscribe', hook());
  expect(again.result).toMatchObject({ id: result.id, deliveryStatus: { active: true, lastError: null } });
  expect(ears).toHaveLength(4);

  // Given up in the end, and shown as somebody who does not listen.
  ear = () => ({ status: 500, text: '' });
  const lost = await say('还在吗');
  await until(() => ears.length === 7);
  await until(() => listens() === false);
  await Bun.sleep(40);
  expect(ears).toHaveLength(7);
  expect(app.store.get('remark', lost)!.heard).toBeNull();
  expect((await ask('events/subscribe', hook())).result.deliveryStatus).toMatchObject({ active: false, lastError: 'http_5xx' });

  expect((await ask('events/unsubscribe', hook())).result).toMatchObject({ resultType: 'complete' });
  expect((await ask('events/unsubscribe', hook())).error!.code).toBe(-32023);
  ear = (_url, body) => ({ status: 200, text: body });
  await ask('events/subscribe', hook());
  await call(`/api/agents/${agent}`, { method: 'DELETE' });
  await until(() => ears.at(-1)!.body.includes('terminated'));
  owner.socket.close();
});

test('an agent whose client knows no events can wait for a comment', async () => {
  const { owner, say, listens } = await withNote('Waiter');
  const early = await say('先说的');
  expect((await tool('wait_for_comments')).data.threads).toMatchObject([{ comment: early, text: '先说的' }]);
  const waiting = tool('wait_for_comments', { seconds: 5 });
  await until(() => listens());
  const now = await say('后说的');
  expect((await waiting).data.threads.map(({ comment }: { comment: string }) => comment)).toEqual([now]);
  expect((await tool('wait_for_comments', { seconds: 1 })).data).toMatchObject({ threads: [], note: expect.stringContaining('again') });
  expect((await tool('list_comments', { for_me: true })).data.threads).toHaveLength(2);
  owner.socket.close();
});

test('single things can be taken from an agent, and stay taken', async () => {
  const made = (await (await post('/api/agents', { name: 'Porteress', may: 'publish' })).json()) as { key: string; agent: { id: string } };
  agentKey = made.key;
  const verbs = async () => (await mcp('tools/list')).result.tools as unknown as { name: string; inputSchema: { properties: object } }[];
  const names = async () => (await verbs()).map((entry) => entry.name);
  expect(await names()).toEqual(expect.arrayContaining(['delete', 'set_up', 'publish', 'write']));
  const allow = (leave: object) => call(`/api/agents/${made.agent.id}`, { method: 'PATCH', body: JSON.stringify(leave) });

  expect((await allow({ without: ['delete', 'manage'] })).status).toBe(200);
  let now = await names();
  expect(now).not.toContain('delete');
  // Tags are for whoever writes.
  expect((await verbs()).find(({ name }) => name === 'set_up')!.inputSchema.properties).toMatchObject({ what: { enum: ['tag'] } });
  for (const gone of ['set_settings', 'save_space', 'connect_storage', 'save_block']) expect(JSON.stringify(await mcp('tools/call', { name: gone, arguments: {} }))).toContain('No tool');
  expect(now).toEqual(expect.arrayContaining(['publish', 'write']));
  expect(JSON.stringify(await mcp('tools/call', { name: 'delete', arguments: { tag: 'x' } }))).toContain('No tool');

  // It may still ask for what it may not do.
  await allow({ without: ['publish'] });
  now = await names();
  expect(now).toEqual(expect.arrayContaining(['publish', 'delete']));
  expect((await verbs()).find(({ name }) => name === 'publish')!.inputSchema.properties).not.toHaveProperty('off');

  // Changing something else does not give it back.
  await allow({ spaces: null });
  const known = async () => ((await (await call('/api/agents')).json()) as { agents: { name: string; may: string; without: string[] }[] }).agents.find(({ name }) => name === 'Porteress');
  expect(await known()).toMatchObject({ may: 'publish', without: ['publish'] });
  expect((await allow({ without: ['read'] })).status).not.toBe(200);
  expect((await allow({ without: ['all'] })).status).not.toBe(200);
});

test('a post goes to its current site with the title the owner reviewed', async () => {
  const { store, texts } = app;
  const id = 'post-moved-sighting';
  const from = 'space-sighting-from';
  const into = 'space-sighting-into';
  store.add('space', from, { name: 'Old site', kind: 'site' });
  store.add('space', into, { name: 'New site', kind: 'site' });
  const change = (op: 'create' | 'update', set: Record<string, unknown>) => store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op, set, at: new Date().toISOString() });
  change('create', { space: from, title: 'Reviewed title', slug: 'previous-address', lang: 'en', langs: [] });
  store.write(id, texts.difference(store.doc(id), texts.piece('A paragraph for readers.'))!);
  const sync = store.last();
  change('update', { space: into, title: 'Draft title', slug: 'current-address' });
  expect(store.get('post', id)).toMatchObject({ space: into, slug: 'current-address' });

  const response = await post(`/api/posts/${id}/publish`, { seen: { sync } });
  expect(response.status).toBe(200);
  const { release } = await response.json() as { release: string };
  const url = `${origin}/read/~${into}/current-address`;
  expect(store.get('release', release)).toMatchObject({ post: id, space: into, url });
  expect(await (await fetch(url)).text()).toContain('<title>Reviewed title</title>');
  expect((await fetch(`${origin}/read/~${from}/previous-address`)).status).toBe(404);
});

test('a move or a sign-out during preparation stops publication', async () => {
  const { store, texts, releases, auth } = app;
  const id = 'post-waiting-release';
  const space = 'space-waiting-release';
  store.add('space', space, { name: 'Next site', kind: 'site' });
  store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title: 'Waiting', slug: 'waiting', lang: 'en' }, at: new Date().toISOString() });
  store.write(id, texts.difference(store.doc(id), texts.piece('A paragraph for readers.'))!);
  const ready = releases.ready;
  try {
    releases.ready = async () => { store.set('post', id, { space }); };
    expect((await post(`/api/posts/${id}/publish`)).status).toBe(409);
    store.set('post', id, { publishedAt: '2020-02-02T00:00:00.000Z' });
    for (const action of ['publish', 'schedule', 'adopt']) {
      const login = await post('/api/login/link', { code: auth.makeLink().split('#')[1] });
      const other = login.headers.get('set-cookie')!.split(';')[0]!;
      const session = auth.sessionOf(new Request(origin, { headers: { cookie: other } }))!;
      releases.ready = async () => { auth.endSession(session, 'owner'); };
      const response = await post(`/api/posts/${id}/${action}`, { at: new Date(Date.now() + 60_000).toISOString() }, { cookie: other });
      if (action === 'adopt') expect(await response.json()).toEqual({ ok: false });
      else expect(response.status).toBe(404);
      expect(store.get('post', id)).toMatchObject({ live: null, due: null });
    }
  } finally { releases.ready = ready; }
});
