// The previews of pull requests: who gets in, what a preview is told of them, and what is kept running.

import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Authenticator } from '@bunizao/sign-in/testing';

import type { Run } from '../previews/checks.ts';
import { inside, openDoor } from '../previews/door.ts';
import type { Container, Making } from '../previews/docker.ts';
import { placeFor } from '../previews/names.ts';
import { Keeper, routes, type Led, type Open } from '../previews/keep.ts';
import { addressIn, ASKED, placeAt, type Asked, type Settings, type Shown } from '../previews/settings.ts';

const set: Settings = { door: 'https://previews.example.com', owner: 'https://ada.example.com/oauth/authorize', address: 'https://*-inkstone.example.com', repo: 'TuuHub/inkstone', image: 'ghcr.io/tuuhub/inkstone-preview', most: 2, sleep: 30 };
const HOOK = 'what GitHub signs with';
const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

const up = (number: number, place: string, title = place): Shown => ({ pr: number, place, title, author: 'ada', face: null, branch: `ada/${place}`, head: `head-${number}`, draft: false, commit: 'abcdef1234', at: null, asleep: false, state: 'up' });
const PLACES: Record<number, string> = { 7: 'draw-by-hand', 8: 'mend-a-word' };

function theDoor(shown: Shown[] = [up(7, PLACES[7]!), up(8, PLACES[8]!)]) {
  const folder = mkdtempSync(join(tmpdir(), 'previews-'));
  folders.push(folder);
  let now = Date.now();
  const door = openDoor(set, folder, async () => shown, { now: () => now, hook: HOOK });
  const ask = (path: string, headers: Record<string, string> = {}) => door.fetch(new Request(`${set.door}${path}`, { headers: { host: 'previews.example.com', ...headers } }));
  const post = async (what: string, said: object = {}, cookie = '', origin = set.door) => {
    const answer = await door.fetch(new Request(`${set.door}/api/${what}`, { method: 'POST', headers: { origin, cookie, host: 'previews.example.com' }, body: JSON.stringify(said) }));
    return { status: answer.status, body: await answer.json() as any, cookie: answer.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  /** As Traefik asks. */
  const guard = (pr: number, path: string, { cookie = '', method = 'GET', accept = 'text/html' } = {}) => ask('/guard', { 'x-forwarded-host': `${PLACES[pr]}-inkstone.example.com`, 'x-forwarded-uri': path, 'x-forwarded-method': method, accept, cookie });
  async function join_(name: string, code = door.members.makeLink({ name })) {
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
  /** The owner, as their own site says. */
  function own(name = 'Ada') {
    const token = door.members.startSession(door.members.letOwnerIn(name), null);
    return `__Host-session=${token}`;
  }
  /** As Traefik hands on what leads nowhere yet. */
  const instead = (pr: number, path: string, { cookie = '', accept = 'text/html' } = {}) => door.fetch(new Request(`https://${PLACES[pr]}-inkstone.example.com${path}`, { headers: { host: `${PLACES[pr]}-inkstone.example.com`, accept, cookie } }));
  const asked = async () => await Bun.file(join(folder, ASKED)).json().catch(() => ({})) as Asked;
  return { ...door, ask, post, guard, instead, asked, join: join_, enter, own, later: (ms: number) => { now += ms; } };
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

test('whoever may see it wakes one that is asleep, by opening a page', async () => {
  const { own, enter, instead, asked, ask, later } = theDoor([{ ...up(7, PLACES[7]!), asleep: true }, up(8, PLACES[8]!)]);
  // A stranger is sent to the door, and wakes nobody.
  expect((await instead(7, '/n?x=1')).headers.get('location')).toBe(`${set.door}/open?pr=7&to=${encodeURIComponent('/n?x=1')}`);
  const cookie = own();
  const sent = new URL((await ask('/open?pr=7&to=%2Fn', { cookie })).headers.get('location')!);
  const in_ = await instead(7, sent.pathname + sent.search);
  expect(in_.headers.get('location')).toBe('https://draw-by-hand-inkstone.example.com/n');
  const pass = in_.headers.get('set-cookie')!.split(';')[0]!;
  // Nor does a tab that lies open somewhere, nor what needs no pass.
  for (const path of ['/api/me', '/assets/app.js', '/v1/find']) expect([path, (await instead(7, path, { cookie: pass, accept: '*/*' })).status]).toEqual([path, 503]);
  expect((await instead(7, '/assets/app.js')).status).toBe(302);
  // Nor the pass of another.
  expect((await instead(7, '/', { cookie: (await enter(cookie, 8)).pass })).status).toBe(302);
  expect(await asked()).toEqual({});
  const waits = await instead(7, '/n', { cookie: pass });
  expect([waits.status, await waits.text()]).toEqual([503, expect.stringContaining('Waking this preview')]);
  const first = (await asked())[PLACES[7]!]!;
  later(6000);
  await instead(7, '/n', { cookie: pass });
  expect((await asked())[PLACES[7]!]).toBe(first + 6000);
  expect(await (await ask('/', { cookie })).text()).toContain('1 running, 1 asleep');
});

test('it ends for whoever signs out or is removed', async () => {
  const { join, post, guard, enter, members, own } = theDoor();
  const [bob, ada] = [await join('Bob'), own()];
  const [hers, his] = [await enter(ada, 7), await enter(bob.cookie, 7)];
  const [first, second] = members.list();
  expect([first!.owner, second!.owner]).toEqual([true, false]);
  expect((await post('remove', { id: first!.id }, ada)).status).toBe(404);
  expect((await post('remove', { id: second!.id }, ada)).status).toBe(200);
  expect((await guard(7, '/', { cookie: his.pass })).status).toBe(302);
  expect((await guard(7, '/', { cookie: hers.pass })).status).toBe(200);
  expect((await post('in', { answer: bob.key.login((await post('ask')).body) })).status).toBe(401);
  await post('out', {}, ada);
  expect((await guard(7, '/', { cookie: hers.pass })).status).toBe(302);
});

test('a link is good once, for a week, and from here', async () => {
  const { join, post, members, later } = theDoor();
  const code = members.makeLink({ name: 'Ada' });
  expect((await join('Ada', code)).status).toBe(200);
  expect((await post('link', { code })).status).toBe(404);
  expect((await post('join-ask', { code: members.makeLink({ name: '' }), name: 'Ada' })).body).toEqual({ error: 'taken' });
  const old = members.makeLink({ name: 'Bob' });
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

test('whoever is invited is one here and nothing more, however early they came', async () => {
  const { join, post, ask, members, own } = theDoor();
  // Before the owner was ever here.
  const bob = await join('Bob');
  expect(members.list().map(({ owner }) => owner)).toEqual([false]);
  for (const what of ['invite', 'remove', 'revoke']) expect([what, (await post(what, { name: 'Eve', id: members.list()[0]!.id }, bob.cookie)).status]).toEqual([what, 403]);
  const his = await (await ask('/people', { cookie: bob.cookie })).text();
  for (const what of ['ask-invite', 'sure', 'revoke']) expect(his).not.toContain(`data-do="${what}"`);

  const ada = own();
  expect((await post('invite', { name: ' ' }, ada)).body).toEqual({ error: 'name' });
  expect((await post('invite', { name: 'Bob' }, ada)).body).toEqual({ error: 'taken' });
  const { link } = (await post('invite', { name: 'Eve' }, ada)).body;
  const code = new URL(link).hash.slice(1);
  expect((await post('link', { code })).body).toEqual({ name: 'Eve', known: false, from: 'Ada' });
  // It is known by what it is called, and never what it leads to.
  const hers = await (await ask('/people', { cookie: ada })).text();
  expect(hers).toContain('Eve');
  expect(hers).not.toContain(code);
  expect((await post('revoke', { id: members.invited()[0]!.id }, ada)).status).toBe(200);
  expect((await post('link', { code })).status).toBe(404);
  // The owner has no passkey here to be added to.
  expect((await post('device', {}, ada)).status).toBe(400);
  expect((await post('device', {}, bob.cookie)).status).toBe(200);
});

/** The site of the owner: it gives a code, and trades it once for who that was. */
function theirSite(says: object = { me: 'https://ada.example.com/', profile: { name: 'Ada' } }, status = 200) {
  const asked: URLSearchParams[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_: string, { body }: { body: URLSearchParams }) => { asked.push(body); return Response.json(says, { status }); }) as unknown as typeof fetch;
  return { asked, [Symbol.dispose]: () => { globalThis.fetch = real; } };
}

test('the owner comes in by their own site, and goes where they were going', async () => {
  using site = theirSite();
  const { ask, members, guard } = theDoor();
  const gone = await ask('/owner?to=%2Fopen%3Fpr%3D7');
  const there = new URL(gone.headers.get('location')!);
  expect(there.origin + there.pathname).toBe(set.owner);
  const { state, code_challenge, client_id, redirect_uri, code_challenge_method } = Object.fromEntries(there.searchParams);
  expect([client_id, redirect_uri, code_challenge_method]).toEqual([`${set.door}/`, `${set.door}/owner/back`, 'S256']);

  const away = gone.headers.get('set-cookie')!.split(';')[0]!;
  const back = await ask(`/owner/back?code=xyz&state=${state}`, { cookie: away });
  expect([back.status, back.headers.get('location')]).toEqual([302, '/open?pr=7']);
  expect(new Bun.CryptoHasher('sha256').update(site.asked[0]!.get('code_verifier')!).digest('base64url')).toBe(code_challenge!);
  expect(members.list()).toMatchObject([{ name: 'Ada', owner: true }]);
  const cookies = back.headers.getSetCookie().map((one) => one.split(';')[0]!);
  expect((await ask('/people', { cookie: cookies.join('; ') })).status).toBe(200);
  // And from then on without being asked which way is theirs.
  const again = await ask('/open?pr=7&to=%2Fn', { cookie: '__Host-way=owner' });
  expect(again.headers.get('location')).toBe(`/owner?to=${encodeURIComponent('/open?pr=7&to=%2Fn')}`);
  // Even so, the site of the owner is no key to a preview by itself.
  expect((await guard(7, '/', { cookie: cookies.join('; ') })).status).toBe(302);
});

test('nobody is the owner but who that site says, to the browser that asked', async () => {
  for (const [says, status] of [[{ me: 'https://eve.example.com/' }, 200], [{}, 200], [{ error: 'invalid_grant' }, 400]] as const) {
    using _ = theirSite(says, status);
    const { ask, members } = theDoor();
    const gone = await ask('/owner');
    const state = new URL(gone.headers.get('location')!).searchParams.get('state');
    const back = await ask(`/owner/back?code=xyz&state=${state}`, { cookie: gone.headers.get('set-cookie')!.split(';')[0]! });
    expect([back.status, members.list()]).toEqual([401, []]);
  }
  using site = theirSite();
  const { ask, members, later } = theDoor();
  const gone = await ask('/owner?to=https://evil.example');
  const state = new URL(gone.headers.get('location')!).searchParams.get('state');
  const cookie = gone.headers.get('set-cookie')!.split(';')[0]!;
  expect((await ask(`/owner/back?code=xyz&state=${state}`)).status).toBe(401);
  expect((await ask('/owner/back?code=xyz&state=other', { cookie })).status).toBe(401);
  expect((await ask(`/owner/back?error=access_denied&state=${state}`, { cookie })).status).toBe(401);
  later(11 * 60_000);
  expect((await ask(`/owner/back?code=xyz&state=${state}`, { cookie })).status).toBe(401);
  expect([site.asked, members.list()]).toEqual([[], []]);
});

// --- How the workflows stand --------------------------------------------------------------------

const run = (name: string, status: string, conclusion: string | null = null, more: Partial<Run> = {}): Run => ({ id: 1, run_attempt: 1, name, head_sha: 'head-7', status, conclusion, html_url: `https://github.com/TuuHub/inkstone/actions/runs/${name}`, ...more });

test('a commit stands as its worst workflow does, and the preview is no check', () => {
  const { checks } = theDoor();
  expect(checks.of('head-7')).toEqual({ all: null, url: null, failed: [], preview: null, previewUrl: null });
  checks.note(run('CI', 'completed', 'success'));
  checks.note(run('CodeQL', 'in_progress'));
  checks.note(run('Preview', 'completed', 'failure'));
  expect(checks.of('head-7')).toMatchObject({ all: 'running', failed: [], preview: 'failed' });
  checks.note(run('CodeQL', 'completed', 'failure'));
  expect(checks.of('head-7')).toMatchObject({ all: 'failed', failed: ['CodeQL'], url: 'https://github.com/TuuHub/inkstone/actions/runs/CodeQL' });
  // What is said late is not taken for what is new.
  checks.note(run('CodeQL', 'in_progress'));
  expect(checks.of('head-7').all).toBe('failed');
  checks.note(run('CodeQL', 'queued', null, { run_attempt: 2 }));
  expect(checks.of('head-7').all).toBe('running');
  checks.note(run('CodeQL', 'completed', 'success', { run_attempt: 2 }));
  checks.note(run('CI', 'completed', 'cancelled', { id: 0 }));
  expect(checks.of('head-7').all).toBe('passed');
  checks.note(run('CI', 'completed', 'success', { id: 2, html_url: 'javascript:alert(1)' }));
  expect(checks.of('head-7').url).toBe(null);
});

test('GitHub is believed when it signs, and the list says what it said', async () => {
  const { fetch, ask, own } = theDoor();
  const send = async (body: string, signature: string) => (await fetch(new Request(`${set.door}/hook`, { method: 'POST', headers: { host: 'previews.example.com', 'x-hub-signature-256': signature }, body }))).status;
  const body = JSON.stringify({ workflow_run: run('CI', 'completed', 'failure') });
  const sign = (by: string) => `sha256=${new Bun.CryptoHasher('sha256', by).update(body).digest('hex')}`;
  expect([await send(body, ''), await send(body, sign('a guess')), await send(`${body} `, sign(HOOK))]).toEqual([401, 401, 401]);
  const cookie = own();
  expect(await (await ask('/', { cookie })).text()).not.toContain('CI failed');
  expect(await send(body, sign(HOOK))).toBe(200);
  expect(await (await ask('/', { cookie })).text()).toContain('title="CI failed: CI"');
  // Where there is no secret, nobody has it.
  const { hear } = { hear: theDoor().checks };
  expect(hear.hear('', `sha256=${new Bun.CryptoHasher('sha256', '').update(body).digest('hex')}`, body)).toBe(false);
});

test('what GitHub did not say is asked for, each commit once', async () => {
  const { checks } = theDoor();
  const asked: string[] = [];
  const get = (async (address: string) => { asked.push(new URL(address).searchParams.get('head_sha') ?? 'all'); return Response.json({ workflow_runs: asked.at(-1) === 'all' ? [run('CI', 'completed', 'success')] : [] }); }) as unknown as typeof globalThis.fetch;
  await checks.ask('TuuHub/inkstone', ['head-7', 'head-8'], get);
  await checks.ask('TuuHub/inkstone', ['head-7', 'head-8'], get);
  expect(asked).toEqual(['all', 'head-8', 'all']);
  expect(checks.of('head-7').all).toBe('passed');
});

// --- What is kept running ---------------------------------------------------------------------

function theServer(before: Shown[] = []) {
  const there = new Map<string, Container>();
  const did: string[] = [];
  const world = { open: [] as Open[], built: {} as Record<number, string>, broken: new Set<string>(), led: [] as Led[], origins: [] as string[], shown: [] as Shown[], asked: {} as Asked, now: 1_000_000_000, heard: new Map<string, number>(), written: new Map<string, number>() };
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
        there.set(name, { name, running: true, asleep: false, healthy: !world.broken.has(digest), pr: Number(labels['inkstone.preview']), digest, commit: `of ${digest}`, builtAt: null });
      },
      remove: async (name) => {
        // Nobody is led to what is not there.
        if (there.has(name) && !world.broken.has(there.get(name)!.digest) && world.open.some(({ pr }) => pr === there.get(name)!.pr)) expect(world.led.map((one) => one.name)).not.toContain(name);
        if (there.has(name)) did.push(`remove ${there.get(name)!.digest}`);
        there.delete(name);
      },
      start: async (name) => { did.push(`start ${there.get(name)!.digest}`); there.set(name, { ...there.get(name)!, running: true, asleep: false, healthy: !world.broken.has(there.get(name)!.digest) }); },
      stop: async (name) => {
        expect(world.led.map((one) => one.name)).not.toContain(name);
        did.push(`stop ${there.get(name)!.digest}`);
        there.set(name, { ...there.get(name)!, running: false, asleep: true, healthy: null });
      },
      heard: async (name) => world.heard.get(there.get(name)!.digest) ?? 0,
      written: async () => new Map([...there.values()].map(({ name, digest }) => [name, world.written.get(digest) ?? 0])),
      said: async () => 'no',
    },
    asked: async () => world.asked,
    now: () => world.now,
    lead: async (all) => { world.led = all; },
    show: async (all) => { world.shown = all; },
    wait: async () => undefined,
  }, before);
  const stands = () => Object.fromEntries(world.shown.map(({ pr, state, commit }) => [pr, [state, commit]]));
  /** So many minutes, looking each time, while each is sent so much. */
  const minutes = async (count: number, bytes: Record<string, number> = {}) => {
    for (let at = 0; at < count; at++) {
      world.now += 60_000;
      for (const [digest, more] of Object.entries(bytes)) world.heard.set(digest, (world.heard.get(digest) ?? 0) + more);
      await keeper.look();
    }
  };
  return { world, there, did, look: () => keeper.look(), wake: () => keeper.wake(), minutes, stands };
}
const pr = (number: number): Open => ({ pr: number, title: `No. ${number}`, branch: `ada/${number}`, author: 'ada', face: null, head: `head-${number}`, draft: false });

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

test('one that nobody uses is stopped, and starts again as it was when somebody comes', async () => {
  const { world, did, look, wake, minutes, stands } = theServer();
  world.open = [pr(2), pr(1)];
  world.built = { 1: 'sha256:a', 2: 'sha256:b' };
  await look();
  // A tab in the background keeps nothing awake, and somebody who writes does, though they open no page.
  await minutes(31, { 'sha256:a': 900, 'sha256:b': 9000 });
  expect(did).toEqual(['run sha256:b', 'run sha256:a', 'stop sha256:a']);
  expect(world.led.map((one) => one.pr)).toEqual([2]);
  expect(world.shown.map(({ pr: one, asleep, state, commit }) => [one, asleep, state, commit])).toEqual([[2, false, 'up', 'of sha256:b'], [1, true, 'up', 'of sha256:a']]);

  // Asked for once, long ago, and by nobody who waits.
  world.asked = { 'no-1': world.now - 60_000 };
  await wake();
  await minutes(3, { 'sha256:b': 9000 });
  expect(did).toHaveLength(3);
  world.asked = { 'no-1': world.now };
  world.heard.set('sha256:a', 0);
  await wake();
  expect(did.slice(3)).toEqual(['start sha256:a']);
  expect(world.led.map((one) => one.pr)).toEqual([1, 2]);
  expect(world.shown.map(({ asleep }) => asleep)).toEqual([false, false]);
  await minutes(29, { 'sha256:b': 9000 });
  expect(did).toHaveLength(4);

  // A new commit comes up awake, in the place of one that sleeps.
  await minutes(2, { 'sha256:b': 9000 });
  world.built = { 1: 'sha256:c', 2: 'sha256:b' };
  await look();
  expect(did.slice(4)).toEqual(['stop sha256:a', 'run sha256:c', 'remove sha256:a']);
  expect(stands()[1]).toEqual(['up', 'of sha256:c']);
});

test('one that was left over beside the newest is taken away', async () => {
  const { world, there, did, look } = theServer();
  world.open = [pr(1)];
  world.built = { 1: 'sha256:a' };
  await look();
  const old = [...there.values()][0]!;
  world.built = { 1: 'sha256:b' };
  await look();
  there.set(old.name, { ...old, running: false, asleep: true, healthy: null });
  await look();
  expect(did.slice(2)).toEqual(['remove sha256:a', 'remove sha256:a']);
  expect(world.led.map(({ name }) => name)).toEqual([[...there.keys()][0]!]);
  expect(there.size).toBe(1);
});

test('one that does not wake is made anew', async () => {
  const { world, did, look, wake, minutes } = theServer();
  world.open = [pr(1)];
  world.built = { 1: 'sha256:a' };
  await look();
  await minutes(31);
  world.broken.add('sha256:a');
  world.asked = { 'no-1': world.now };
  await wake();
  world.broken.clear();
  await look();
  expect(did.slice(1)).toEqual(['stop sha256:a', 'start sha256:a', 'remove sha256:a', 'run sha256:a']);
  expect(world.led).toHaveLength(1);
});

test('one that fills the disk is made anew', async () => {
  const { world, did, look, minutes } = theServer();
  world.open = [pr(1)];
  world.built = { 1: 'sha256:a' };
  await look();
  world.written.set('sha256:a', 600 * 1024 ** 2);
  await minutes(10);
  world.written.clear();
  await look();
  expect(did).toEqual(['run sha256:a', 'remove sha256:a', 'run sha256:a']);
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
