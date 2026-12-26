// At the edge the object is put to sleep after ten quiet seconds, and built again on the same
// storage when somebody comes. What somebody is still to come back with is kept over that.

import { Database } from 'bun:sqlite';
import { afterEach, expect, setSystemTime, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Inkstone } from '#core/server/edge.ts';
import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { Photos } from '#core/server/photos.ts';
import { Authenticator } from '@bunizao/sign-in/testing';

const ORIGIN = 'https://ink.example.workers.dev';
const LINK_KEY = 'rain on the roof';
const BACK = 'http://localhost:3333/back';
const VERIFIER = 'v'.repeat(50);

afterEach(() => { setSystemTime(); });
const later = (ms: number) => { setSystemTime(new Date(Date.now() + ms)); };

/** The object, as `edge.test.ts` makes it. `sleep` puts another in its place, over the same library. */
function edge() {
  const db = new Database(':memory:', { strict: true });
  const build = () => {
    const sql = { exec: (text: string, ...given: any[]) => {
      if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
      const rows = db.query(text).all(...given) as Record<string, unknown>[];
      return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
    } };
    const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined, get: async () => undefined, put: async () => undefined }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
    return new Inkstone(state as never, { INKSTONE: {}, MEDIA: { list: async () => ({ objects: [], truncated: false }) }, ASSETS: { fetch: async () => new Response('<html></html>') }, LINK_KEY, ORIGIN } as never);
  };
  let object = build();
  const ask = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const answer = await object.fetch(new Request(`${ORIGIN}${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body ?? {}) }));
    const text = await answer.text();
    return { status: answer.status, data: (text.startsWith('{') ? JSON.parse(text) : {}) as any, cookie: answer.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const owner = async () => (await ask('/api/login/key', { key: LINK_KEY })).cookie;
  const guess = async () => (await ask('/link', {}, { authorization: 'Bearer not the key at all' })).status;
  return { db, ask, owner, guess, sleep: () => { later(10_000); object = build(); } };
}

test('a passkey signs what it was asked before the object slept, once and in time', async () => {
  const { ask, owner, sleep } = edge();
  const cookie = await owner();
  const key = new Authenticator(ORIGIN);
  const adding = (await ask('/api/passkey/options', {}, { cookie })).data;
  sleep();
  expect((await ask('/api/passkey/register', key.register(adding), { cookie })).status).toBe(200);

  const asked = (await ask('/api/login/options')).data;
  sleep();
  const answer = key.login(asked);
  expect((await ask('/api/login/passkey', answer)).status).toBe(200);
  sleep();
  expect((await ask('/api/login/passkey', answer)).status).toBe(401);
  expect((await ask('/api/login/passkey', key.login(asked))).status).toBe(401);

  const late = (await ask('/api/login/options')).data;
  sleep();
  later(5 * 60_000);
  expect((await ask('/api/login/passkey', key.login(late))).status).toBe(401);
});

test('an app exchanges its code after the object slept, once and in time', async () => {
  const { db, ask, owner, sleep } = edge();
  const cookie = await owner();
  const client = (await ask('/oauth/register', { client_name: 'Kettle', redirect_uris: [BACK] })).data.client_id as string;
  const asked = { client_id: client, redirect_uri: BACK, response_type: 'code', code_challenge_method: 'S256', code_challenge: new Bun.CryptoHasher('sha256').update(VERIFIER).digest('base64url') };
  const yes = async () => new URL((await ask('/api/oauth/allow', { asked, name: 'Kettle', may: 'write', spaces: null }, { cookie })).data.to as string).searchParams.get('code')!;
  const exchange = (code: string) => ask('/oauth/token', new URLSearchParams({ grant_type: 'authorization_code', code, client_id: client, redirect_uri: BACK, code_verifier: VERIFIER }).toString());

  const code = await yes();
  sleep();
  expect((await exchange(code)).status).toBe(200);
  sleep();
  expect((await exchange(code)).status).toBe(400);
  const late = await yes();
  later(10 * 60_000 + 1000);
  expect((await exchange(late)).status).toBe(400);
  // What was never brought back goes when the next is made.
  await yes();
  later(10 * 60_000 + 1000);
  await yes();
  expect(db.query('SELECT COUNT(*) AS n FROM oauth_codes').get()).toEqual({ n: 1 });
});

test('the wait after wrong keys is not forgotten over a sleep', async () => {
  const { db, ask, guess, sleep } = edge();
  setSystemTime(new Date());
  // Four are free. From the fifth on the wait doubles: 1, 2, 4, 8, 16 seconds.
  for (let wrong = 1; wrong <= 9; wrong += 1) {
    expect(await guess()).toBe(401);
    if (wrong >= 5 && wrong < 9) later(1000 * 2 ** (wrong - 5));
  }
  sleep();
  expect(await guess()).toBe(429);
  expect((await ask('/api/login/key', { key: LINK_KEY })).status).toBe(429);
  later(6000);
  expect(await guess()).toBe(401);
  sleep();
  expect(await guess()).toBe(429);
  // Kept by its hash, and gone once the right one comes.
  expect(db.query("SELECT COUNT(*) AS n FROM tries WHERE what = 'key'").get()).toEqual({ n: 0 });
  later(32_000);
  expect((await ask('/link', {}, { authorization: `Bearer ${LINK_KEY}` })).status).toBe(200);
  expect(db.query('SELECT COUNT(*) AS n FROM tries').get()).toEqual({ n: 0 });
});

test('wrong codes for a shared note are still counted after a sleep', async () => {
  const { db, ask, owner, sleep } = edge();
  const cookie = await owner();
  const { key } = (await ask('/api/agents', { name: 'Writer', may: 'publish' }, { cookie })).data as { key: string };
  const { id } = (await ask('/v1/create_post', { title: 'Lent' }, { authorization: `Bearer ${key}` })).data as { id: string };
  const shared = (await ask(`/api/posts/${id}/share`, { open: true, code: true }, { cookie })).data.shared as { key: string; code: string };
  const open = async (code: string) => (await ask(`/api/note/${shared.key}/open`, { code })).status;
  setSystemTime(new Date());
  for (let wrong = 0; wrong < 20; wrong += 1) expect(await open('nothing')).toBe(400);
  sleep();
  expect(await open(shared.code)).toBe(429);
  later(60_000);
  expect(await open(shared.code)).toBe(200);
  await open('nothing');
  expect(db.query('SELECT COUNT(*) AS n FROM paces').get()).toEqual({ n: 1 });
});

test('a machine that starts again keeps none of it', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'inkstone-asleep-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
  const db = openDatabase(':memory:');
  const run = () => start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:4680' }, folder), { db, dist: folder });
  const first = run();
  await first.app.auth.loginOptions();
  await first.app.auth.knows('lin@example.com', 'not the password');
  const count = () => ['challenges', 'tries'].map((table) => db.query<{ n: number }, []>(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n);
  expect(count()).toEqual([1, 1]);
  await first.server.stop(true);
  const second = run();
  expect(count()).toEqual([0, 0]);
  await second.server.stop(true);
  rmSync(folder, { recursive: true, force: true });
});

test('a wrong key is not made good by tries of other things', async () => {
  const { db, ask, guess } = edge();
  setSystemTime(new Date());
  for (let wrong = 1; wrong <= 9; wrong += 1) { await guess(); if (wrong < 9) later(32_000); }
  // As many as it takes to push all else out, and one that comes after them.
  db.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000) INSERT INTO tries (what, wrong, until) SELECT 'other' || i, 1, 0 FROM n");
  await ask('/api/login/password', { email: 'lin@example.com', password: 'not the password' });
  expect(db.query('SELECT COUNT(*) AS n FROM tries').get()).toEqual({ n: 100_001 });
  expect(await guess()).toBe(429);
});

test('many who ask for a passkey do not push out one who is about to sign', async () => {
  const { ask, owner } = edge();
  const cookie = await owner();
  const key = new Authenticator(ORIGIN);
  await ask('/api/passkey/register', key.register((await ask('/api/passkey/options', {}, { cookie })).data), { cookie });
  const asked = (await ask('/api/login/options')).data;
  for (let n = 0; n < 1100; n += 1) await ask('/api/login/options');
  expect((await ask('/api/login/passkey', key.login(asked))).status).toBe(200);
});

test('Unsplash hears of a picture that was chosen after a sleep', async () => {
  const db = openDatabase(':memory:');
  const heard: string[] = [];
  const picture = { width: 3000, height: 2000, color: '#aabbcc', alt_description: 'Rain', description: null, urls: { raw: 'https://images.unsplash.com/photo-1?ixid=a' }, links: { download_location: 'https://api.example/photo-1/download' }, user: { name: 'Lin', links: { html: 'https://unsplash.com/@lin' } } };
  const ask = async (address: string) => { heard.push(address); return Response.json({ results: [picture], total_pages: 1 }); };
  const build = () => new Photos({ unsplash: { address: 'https://api.example', key: '', ask } } as never, db);
  const found = await build().search('rain');
  const [photo] = found.ok ? found.photos : [];
  const next = build();
  expect(next.about(photo!.src)).toEqual(photo!);
  next.use(photo!.src);
  expect(heard.at(-1)).toBe(picture.links.download_location);
  setSystemTime(new Date(Date.now() + 25 * 60 * 60_000));
  expect(build().about(photo!.src)).toBeNull();
});
