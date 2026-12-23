// What somebody sets up once: how they like it here, the copies of everything,
// and the sites they have already.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';

import { feedAt, nextOf, readSite, siteAt } from '#core/server/face.ts';
import type { FromServer } from '#core/shared/protocol.ts';
import { NEW_PREFS, prefsTrouble, readPrefs, textSize, type Prefs } from '#core/shared/prefs.ts';
import { smart } from '#core/shared/text/quotes.ts';
import { Place } from './fakes.ts';

const at = new Place();
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start({ copies: true }); });
afterAll(() => at.stop());

const ask = (method: string, path: string, body?: unknown, cookie = at.cookie) =>
  fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const call = async (...given: Parameters<typeof ask>) => { const answer = await ask(...given); return { status: answer.status, data: await answer.json() as any }; };

/** One page of somebody's, and how it was last told they like it. */
async function page(cookie = at.cookie) {
  const heard: FromServer[] = [];
  const socket = new WebSocket(`${at.origin.replace('http', 'ws')}/sync`, { headers: { cookie, origin: at.origin } } as never);
  socket.onmessage = ({ data }) => { if (typeof data === 'string') heard.push(JSON.parse(data) as FromServer); };
  await new Promise((open) => { socket.onopen = open; });
  socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: 99 }));
  const likes = () => heard.findLast((message) => message.type === 'prefs')?.prefs;
  await until(likes);
  return { likes, close: () => socket.close() };
}
async function until(is: () => unknown): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) { if (is()) return; await Bun.sleep(10); }
  throw new Error('It never came to that.');
}
async function agent(name: string, leave: object) {
  const { data: { key, agent: { id } } } = await call('POST', 'agents', { name, may: 'write' });
  expect((await call('PATCH', `agents/${id}`, leave)).status).toBe(200);
  return async (method: string, params: object = {}) => {
    const { result, error } = await (await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json() as any;
    if (method === 'tools/list') return result.tools as any;
    if (error) return error.message as string;
    const { text } = result.content[0];
    return result.isError ? text as string : JSON.parse(text);
  };
}

// --- How somebody likes it ---------------------------------------------------------------

test('only what is known and good is taken in', () => {
  expect(prefsTrouble({ size: 18, leading: 1.4, font: null, accent: '#4c62b8', opens: 'new', author: null })).toBeNull();
  for (const [name, value] of [['size', 40], ['size', '18'], ['size', Number.NaN], ['leading', 1], ['font', 'comic'], ['accent', 'red'], ['opens', 'settings'], ['list', 1], ['dense', true], ['author', ''], ['colour', 'x'], ['constructor', true]] as const) {
    expect([name, prefsTrouble({ [name]: value })]).toEqual([name, expect.stringContaining(name)]);
  }
  // Kept by a version that knew other things, or by hand.
  expect(readPrefs({ size: 20, focus: 'word', gone: 1 })).toEqual({ ...NEW_PREFS, size: 20 });
  for (const [before, now] of [
    [{ dense: true, tags: false }, { list: 'compact' }], [{ covers: false }, { list: 'compact' }], [{ covers: false, openings: false }, { list: 'titles' }], [{ dense: true, list: 'full' }, { list: 'full' }],
    [{ typewriter: true }, { focus: 'typewriter' }], [{ typewriter: true, focus: 'off' }, { focus: 'typewriter' }], [{ typewriter: true, focus: 'sentence' }, { focus: 'sentence' }], [{ typewriter: false }, {}],
  ] as const) expect([before, readPrefs(before)]).toEqual([before, { ...NEW_PREFS, ...now }]);
  for (const nothing of [null, undefined, 'x', 3, []]) expect(readPrefs(nothing)).toEqual(NEW_PREFS);
  // On a phone as on a computer, until it is chosen there.
  expect([{}, { text: '19' }, { text: '99' }].map((touch) => [textSize({ ...NEW_PREFS, size: 17, touch }, 'touch'), textSize({ ...NEW_PREFS, size: 17, touch }, 'desk')])).toEqual([[17, 17], [19, 17], [17, 17]]);
  for (const [code, good] of [['c++', true], [null, true], ['', false], ['js title="a"', false], [3, false]] as const) expect([code, prefsTrouble({ code }) === null]).toEqual([code, good]);
  expect(prefsTrouble({ hidden: ['drafts', 'demo-notes'], desk: { theme: 'dark', 'width:side': '264' }, touch: {} })).toBeNull();
  for (const set of [{ hidden: 'drafts' }, { hidden: [1] }, { hidden: [''] }, { desk: [] }, { desk: { folds: 'x' } }, { desk: { theme: 1 } }, { touch: { theme: '<b>' } }]) expect(prefsTrouble(set)).not.toBeNull();
});

test('each has their own, and every page of theirs hears of it', async () => {
  const guest = await at.invite({ may: 'write' });
  const [one, two, theirs] = [await page(), await page(), await page(guest.cookie)];
  expect(one.likes()).toEqual(NEW_PREFS);
  expect((await call('PATCH', 'account/prefs', { size: 19, focus: 'sentence' })).status).toBe(200);
  await until(() => one.likes()!.size === 19 && two.likes()!.size === 19);
  expect((await call('PATCH', 'account/prefs', { font: 'kai', list: 'compact' }, guest.cookie)).status).toBe(200);
  await until(() => theirs.likes()!.list === 'compact');
  expect(theirs.likes()).toEqual({ ...NEW_PREFS, font: 'kai', list: 'compact' });
  expect(two.likes()).toEqual({ ...NEW_PREFS, size: 19, focus: 'sentence' });

  // One wrong thing and none of it is done.
  expect(await call('PATCH', 'account/prefs', { size: 15, font: 'comic' })).toMatchObject({ status: 400, data: { error: expect.stringContaining('font') } });
  // Null is a choice too: as the library has it.
  await call('PATCH', 'account/prefs', { font: null }, guest.cookie);
  await until(() => theirs.likes()!.font === null);
  // Two cannot go by the same keys, also when the first was chosen before.
  expect((await call('PATCH', 'account/prefs', { keys: { bold: '⌘⌥B' } })).status).toBe(200);
  expect(await call('PATCH', 'account/prefs', { keys: { italic: '⌘⌥B' } })).toMatchObject({ status: 400, data: { error: expect.stringContaining('bold and italic') } });
  expect((await call('PATCH', 'account/prefs', { keys: { bold: null, italic: '⌘⌥B' } })).status).toBe(200);
  await until(() => two.likes()!.keys.italic === '⌘⌥B');
  expect(two.likes()!.keys).toEqual({ italic: '⌘⌥B' });
  for (const each of [one, two, theirs]) each.close();
  // It is there for the next screen.
  const next = await page();
  expect(next.likes()).toMatchObject({ size: 19, focus: 'sentence' });
  next.close();
  expect((await ask('PATCH', 'account/prefs', { size: 15 }, '')).status).toBe(401);
});

test('an agent can set it for the owner, with leave and for the whole library', async () => {
  const wren = await agent('Wren', { may: 'publish' });
  const { can_set: properties } = await wren('tools/call', { name: 'read', arguments: { setup: 'preferences' } });
  // Every one of them has a name there.
  // Without what is remembered by itself: `desk`, `touch`, `folds`, `recent` and `code`.
  expect(Object.keys(properties)).toHaveLength(Object.keys(NEW_PREFS).length - 5);
  const now = await wren('tools/call', { name: 'set_preferences', arguments: { text_size: 17, post_list: 'titles' } });
  expect(now).toMatchObject({ text_size: 17, post_list: 'titles', focus: 'sentence' });
  expect(Object.keys(now).sort()).toEqual(Object.keys(properties).sort());
  const owner = await page();
  expect(owner.likes()).toMatchObject({ size: 17, list: 'titles', focus: 'sentence' } satisfies Partial<Prefs>);
  owner.close();
  expect(await wren('tools/call', { name: 'set_preferences', arguments: { line_height: 9 } })).toContain('1.4 to 2.2');

  const rail = await agent('Rail', { may: 'publish', spaces: ['default'] });
  for (const [name, input] of [['set_preferences', { text_size: 20 }], ['set_backups', { every: 'off' }]] as const) expect(await rail('tools/call', { name, arguments: input })).toContain('some spaces');
  const { inputSchema: { properties: { what } } } = (await (await agent('Snipe', { may: 'write' }))('tools/list')).find(({ name }: { name: string }) => name === 'set_up');
  expect(what.enum).toEqual(['tag']);
});

// --- Copies ------------------------------------------------------------------------------

test('copies are made as planned, and only the owner takes one away', async () => {
  const backups = at.up!.backups!;
  expect((await call('GET', 'backups')).data).toEqual({ every: 'day', keep: 14, copies: [], since: expect.any(Number), restores: false, drive: null });
  const day = (n: number) => new Date(Date.UTC(2026, 0, n, 9));
  for (const n of [1, 2, 3]) expect(backups.run(day(n))).not.toBeNull();
  expect((await call('PATCH', 'backups', { every: 'week' })).data).toMatchObject({ every: 'week', keep: 14 });
  expect([4, 9, 10, 11].map((n) => backups.run(day(n)) !== null)).toEqual([false, false, true, false]);
  expect((await call('PATCH', 'backups', { every: 'day', keep: 2 })).data).toMatchObject({ every: 'day', keep: 2 });
  backups.run(day(12));
  const { data: { copies } } = await call('GET', 'backups');
  expect(copies).toEqual([{ name: '2026-01-12.db', bytes: expect.any(Number), at: expect.any(String) }, { name: '2026-01-10.db', bytes: expect.any(Number), at: expect.any(String) }]);
  await call('PATCH', 'backups', { keep: null });
  for (let n = 13; n <= 30; n += 1) backups.run(day(n));
  expect(backups.list()).toHaveLength(20);
  await call('PATCH', 'backups', { every: 'off' });
  expect(backups.run(day(31))).toBeNull();
  for (const wrong of [{ every: 'hour' }, { keep: 0 }, { keep: 1.5 }, { keep: 'all' }]) expect((await call('PATCH', 'backups', wrong)).status).toBe(400);
  expect(backups.plan).toEqual({ every: 'off', keep: null });

  const file = await ask('GET', 'backups/2026-01-12.db');
  expect(file.headers.get('content-disposition')).toBe('attachment; filename="inkstone-2026-01-12.db"');
  const path = join(at.folder, 'taken.db');
  await Bun.write(path, file);
  expect(new Database(path, { readonly: true }).query('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
  for (const none of ['2026-01-02.db', '..%2Fone.db', 'one.db']) expect([none, (await ask('GET', `backups/${none}`)).status]).toEqual([none, 404]);
  // Every key there is lies in one, so leave to do all the rest is not enough.
  const guest = await at.invite({ may: 'publish' });
  for (const path_ of ['backups', 'backups/2026-01-12.db']) expect((await ask('GET', path_, undefined, guest.cookie)).status).toBe(403);
  expect((await ask('PATCH', 'backups', { every: 'day' }, guest.cookie)).status).toBe(403);

  const crane = await agent('Crane', { may: 'publish' });
  expect(await crane('tools/call', { name: 'set_backups', arguments: { every: 'week', keep: 4 } })).toMatchObject({ every: 'week', keep: 4, copies: expect.any(Array) });
  expect(await crane('tools/call', { name: 'set_backups', arguments: { keep: 0 } })).toContain('number of copies');
  expect(await crane('tools/call', { name: 'set_backups', arguments: { now: true } })).toContain('Only the owner can connect one');
});

test('where the platform keeps copies there is nothing to set', async () => {
  const edge = new Place();
  writeFileSync(join(edge.folder, 'index.html'), '<title></title>');
  await edge.start();
  expect((await fetch(`${edge.origin}/api/backups`, { headers: { cookie: edge.cookie } })).status).toBe(404);
  edge.stop();
});

// --- A site somebody has already --------------------------------------------------------------

const HOME = `<!doctype html><html><head><title>Harbour Notes | Home</title><meta name="generator" content="Hugo 0.152.2">
  <link rel="icon" href="/mark.svg"><link rel="alternate" type="application/rss+xml" title="Comments" href="/comments/feed/">
  <link rel="alternate" type="application/rss+xml" href="/index.xml"></head><body></body></html>`;
const FEED = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Harbour Notes</title>
  <item><title>Spring &amp; tide</title><link>https://harbour.example/notes/spring-tide/</link><pubDate>Mon, 01 Jun 2026 10:00:00 GMT</pubDate><dc:creator>Ada</dc:creator><category>sea</category><category>sea</category><description>In short.</description><content:encoded>&lt;p&gt;It came in.&lt;/p&gt;</content:encoded></item>
  <item><title>Neap</title><link>https://harbour.example/notes/neap/</link><pubDate>Tue, 02 Jun 2026 10:00:00 GMT</pubDate><description>Only a line about it.</description></item>
  <item><title></title><link>https://harbour.example/notes/none/</link></item></channel></rss>`;

/** The world, as far as these go. */
const world = (pages: Record<string, string | null>) => {
  const asked: string[] = [];
  const get = async (address: string) => {
    asked.push(address);
    const text = pages[address];
    return text === undefined ? { response: new Response('', { status: 404 }), at: address } : text === null ? null : { response: new Response(text, { headers: { 'content-type': text.startsWith('<?xml') ? 'application/xml' : 'text/html' } }), at: address.replace('//harbour', '//www.harbour') };
  };
  return { asked, get };
};

test('a site says what it is called, what made it and where its posts are', async () => {
  expect(await readSite(HOME, 'https://harbour.example/')).toEqual({ name: 'Harbour Notes', icon: 'https://harbour.example/mark.svg', generator: 'Hugo', feeds: ['https://harbour.example/index.xml'], file: 'https://harbour.example/.well-known/inkstone.json' });
  const { asked, get } = world({ 'https://harbour.example/': HOME, 'https://www.harbour.example/index.xml': FEED });
  // It is where it was sent on to.
  expect(await siteAt('https://harbour.example/', ['en'], get)).toEqual({ address: 'https://www.harbour.example', name: 'Harbour Notes', icon: 'https://www.harbour.example/mark.svg', generator: 'Hugo', feed: FEED, next: null, heard: null });
  expect(asked).toEqual(['https://harbour.example/', 'https://www.harbour.example/.well-known/inkstone.json', 'https://www.harbour.example/index.xml']);

  // One that names no feed is asked where they usually lie. A page that says it is not there is none.
  const bare = world({ 'https://harbour.example/': '<title>Harbour</title>', 'https://www.harbour.example/rss.xml': '<title>Not here</title>', 'https://www.harbour.example/feed.xml': FEED });
  expect(await siteAt('https://harbour.example/', ['en'], bare.get)).toMatchObject({ name: 'Harbour', generator: '', feed: FEED });
  expect(await siteAt('https://harbour.example/', ['en'], world({ 'https://harbour.example/': '<title>Harbour</title>' }).get)).toMatchObject({ feed: null });
  expect(await siteAt('https://harbour.example/', ['en'], world({ 'https://harbour.example/': null }).get)).toBeNull();
  // Nothing in here is ever asked.
  for (const inside of ['http://localhost:4680/', 'http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'file:///etc/passwd', 'x']) expect([inside, await siteAt(inside, ['en'])]).toEqual([inside, null]);
  expect((await call('POST', 'sites/look', { address: at.origin })).status).toBe(404);
  const guest = await at.invite({ may: 'write' });
  expect((await ask('POST', 'sites/look', { address: 'https://harbour.example/' }, guest.cookie)).status).toBe(403);
});

test('a feed is read on to its last page', async () => {
  const page = (n: number, head: string) => `<?xml version="1.0"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>${head}<item><title>No. ${n}</title><link>https://harbour.example/${n}/</link><description>&lt;p&gt;It is ${n}.&lt;/p&gt;</description></item></channel></rss>`;
  const WORDPRESS = '<generator>https://wordpress.org/?v=6.9</generator>';
  expect([
    nextOf(page(1, WORDPRESS), 'https://harbour.example/feed/'), nextOf(page(1, WORDPRESS), 'https://harbour.example/feed/?paged=9'), nextOf(page(1, WORDPRESS), 'https://harbour.example/?feed=rss2'),
    nextOf(page(1, '<atom:link href="/feed?a=1&amp;page=2" rel="next" type="application/rss+xml"/>'), 'https://harbour.example/feed'),
    nextOf('<feed xmlns="http://www.w3.org/2005/Atom"><generator uri="https://wordpress.org/" version="6.9">WordPress</generator><entry></entry></feed>', 'https://harbour.example/feed/atom/'),
    // One that says nothing ends there, as does a page with no posts on it. The link of a post is none of the feed.
    nextOf(page(1, '<generator>Hugo</generator>'), 'https://harbour.example/index.xml'), nextOf(`<rss><channel>${WORDPRESS}</channel></rss>`, 'https://harbour.example/feed/?paged=3'), nextOf('<feed><entry><link rel="next" href="/2"/></entry></feed>', 'https://harbour.example/feed'),
  ]).toEqual(['https://harbour.example/feed/?paged=2', 'https://harbour.example/feed/?paged=10', 'https://harbour.example/?feed=rss2&paged=2', 'https://harbour.example/feed?a=1&page=2', 'https://harbour.example/feed/atom/?paged=2', null, null, null]);

  const { get } = world({ 'https://harbour.example/feed/?paged=2': page(2, WORDPRESS), 'https://harbour.example/feed/?paged=4': '<title>Not here</title>', 'https://harbour.example/feed/?paged=5': null });
  expect(await feedAt('https://harbour.example/feed/?paged=2', ['zh'], get)).toEqual({ feed: page(2, WORDPRESS), next: 'https://www.harbour.example/feed/?paged=3' });
  // Not found, or something else than a feed: that was all. Nobody there: it was not.
  for (const n of [3, 4]) expect(await feedAt(`https://harbour.example/feed/?paged=${n}`, ['zh'], get)).toEqual({ feed: null, next: null });
  expect(await feedAt('https://harbour.example/feed/?paged=5', ['zh'], get)).toBeUndefined();
  for (const status of [429, 503]) expect(await feedAt('https://harbour.example/', ['zh'], async (at) => ({ response: new Response('', { status }), at }))).toBeUndefined();
  expect((await call('POST', 'sites/feed', { address: at.origin })).status).toBe(502);
  expect((await ask('POST', 'sites/feed', { address: 'https://harbour.example/feed/' }, (await at.invite({ may: 'write' })).cookie)).status).toBe(403);

  const globals = globalThis as Record<string, unknown>;
  const before = globals.DOMParser;
  globals.DOMParser = new Window().DOMParser;
  try {
    const { readFeed, readOn } = await import('../src/client/outside/feed.ts');
    const home = 'https://harbour.example/';
    const first = readFeed(page(1, WORDPRESS), home);
    const read = async (pages: Record<string, { feed: string | null; next: string | null }>) => {
      const { shelf, all } = await readOn(first, '2', home, async (address) => pages[address] ?? Promise.reject(new Error('busy')));
      return [shelf.posts.map(({ title }) => title), all];
    };
    const two = { feed: page(2, ''), next: '3' };
    expect(await read({ 2: two, 3: { feed: page(3, ''), next: '4' }, 4: { feed: null, next: null } })).toEqual([['No. 1', 'No. 2', 'No. 3'], true]);
    // The same page over and over is one page, and one that is not given leaves the rest open.
    expect(await read({ 2: two, 3: two })).toEqual([['No. 1', 'No. 2'], true]);
    expect(await read({ 2: two })).toEqual([['No. 1', 'No. 2'], false]);
  } finally { globals.DOMParser = before; }
});

test('its feed is read into posts that keep their addresses', async () => {
  const window = new Window();
  const globals = globalThis as Record<string, unknown>;
  const before = globals.DOMParser;
  globals.DOMParser = window.DOMParser;
  try {
    const { hasTexts, patternOf, readFeed } = await import('../src/client/outside/feed.ts');
    const shelf = readFeed(FEED, 'https://harbour.example/');
    expect(shelf.posts).toMatchObject([
      { title: 'Spring & tide', slug: 'spring-tide', address: 'https://harbour.example/notes/spring-tide/', live: true, authors: ['Ada'], tags: [{ name: 'sea', slug: 'sea' }], excerpt: 'In short.', html: '<p>It came in.</p>' },
      { title: 'Neap', slug: 'neap', excerpt: '' },
    ]);
    // What has no text of its own is not taken for a post.
    expect(hasTexts(shelf).posts.map(({ slug }) => slug)).toEqual(['spring-tide']);
    expect(patternOf(shelf)).toBe('https://harbour.example/notes/{slug}/');

    const atom = readFeed(`<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><entry><title>One</title><link rel="edit" href="/edit/1"/><link rel="alternate" href="/one.html"/><published>2026-06-01T10:00:00Z</published><author><name>Bo</name></author><category term="x" label="X"/><content type="html">&lt;p&gt;Hi&lt;/p&gt;</content></entry></feed>`, 'https://a.example/');
    expect(atom.posts).toMatchObject([{ title: 'One', slug: 'one', address: 'https://a.example/one.html', authors: ['Bo'], tags: [{ name: 'X' }], html: '<p>Hi</p>' }]);
    expect(patternOf(atom)).toBe('https://a.example/{slug}.html');
    const mixed = { ...shelf, posts: [...shelf.posts, ...atom.posts] };
    expect(patternOf(mixed)).toBe('');
    // The day in the address is that of the site, which may be the one after.
    const days = { ...shelf, posts: ([['2026/06/01/one', '2026-06-01T10:00:00.000Z'], ['2026/07/01/two', '2026-06-30T20:00:00.000Z']] as const).map(([path, publishedAt]) => ({ ...shelf.posts[0]!, slug: path.split('/').at(-1)!, address: `https://a.example/${path}/`, publishedAt })) };
    expect(patternOf(days)).toBe('https://a.example/{year}/{month}/{day}/{slug}/');
    expect(readFeed('<html>', 'https://a.example/').posts).toEqual([]);
  } finally {
    globals.DOMParser = before;
  }
});

// --- The marks of a book ----------------------------------------------------------------------

/** All of it typed, one key after another. */
const typed = (text: string) => [...text].reduce((line, key) => {
  const next = line + key;
  const made = smart(next);
  return made ? next.slice(0, next.length - made.goes.length) + made.comes : next;
}, '');

test('quotes, dashes and ellipses come as they are printed', () => {
  for (const [keys, book] of [
    ['"Don\'t," she said, "it\'s wet."', '“Don’t,” she said, “it’s wet.”'],
    ['("so")', '(“so”)'], ['the \'90s', 'the ‘90s'],
    ['他说"好"，又说"不"。', '他说“好”，又说“不”。'], ['"好"', '“好”'], ['说\'好\'', '说‘好’'],
    ['wait--no', 'wait—no'], ['wait -- no', 'wait — no'], ['等等--不', '等等——不'],
    ['so...', 'so…'], ['然后...', '然后……'], ['然后。。。', '然后……'],
    // A rule across the page, an arrow, a comment, and what a block is given.
    ['---', '---'], ['-->', '-->'], ['<!--', '<!--'], ['[!clip id="42"]', '[!clip id="42"]'],
  ] as const) expect(typed(keys)).toBe(book);
});
