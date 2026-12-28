// The previews of pull requests: who gets in, what a preview is told of them, and what is kept running.

import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Authenticator } from '@bunizao/sign-in/testing';

import { inside, openDoor } from '../previews/door.ts';
import type { Container, Making } from '../previews/docker.ts';
import { placeFor } from '../previews/names.ts';
import { Keeper, routes, type Led, type Open } from '../previews/keep.ts';
import { addressIn, placeAt, type Settings, type Shown } from '../previews/settings.ts';

const set: Settings = { door: 'https://previews.example.com', address: 'https://*-inkstone.example.com', repo: 'TuuHub/inkstone', image: 'ghcr.io/tuuhub/inkstone-preview', most: 2 };
const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

const up = (number: number, place: string, title = place): Shown => ({ pr: number, place, title, author: 'ada', commit: 'abcdef1234', at: null, state: 'up' });
const PLACES: Record<number, string> = { 7: 'draw-by-hand', 8: 'mend-a-word' };

function theDoor(shown: Shown[] = [up(7, PLACES[7]!), up(8, PLACES[8]!)]) {
  const folder = mkdtempSync(join(tmpdir(), 'previews-'));
  folders.push(folder);
  let now = Date.now();
  const door = openDoor(set, folder, async () => shown, () => now);
  const ask = (path: string, headers: Record<string, string> = {}) => door.fetch(new Request(`${set.door}${path}`, { headers: { host: 'previews.example.com', ...headers } }));
  const post = async (what: string, said: object = {}, cookie = '', origin = set.door) => {
    const answer = await door.fetch(new Request(`${set.door}/api/${what}`, { method: 'POST', headers: { origin, cookie, host: 'previews.example.com' }, body: JSON.stringify(said) }));
    return { status: answer.status, body: await answer.json() as any, cookie: answer.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  /** As Traefik asks. */
  const guard = (pr: number, path: string, { cookie = '', method = 'GET', accept = 'text/html' } = {}) => ask('/guard', { 'x-forwarded-host': `${PLACES[pr]}-inkstone.example.com`, 'x-forwarded-uri': path, 'x-forwarded-method': method, accept, cookie });
  async function join_(name: string, code = door.members.makeLink()) {
    const key = new Authenticator(set.door);
    const asked = await post('join-ask', { code, name });
    const { cookie, status } = await post('join', { code, name, answer: key.register(asked.body) });
    return { key, cookie, status };
  }
  /** Through the door and into one of them. */
  async function enter(cookie: string, pr: number, path = '/') {
    const sent = (await ask(`/open?pr=${pr}&to=${encodeURIComponent(path)}`, { cookie })).headers.get('location')!;
    const { host, pathname, search } = new URL(sent);
    expect(host).toBe(`${PLACES[pr]}-inkstone.example.com`);
    const let_ = await guard(pr, pathname + search);
    return { sent: pathname + search, to: let_.headers.get('location'), pass: let_.headers.get('set-cookie')?.split(';')[0] ?? '', all: let_.headers.get('set-cookie') };
  }
  return { ...door, ask, post, guard, join: join_, enter, later: (ms: number) => { now += ms; } };
}

test('a passkey lets somebody into every preview, and the preview never hears of it', async () => {
  const { join, post, guard, enter } = theDoor();
  const first = await guard(7, '/posts?at=1');
  expect([first.status, first.headers.get('location')]).toEqual([302, `${set.door}/open?pr=7&to=${encodeURIComponent('/posts?at=1')}`]);

  const { key, status } = await join('Ada');
  expect(status).toBe(200);
  const { cookie } = await post('in', { answer: key.login((await post('ask')).body) });
  expect(cookie).toStartWith('__Host-session=');

  const { to, pass, all } = await enter(cookie, 7, '/posts?at=1');
  // Whole: Traefik takes a mere path for one at the door.
  expect(to).toBe('https://draw-by-hand-inkstone.example.com/posts?at=1');
  expect(all).toMatch(/^__Host-door=.+HttpOnly/u);
  const goes = await guard(7, '/', { cookie: `a=1; ${pass}; inkstone_demo=xyz` });
  expect([goes.status, goes.headers.get('cookie')]).toEqual([200, 'a=1; inkstone_demo=xyz']);
  // Traefik takes away what came when nothing is answered.
  expect((await guard(7, '/', { cookie: pass })).headers.has('cookie')).toBe(false);
});

test('what one preview was given opens no other, and nothing that was made up opens any', async () => {
  const { join, guard, enter, later } = theDoor();
  const { cookie } = await join('Ada');
  const { pass, sent } = await enter(cookie, 7);
  expect((await guard(8, '/', { cookie: pass })).status).toBe(302);
  const other = Buffer.from(Buffer.from(pass.split('=')[1]!, 'base64url').toString().replace('pass.7.', 'pass.8.')).toString('base64url');
  expect((await guard(8, '/', { cookie: `__Host-door=${other}` })).status).toBe(302);
  // The way in is no pass, is for the one it names, and is over soon.
  expect((await guard(7, '/', { cookie: `__Host-door=${new URLSearchParams(sent.split('?')[1]).get('pass')}` })).status).toBe(302);
  expect((await guard(8, sent)).headers.has('set-cookie')).toBe(false);
  later(61_000);
  expect((await guard(7, sent)).headers.has('set-cookie')).toBe(false);
  expect((await guard(7, '/', { cookie: pass })).status).toBe(200);
  later(31 * 24 * 3600_000);
  expect((await guard(7, '/', { cookie: pass })).status).toBe(302);
});

test('whoever is not in gets no answer, but for what needs no name', async () => {
  const { guard, ask } = theDoor();
  for (const [path, method, accept] of [['/api/me', 'GET', '*/*'], ['/sync', 'GET', '*/*'], ['/api/demo', 'POST', 'text/html'], ['/', 'POST', 'text/html']] as const) expect([path, (await guard(7, path, { method, accept })).status]).toEqual([path, 401]);
  for (const path of ['/assets/app.js', '/widget/abc', '/media/abc', '/mcp', '/v1/find']) expect([path, (await guard(7, path, { method: path === '/mcp' ? 'POST' : 'GET', accept: '*/*' })).status]).toEqual([path, 200]);
  for (const path of ['/mcpx', '/v1', '/assets', '/x/assets/a.js']) expect([path, (await guard(7, path, { accept: '*/*' })).status]).toEqual([path, 401]);
  expect((await ask('/guard', { 'x-forwarded-host': 'elsewhere.example.com', 'x-forwarded-uri': '/' })).status).toBe(404);
});

test('it ends for whoever signs out or is removed', async () => {
  const { join, post, guard, enter, members } = theDoor();
  const [ada, bob] = [await join('Ada'), await join('Bob')];
  const [hers, his] = [await enter(ada.cookie, 7), await enter(bob.cookie, 7)];
  // Only the first says who gets in.
  expect((await post('invite', {}, bob.cookie)).status).toBe(403);
  const [first, second] = members.list();
  expect([first!.first, second!.first]).toEqual([true, false]);
  expect((await post('remove', { id: first!.id }, ada.cookie)).status).toBe(404);
  expect((await post('remove', { id: second!.id }, ada.cookie)).status).toBe(200);
  expect((await guard(7, '/', { cookie: his.pass })).status).toBe(302);
  expect((await guard(7, '/', { cookie: hers.pass })).status).toBe(200);
  expect((await post('in', { answer: bob.key.login((await post('ask')).body) })).status).toBe(401);
  await post('out', {}, ada.cookie);
  expect((await guard(7, '/', { cookie: hers.pass })).status).toBe(302);
});

test('a link is good once, for a week, and from here', async () => {
  const { join, post, members, later } = theDoor();
  const code = members.makeLink();
  expect((await join('Ada', code)).status).toBe(200);
  expect((await post('link', { code })).status).toBe(404);
  expect((await post('join-ask', { code: members.makeLink(), name: 'Ada' })).body).toEqual({ error: 'taken' });
  const old = members.makeLink();
  later(8 * 24 * 3600_000);
  expect((await post('link', { code: old })).status).toBe(404);
  expect((await post('ask', {}, '', 'https://draw-by-hand-inkstone.example.com')).status).toBe(403);
});

test('it leads nowhere else', async () => {
  for (const path of ['//evil.example', '/\\evil.example', 'https://evil.example', '/a\nb', '', null]) expect([path, inside(path)]).toEqual([path, '/']);
  expect(inside('/n/abc?x=1&y=/z')).toBe('/n/abc?x=1&y=/z');
  expect(['a-b-inkstone.example.com', '-inkstone.example.com', 'x.a-inkstone.example.com', 'a`-inkstone.example.com', 'previews.example.com'].map((host) => placeAt(set, host))).toEqual(['a-b', null, null, null, null]);
  // One that is not open, or no more.
  expect((await theDoor().ask('/guard', { 'x-forwarded-host': 'closed-inkstone.example.com', 'x-forwarded-uri': '/assets/app.js' })).status).toBe(404);
});

test('what a pull request is called is words, and not a page', async () => {
  const { ask, join } = theDoor([{ ...up(7, 'script-alert-1-script', '<script>alert(1)</script>'), author: '"><b>' }]);
  const { cookie } = await join('Ada');
  const html = await (await ask('/', { cookie })).text();
  expect(html).not.toContain('<script>alert');
  expect(html).not.toContain('"><b>"');
  expect(html).toContain('href="/open?pr=7"');
});

// --- What is kept running ---------------------------------------------------------------------

function theServer(before: Shown[] = []) {
  const there = new Map<string, Container>();
  const did: string[] = [];
  const world = { open: [] as Open[], built: {} as Record<number, string>, broken: new Set<string>(), led: [] as Led[], origins: [] as string[], shown: [] as Shown[] };
  const keeper = new Keeper(set, {
    open: async () => world.open,
    digest: async (pr) => world.built[pr] ?? null,
    docker: {
      list: async () => [...there.values()].map((one) => ({ ...one })),
      pull: async () => undefined,
      run: async ({ name, labels, image, env }: Making) => {
        world.origins.push(env.ORIGIN!);
        const digest = image.split('@')[1]!;
        did.push(`run ${digest}`);
        there.set(name, { name, running: true, healthy: !world.broken.has(digest), pr: Number(labels['inkstone.preview']), digest, commit: `of ${digest}`, builtAt: null });
      },
      remove: async (name) => {
        // Nobody is led to what is not there.
        if (there.has(name) && !world.broken.has(there.get(name)!.digest) && world.open.some(({ pr }) => pr === there.get(name)!.pr)) expect(world.led.map((one) => one.name)).not.toContain(name);
        if (there.has(name)) did.push(`remove ${there.get(name)!.digest}`);
        there.delete(name);
      },
      said: async () => 'no',
    },
    lead: async (all) => { world.led = all; },
    show: async (all) => { world.shown = all; },
    wait: async () => undefined,
  }, before);
  const stands = () => Object.fromEntries(world.shown.map(({ pr, state, commit }) => [pr, [state, commit]]));
  return { world, did, look: () => keeper.look(), stands };
}
const pr = (number: number): Open => ({ pr: number, title: `No. ${number}`, branch: `ada/${number}`, author: 'ada' });

test('each open one runs as it was built last, and is gone when it is closed', async () => {
  const { world, did, look, stands } = theServer();
  world.open = [pr(2), pr(1)];
  world.built = { 1: 'sha256:a' };
  await look();
  expect(stands()).toEqual({ 1: ['up', 'of sha256:a'], 2: ['waiting', null] });
  await look();
  world.built = { 1: 'sha256:b' };
  await look();
  expect(did).toEqual(['run sha256:a', 'run sha256:b', 'remove sha256:a']);
  expect(world.led).toHaveLength(1);
  world.open = [];
  await look();
  expect([did.at(-1), world.led, world.shown]).toEqual(['remove sha256:b', [], []]);
});

test('what does not start leaves the one before, and is not tried again', async () => {
  const { world, did, look, stands } = theServer();
  world.open = [pr(1)];
  world.built = { 1: 'sha256:a' };
  await look();
  world.built = { 1: 'sha256:bad' };
  world.broken.add('sha256:bad');
  await look();
  await look();
  expect(did).toEqual(['run sha256:a', 'run sha256:bad', 'remove sha256:bad']);
  expect(stands()).toEqual({ 1: ['failed', 'of sha256:a'] });
  expect(world.led.map((one) => one.pr)).toEqual([1]);
  world.built = { 1: 'sha256:c' };
  await look();
  expect(stands()).toEqual({ 1: ['up', 'of sha256:c'] });
});

test('there are only as many as there is room for, and the newest go first', async () => {
  const { world, look, stands } = theServer();
  world.open = [pr(3), pr(2), pr(1)];
  world.built = { 1: 'sha256:a', 2: 'sha256:b', 3: 'sha256:c' };
  await look();
  expect(stands()).toEqual({ 1: ['resting', null], 2: ['up', 'of sha256:b'], 3: ['up', 'of sha256:c'] });
});

test('an address is called after the title, and stays', async () => {
  const called = (title: string, branch = 'ada/new-thing', taken: string[] = []) => placeFor({ pr: 7, title, branch }, new Set(taken));
  expect(called('Draw on a board by hand, several at once')).toBe('draw-on-a-board-by-hand-several-at-once');
  expect(called('Set Chinese in the letters that come with the site, on every computer')).toBe('set-chinese-in-the-letters-that-come');
  expect(called('Don’t lose “é”: `a`) || Host(`mail')).toBe('dont-lose-e-a-host-mail');
  expect(called('修复上传')).toBe('new-thing');
  expect(called('修复上传', '修复')).toBe('7');
  expect(called('x'.repeat(90))).toHaveLength(40);
  expect(called('Mend it', '', ['mend-it', 'mend-it-2'])).toBe('mend-it-3');
  // The title alone would be able to spell the name of something real.
  for (const address of ['https://*.example.com', 'https://a.example.com', 'https://a.*.example.com', 'https://a-*.*.example.com']) expect(() => addressIn(address)).toThrow();

  const { world, look } = theServer();
  world.open = [{ ...pr(2), title: 'Mend it' }, { ...pr(1), title: 'Mend it' }];
  world.built = { 1: 'sha256:a', 2: 'sha256:b' };
  await look();
  world.open = [{ ...pr(2), title: 'Mend that' }, { ...pr(1), title: 'Mend all' }];
  await look();
  expect(world.led.map(({ place }) => place)).toEqual(['mend-it', 'mend-it-2']);
  expect(world.origins.toSorted()).toEqual(['https://mend-it-2-inkstone.example.com', 'https://mend-it-inkstone.example.com']);
  // Also when the server starts again.
  const again = theServer(world.shown);
  again.world.open = world.open;
  await again.look();
  expect(again.world.shown.map(({ place }) => place)).toEqual(['mend-it-2', 'mend-it']);
});

test('nothing leads to a preview but past the door', () => {
  const { http, tls } = JSON.parse(routes(set, 'http://door', { certFile: '/c', keyFile: '/k' }, [{ pr: 7, place: 'draw-by-hand', name: 'x' }])) as any;
  for (const [name, { service, middlewares = [] }] of Object.entries<any>(http.routers)) if (service !== 'previews-door') expect([name, middlewares[0]]).toEqual([name, 'previews-guard']);
  expect(http.routers['preview-7'].rule).toBe('Host(`draw-by-hand-inkstone.example.com`)');
  expect(http.routers['previews-none']).toMatchObject({ priority: 1, rule: String.raw`HostRegexp(${'`'}^[a-z0-9-]+-inkstone\.example\.com$${'`'})` });
  expect(tls.certificates).toEqual([{ certFile: '/c', keyFile: '/k' }]);
});
