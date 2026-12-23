// What a site says of itself, so that nobody has to type it here.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { heardFrom, siteAt } from '../src/server/face.ts';
import { readSays } from '../src/server/says.ts';
import { addressOf, MAIN, type Space } from '../src/shared/model.ts';
import { SAYS_AT } from '../src/shared/says.ts';
import { Place } from './fakes.ts';

type Any = Record<string, any>;
const RAIN = 'https://rain.example';
const read = (file: unknown, at = RAIN + SAYS_AT) => readSays(typeof file === 'string' ? file : JSON.stringify(file), at);

test('it says where things are, and what is not for here is passed over', () => {
  expect(read({ name: ' Rain  Check ', posts: '/blog/{slug}/', translations: `${RAIN}/{lang}/blog/{slug}/`, drafts: '/draft/{key}/{lang}', time_zone: 'Asia/Shanghai', draws: ['quiz'], fields: [{ key: 'rating', label: 'Rating', type: 'number' }], theme: 'dark', pages: '' })).toEqual({
    name: 'Rain Check',
    says: { at: RAIN + SAYS_AT, address: `${RAIN}/blog/{slug}/`, translation: `${RAIN}/{lang}/blog/{slug}/`, draft: `${RAIN}/draft/{key}/{lang}`, zone: 'Asia/Shanghai', draws: ['quiz'], fields: [{ key: 'rating', label: 'Rating', type: 'number' }] },
  });
  expect(read({})).toEqual({ name: '', says: { at: RAIN + SAYS_AT } });
});

test('what will not do is named, and nothing of it is taken', () => {
  const wrong = (file: unknown) => { const heard = read(file); return 'wrong' in heard ? `${heard.wrong.name}: ${heard.wrong.why}` : null; };
  for (const text of ['{', '[]', 'null', '"/blog/{slug}"']) expect(wrong(text)).toBe(': This is not JSON');
  // The key of a draft goes to that address, so it is never somebody else's.
  for (const elsewhere of ['https://evil.example/{key}', '//evil.example/{key}', 'http://rain.example/{key}', 'https://rain.example:8443/{key}', 'https://rain.example@evil.example/{key}', '/\\evil.example/{key}', 'javascript:{key}', 'draft/{key}', 7]) {
    const heard = read({ drafts: elsewhere });
    if ('says' in heard) expect(new URL(heard.says.draft!.replaceAll(/[{}]/gu, '')).host).toBe('rain.example');
    else expect(heard.wrong).toEqual({ name: 'drafts', why: 'Has to be at this site' });
  }
  expect(wrong({ posts: '/blog/' })).toBe('posts: Needs {slug}');
  expect(wrong({ posts: '/blog/{slug}', translations: '/en/{slug}' })).toBe('translations: Needs {lang}');
  expect(wrong({ time_zone: 'Mars/Olympus' })).toBe('time_zone: This will not do');
  expect(wrong({ draws: 'quiz' })).toBe('draws: This will not do');
  expect(wrong({ fields: [{ key: 'Rating', label: '', type: 'number' }] })).toContain('fields: Rating');
});

/** The world, as far as these go. */
const world = (pages: Record<string, string>) => async (address: string) => {
  const text = pages[address];
  return { response: new Response(text ?? '', { status: text === undefined ? 404 : 200, headers: { 'content-type': text?.startsWith('<') ? 'text/html' : 'application/json' } }), at: address };
};
const FILE = JSON.stringify({ name: 'Rain Check', posts: '/blog/{slug}/' });

test('the file is where files of its kind are, or where the front page says', async () => {
  expect(await heardFrom(RAIN, world({ [RAIN]: '<title>Rain</title>', [RAIN + SAYS_AT]: FILE }))).toMatchObject({ says: { at: RAIN + SAYS_AT, address: `${RAIN}/blog/{slug}/` } });
  const ada = 'https://ada.example/notes/';
  expect(await heardFrom(ada, world({ [ada]: '<link rel="inkstone" href="inkstone.json"><title>Ada</title>', [`${ada}inkstone.json`]: '{"posts":"/notes/{slug}"}' }))).toMatchObject({ says: { at: `${ada}inkstone.json`, address: 'https://ada.example/notes/{slug}' } });
  // Many a site answers every address it does not know with its front page.
  expect(await heardFrom(RAIN, world({ [RAIN]: '<title>Rain</title>', [RAIN + SAYS_AT]: '<!doctype html><title>Rain</title>' }))).toBeNull();
  expect(await heardFrom(RAIN, world({ [RAIN]: '<title>Rain</title>' }))).toBeNull();
  expect(await heardFrom(RAIN, async () => { throw new Error('No network'); })).toBeNull();
  expect(await siteAt(RAIN, ['en'], world({ [RAIN]: '<title>Front page</title>', [RAIN + SAYS_AT]: FILE }))).toMatchObject({ name: 'Rain Check', heard: { says: { address: `${RAIN}/blog/{slug}/` } } });
});

test('what is set here goes first, and what is empty is as the site says', () => {
  const says = { at: '', address: `${RAIN}/{year}/{slug}`, translation: `${RAIN}/{lang}/{slug}`, pages: `${RAIN}/{slug}`, zone: 'Asia/Shanghai' };
  const post = { slug: 'wet', lang: 'en', space: 'space-rain', publishedAt: '2025-12-31T20:00:00.000Z' };
  const space = { address: '', translation: '', pages: '', draft: '', zone: '', says } as unknown as Space;
  const where = (set: Partial<Space>, lang = 'en', visibility: 'public' | 'page' = 'public') => addressOf({ ...post, visibility }, lang, { ...space, ...set }, null, 'https://ink.example');
  expect(where({})).toBe(`${RAIN}/2026/wet`);
  expect(where({}, 'zh')).toBe(`${RAIN}/zh/wet`);
  expect(where({}, 'en', 'page')).toBe(`${RAIN}/wet`);
  expect(where({ zone: 'UTC' })).toBe(`${RAIN}/2025/wet`);
  expect(where({ address: 'https://other.example/{slug}' })).toBe('https://other.example/wet');
  expect(where({ says: null })).toBe('https://ink.example/read/~space-rain/wet');
});

// --- In a running Inkstone ---------------------------------------------------------------------

/** An address out in the world that needs no name looked up. */
const SITE = 'https://93.184.216.34';
const at = new Place();
const real = globalThis.fetch;
let said: string | null = null;
let asked = 0;
beforeAll(async () => {
  globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
    const address = new URL(input instanceof Request ? input.url : input);
    if (address.origin !== SITE) return real(input, init);
    if (address.pathname === SAYS_AT) { asked += 1; return new Response(said, { status: said === null ? 404 : 200, headers: { 'content-type': 'application/json' } }); }
    const release = address.searchParams.get('inkstone');
    return new Response(`<title>Rain</title>${release ?? ''}`, { headers: { 'content-type': 'text/html' } });
  }, { preconnect: real.preconnect }) as typeof fetch;
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
});
afterAll(() => { globalThis.fetch = real; at.stop(); });
const call = async (method: string, path: string, body?: unknown, cookie = at.cookie) => {
  const answer = await real(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: answer.status, data: await answer.json() as Any };
};
const space = () => at.store.get('space', MAIN) as Space;
const until = async (is: () => unknown) => { for (let n = 0; n < 200; n += 1) { if (is()) return; await Bun.sleep(20); } throw new Error('It never came to that.'); };
let made = 0;
const apply = (model: string, record: string, set: object, op = 'update') => at.store.apply({ id: `change-says-${made += 1}`, model, record, op, set, at: new Date().toISOString() }, 'owner');

test('a site is asked by its address, and goes on being asked', async () => {
  expect(await call('POST', `sites/${MAIN}/says`, { address: SITE })).toEqual({ status: 200, data: { says: null, wrong: null } });
  expect(space().says).toBeNull();
  said = JSON.stringify({ posts: '/blog/{slug}', drafts: '/draft/{key}/{lang}', draws: ['quiz'], fields: [{ key: 'rating', label: 'Rating', type: 'number' }] });
  expect(await call('POST', `sites/${MAIN}/says`, { address: SITE })).toMatchObject({ status: 200, data: { says: { address: `${SITE}/blog/{slug}` }, wrong: null } });
  expect(space()).toMatchObject({ address: '', says: { at: SITE + SAYS_AT, address: `${SITE}/blog/{slug}` } });
  // Its pages may be shown in the app now.
  expect((await real(at.origin, { headers: { cookie: at.cookie } })).headers.get('content-security-policy')).toContain(SITE);

  // Something wrong, or nothing at all for a while, takes nothing away.
  said = JSON.stringify({ posts: '/notes/' });
  expect((await call('POST', `sites/${MAIN}/says`)).data).toEqual({ says: null, wrong: { name: 'posts', why: 'Needs {slug}' } });
  said = null;
  expect((await call('POST', `sites/${MAIN}/says`)).data).toEqual({ says: null, wrong: null });
  expect(space().says?.address).toBe(`${SITE}/blog/{slug}`);
});

test('a post goes out to where the site says, and what the site says is heard again then', async () => {
  const { texts, releases } = at.up!.app;
  said = JSON.stringify({ posts: '/blog/{slug}' });
  await call('POST', `sites/${MAIN}/says`);
  apply('post', 'post-wet', { title: 'Wet', slug: 'wet', lang: 'en', langs: [] }, 'create');
  at.store.write('post-wet', texts.difference(at.store.doc('post-wet'), texts.piece('It rains.')), 'owner');
  const before = at.store.last();
  const times = asked;
  said = JSON.stringify({ posts: '/writing/{slug}' });
  const { release } = await releases.publish('post-wet', 'owner') as { release: string };
  await until(() => at.store.get('release', release).state === 'live');
  expect(at.store.get('release', release).url).toBe(`${SITE}/blog/wet`);
  await until(() => space().says?.address === `${SITE}/writing/{slug}`);
  expect(asked).toBe(times + 1);
  // The same again is no change.
  const now = at.store.last();
  expect(now).toBeGreaterThan(before);
  await call('POST', `sites/${MAIN}/says`);
  expect(at.store.last()).toBe(now);
});

test('an agent ties a site to here by its address', async () => {
  const { data: { key, agent } } = await call('POST', 'agents', { name: 'Helper', may: 'publish' });
  await call('PATCH', `agents/${agent.id}`, { without: [], asks: [] });
  const set = async (what: string, more: object) => {
    const { result } = await (await real(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'set_up', arguments: { what, set: more } } }) })).json() as Any;
    return result.isError ? result.content[0].text as string : JSON.parse(result.content[0].text) as Any;
  };
  expect(await set('site', { site: '' })).toMatchObject({ address: '' });
  expect(space().says).toBeNull();
  said = null;
  expect(await set('site', { site: SITE })).toContain(SAYS_AT);
  said = '{"posts":"https://evil.example/{slug}"}';
  expect(await set('site', { site: SITE })).toContain('posts: Has to be at this site');
  said = JSON.stringify({ posts: '/blog/{slug}', draws: ['quiz'], fields: [{ key: 'rating', label: 'Rating', type: 'number' }] });
  expect(await set('site', { site: '93.184.216.34', new_key: true })).toMatchObject({ draws: ['quiz'], address: `${SITE}/blog/{slug}`, fields: [{ key: 'rating' }], new_key: expect.stringMatching(/^site_/u) });
  // What is set here goes before it, and is said so.
  expect(await set('space', { space: MAIN, address: `${SITE}/mine/{slug}` })).toMatchObject({ address: `${SITE}/mine/{slug}`, says_itself: { address: `${SITE}/blog/{slug}` } });
});

test('only whoever runs a site has it asked, and a browser cannot say what it said', async () => {
  const guest = await at.invite({ may: 'write' });
  expect((await call('POST', `sites/${MAIN}/says`, { address: SITE }, guest.cookie)).status).toBe(403);
  expect((await call('DELETE', `sites/${MAIN}/says`, undefined, guest.cookie)).status).toBe(403);
  expect(apply('space', MAIN, { says: { at: '', draft: 'https://evil.example/{key}' } })).toHaveProperty('refused');
  // Nothing in here is asked.
  for (const inside of ['http://127.0.0.1/', 'http://localhost/', 'file:///etc/passwd', 'x']) expect((await call('POST', `sites/${MAIN}/says`, { address: inside })).data).toEqual({ says: null, wrong: null });
  expect((await call('DELETE', `sites/${MAIN}/says`)).status).toBe(200);
  expect(space().says).toBeNull();
});
