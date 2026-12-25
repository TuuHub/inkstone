// The ways in, where `people.test.ts` and `visitors.test.ts` do not look: links asked for at once,
// tries of a password, and what a program is given.

import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { hash } from '#core/server/auth.ts';
import { MAIN } from '#core/shared/model.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-entry-'));
writeFileSync(join(folder, 'config.json'), '{}');
copyFileSync(join(import.meta.dir, '../index.html'), join(folder, 'index.html'));
const origin = 'http://localhost:4680';
const { app, server } = start(readConfig({ PORT: '0', ORIGIN: origin }, folder), { db: openDatabase(':memory:'), dist: folder });
const at = `http://localhost:${server.port}`;
afterAll(() => { setSystemTime(); void server.stop(true); });
const { store, auth } = app;

const ask = async (method: string, path: string, body?: unknown, cookie = '', headers: Record<string, string> = {}) => {
  const response = await fetch(`${at}${path}`, { method, headers: { cookie, ...headers }, body: body === undefined ? undefined : body instanceof URLSearchParams ? body.toString() : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, data: (text.startsWith('{') ? JSON.parse(text) : text) as any, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
};
const enter = (link: string) => ask('POST', '/api/login/link', { code: link.split('#')[1] });
const owner = (await enter(auth.makeLink())).cookie;
await ask('POST', '/api/account', { name: 'Lin', email: 'lin@example.com' }, owner);
const invite = async (email: string, leave: object = {}) => {
  const { data } = await ask('POST', '/api/people', { email, ...leave }, owner);
  return { id: data.person.id as string, link: data.link as string };
};
const member = async (email: string, leave: object = {}) => {
  const made = await invite(email, leave);
  return { ...made, cookie: (await enter(made.link)).cookie };
};
/** A time of its own for what goes by the clock, and the real one after it. */
const later = async <T>(ms: number, work: () => Promise<T>) => {
  setSystemTime(new Date(Date.now() + ms));
  try { return await work(); } finally { setSystemTime(); }
};
const MINUTE = 60_000;

// --- Links -----------------------------------------------------------------------

test('a link asked for many times at once lets in once', async () => {
  const link = auth.makeLink();
  const said = await Promise.all(Array.from({ length: 12 }, () => enter(link)));
  expect(said.filter(({ status }) => status === 200)).toHaveLength(1);
});

test('a link is over after its time: ten minutes, and seven days for one who is invited', async () => {
  const [mine, invited] = [auth.makeLink(), (await invite('late@example.com')).link];
  const theirs = (await ask('POST', '/api/devices', undefined, owner)).data.link as string;
  expect((await later(10 * MINUTE + 1000, () => enter(mine))).status).toBe(401);
  expect((await later(10 * MINUTE + 1000, () => enter(theirs))).status).toBe(401);
  expect((await later(7 * 24 * 60 * MINUTE + 1000, () => enter(invited))).status).toBe(401);
  const second = (await invite('soon@example.com')).link;
  expect((await later(6 * 24 * 60 * MINUTE, () => enter(second))).status).toBe(200);
});

test('the owner is not put out, given less, or handed a link by anybody', async () => {
  const other = await member('other@example.com', { may: 'publish' });
  for (const cookie of [owner, other.cookie]) {
    const no = cookie === owner ? [404, 404, 400, 404] : [403, 403, 403, 403];
    expect([
      (await ask('DELETE', '/api/people/owner', undefined, cookie)).status,
      (await ask('POST', '/api/people/owner/link', undefined, cookie)).status,
      (await ask('PATCH', '/api/people/owner', { may: 'read' }, cookie)).status,
      (await ask('DELETE', `/api/places/${MAIN}/people/owner`, undefined, cookie)).status,
    ]).toEqual(no);
  }
  expect((await ask('POST', `/api/places/${MAIN}/people`, { who: 'lin@example.com', may: 'read' }, owner)).status).toBe(400);
  expect((await ask('GET', '/api/people', undefined, owner)).status).toBe(200);
});

// --- The key ----------------------------------------------------------------------

test('the key lets in whoever set this up, until there is an account', async () => {
  const LINK_KEY = 'rain on the roof';
  const { app: fresh, server: its } = start(readConfig({ PORT: '0', ORIGIN: origin, LINK_KEY }, folder), { db: openDatabase(':memory:'), dist: folder });
  const say = (path: string, body: unknown, cookie = '') => fetch(`http://localhost:${its.port}/api/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { cookie } });
  try {
    // Somebody who guesses has to wait, and so does the owner then.
    const guesses = [];
    for (let count = 0; count < 6; count += 1) guesses.push((await say('login/key', { key: `guess number ${count}` })).status);
    expect(guesses).toEqual([401, 401, 401, 401, 401, 429]);
    expect((await say('login/key', { key: LINK_KEY })).status).toBe(429);
    const right = await later(2000, () => say('login/key', { key: ` ${LINK_KEY} ` }));
    expect(right.status).toBe(200);
    const cookie = right.headers.get('set-cookie')!.split(';')[0]!;
    await say('account', { name: 'Lin', email: 'lin@example.com' }, cookie);
    expect(fresh.auth.isNew()).toBe(true);
    await fresh.auth.setPassword('owner', 'correct horse');
    expect((await say('login/key', { key: LINK_KEY })).status).toBe(401);
  } finally { fresh.close(); void its.stop(true); }
});

test('without a key set outside, none is asked for or taken', async () => {
  expect((await ask('GET', '/api/me')).data.key).toBeUndefined();
  expect((await ask('POST', '/api/login/key', { key: '' })).status).toBe(401);
});

// --- Passwords -------------------------------------------------------------------

const RIGHT = 'correct horse';
const password = (email: string, said: string) => ask('POST', '/api/login/password', { email, password: said });
const withPassword = async (email: string) => {
  const made = await member(email);
  expect((await ask('POST', '/api/account/password', { password: RIGHT }, made.cookie)).status).toBe(200);
  return made;
};

test('five wrong passwords are free, and each after that waits twice as long, up to a quarter of an hour', async () => {
  await withPassword('tries@example.com');
  let now = Date.now();
  const waits: number[] = [];
  try {
    for (let n = 1; n <= 17; n += 1) {
      setSystemTime(new Date(now));
      expect((await password('tries@example.com', 'wrong guess')).status).toBe(401);
      const next = await password('tries@example.com', 'wrong again');
      if (next.status === 429) {
        waits.push(next.data.seconds);
        // While it waits the right one is not looked at either.
        expect((await password('tries@example.com', RIGHT)).status).toBe(429);
        now += next.data.seconds * 1000 + 1;
      } else expect(next.status).toBe(401);
    }
    setSystemTime(new Date(now + 15 * MINUTE));
    expect((await password('tries@example.com', RIGHT)).status).toBe(200);
    // And from then on they are free again.
    for (let n = 0; n < 5; n += 1) expect((await password('tries@example.com', 'wrong guess')).status).toBe(401);
  } finally { setSystemTime(); }
  expect(waits.slice(0, 4)).toEqual([1, 2, 4, 8]);
  expect(Math.max(...waits)).toBe(15 * 60);
// Each is stretched on purpose slowly.
}, 60_000);

// Each at an address of its own, so that the count of one has no part in it. Asked of `knows` itself,
// as requests need not arrive while the first are still being stretched.
test('many passwords at once are not all looked at, whoever they are for', async () => {
  const said = await Promise.all(Array.from({ length: 30 }, (_, n) => auth.knows(`atonce${n}@example.com`, 'wrong guess')));
  expect(said.filter((one) => one === null)).toHaveLength(4);
  expect(said.filter((one) => one && 'wait' in one)).toHaveLength(26);
  // And once those are done, the next is looked at again.
  expect(await auth.knows('atonce29@example.com', 'wrong guess')).toBeNull();
}, 30_000);

// --- The code of a link ------------------------------------------------------------

// Whoever has the link has its key. Were the cookie made of that and the code alone, they could make one
// for every code there is and send many at once, past the pace of `/open`.
test('whoever has a link with a code cannot make for themselves what says it was put in', async () => {
  store.apply({ id: 'tx-locked', model: 'post', record: 'post-locked', op: 'create', set: { title: 'Locked' }, at: new Date().toISOString() });
  const { shared } = (await ask('POST', '/api/posts/post-locked/share', { open: true, code: true }, owner)).data as { shared: { key: string; code: string } };
  for (let n = 0; n < 20; n += 1) await ask('POST', `/api/note/${shared.key}/open`, { code: 'wrong' });
  expect((await ask('POST', `/api/note/${shared.key}/open`, { code: shared.code })).status).toBe(429);
  const name = `inkstone_code_${hash(shared.key).slice(0, 12)}`;
  const guesses = ['222222', '333333', shared.code].map((code) => `${name}=${hash(`${shared.key} ${code}`)}`).join('; ');
  expect((await ask('GET', `/api/note/${shared.key}`, undefined, guesses)).status).toBe(403);
});

// --- A program that asks to be let in ----------------------------------------------

const back = 'http://localhost:3333/back';
const form = (given: Record<string, string>) => new URLSearchParams(given);
const program = async (name: string) => (await ask('POST', '/oauth/register', { client_name: name, redirect_uris: [back] })).data.client_id as string;
const VERIFIER = 'v'.repeat(50);
const codeFor = async (client_id: string, name: string) => {
  const asked = { client_id, redirect_uri: back, response_type: 'code', code_challenge_method: 'S256', code_challenge: new Bun.CryptoHasher('sha256').update(VERIFIER).digest('base64url') };
  const { data } = await ask('POST', '/api/oauth/allow', { asked, name, may: 'write', spaces: null }, owner);
  return new URL(data.to as string).searchParams.get('code')!;
};
const token = (given: Record<string, string>) => ask('POST', '/oauth/token', form(given));
const exchange = (client_id: string, code: string, other: Record<string, string> = {}) => token({ grant_type: 'authorization_code', client_id, code, redirect_uri: back, code_verifier: VERIFIER, ...other });
const works = async (key: string) => (await ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, '', { authorization: `Bearer ${key}` })).status === 200;

test('a code is good once, also when asked for at once, and for ten minutes', async () => {
  const client = await program('Once');
  const code = await codeFor(client, 'Once');
  const said = await Promise.all(Array.from({ length: 8 }, () => exchange(client, code)));
  expect(said.filter(({ status }) => status === 200)).toHaveLength(1);
  const late = await codeFor(client, 'Once');
  expect((await later(10 * MINUTE + 1000, () => exchange(client, late))).data.error).toBe('invalid_grant');
});

test('a code is for the app that asked, at its address, with what it kept to itself', async () => {
  const [client, other] = [await program('Kept'), await program('Other')];
  const wrong: Record<string, string>[] = [{ client_id: other }, { redirect_uri: 'http://localhost:3333/elsewhere' }, { code_verifier: 'w'.repeat(50) }, { code_verifier: '' }, { resource: 'https://elsewhere.example' }];
  for (const lie of wrong) {
    const code = await codeFor(client, 'Kept');
    expect([lie, (await exchange(client, code, lie)).status]).toEqual([lie, 400]);
  }
  expect((await exchange(client, await codeFor(client, 'Kept'))).status).toBe(200);
});

test('a token that renews is good once and two minutes more, and neither kind once it is taken back', async () => {
  const client = await program('Renews');
  const first = (await exchange(client, await codeFor(client, 'Renews'))).data;
  const renew = (refresh_token: string, client_id = client) => token({ grant_type: 'refresh_token', client_id, refresh_token });
  expect((await renew(first.refresh_token, await program('Thief'))).status).toBe(400);
  expect((await renew(first.access_token)).status).toBe(400);
  expect(await works(first.refresh_token)).toBe(false);
  const second = (await renew(first.refresh_token)).data;
  // An answer that was lost is asked for again.
  expect((await renew(first.refresh_token)).status).toBe(200);
  expect((await later(2 * MINUTE + 1000, () => renew(first.refresh_token))).status).toBe(400);
  expect(await works(second.access_token)).toBe(true);
  expect(await later(25 * 60 * MINUTE, () => works(second.access_token))).toBe(false);
  await ask('POST', '/oauth/revoke', form({ token: second.access_token }));
  await ask('POST', '/oauth/revoke', form({ token: second.refresh_token }));
  expect(await works(second.access_token)).toBe(false);
  expect((await renew(second.refresh_token)).status).toBe(400);
});

test('an agent that was sent away is given nothing for what it still holds', async () => {
  const client = await program('Gone');
  const tokens = (await exchange(client, await codeFor(client, 'Gone'))).data;
  const waiting = await codeFor(client, 'Gone');
  const { id } = auth.agents().find(({ name }) => name === 'Gone')!;
  expect((await ask('DELETE', `/api/agents/${id}`, undefined, owner)).status).toBe(200);
  expect(await works(tokens.access_token)).toBe(false);
  expect((await token({ grant_type: 'refresh_token', client_id: client, refresh_token: tokens.refresh_token })).status).toBe(400);
  expect((await exchange(client, waiting)).status).toBe(400);
});
