// Passkeys, asked for as a browser asks: `authenticator.ts` makes the answers.

import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { OWNER } from '#core/shared/model.ts';
import { Authenticator, type Lie } from './authenticator.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-passkeys-'));
writeFileSync(join(folder, 'config.json'), '{}');
copyFileSync(join(import.meta.dir, '../index.html'), join(folder, 'index.html'));
// The port is free, so what the server takes itself to be is said apart from it.
const origin = 'http://localhost:4680';
const { app, server } = start(readConfig({ PORT: '0', ORIGIN: origin }, folder), { db: openDatabase(':memory:'), dist: folder });
const at = `http://localhost:${server.port}`;
afterAll(() => { setSystemTime(); void server.stop(true); });

const ask = async (method: string, path: string, body?: unknown, cookie = '') => {
  const response = await fetch(`${at}/api/${path}`, { method, headers: { cookie, origin }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, data: await response.json() as any, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
};
const byLink = async (link: string) => (await ask('POST', 'login/link', { code: link.split('#')[1] })).cookie;
const owner = await byLink(app.auth.makeLink());
await ask('POST', 'account', { name: 'Lin', email: 'lin@example.com' }, owner);

const registerOptions = async (cookie: string) => (await ask('POST', 'passkey/options', {}, cookie)).data as { challenge: string };
const loginOptions = async () => (await ask('POST', 'login/options')).data as { challenge: string };
const add = async (cookie: string, lie: Lie = {}) => {
  const key = new Authenticator(origin);
  const { status } = await ask('POST', 'passkey/register', key.register(await registerOptions(cookie), lie), cookie);
  return { key, status };
};
const signIn = async (key: Authenticator, lie: Lie = {}) => ask('POST', 'login/passkey', key.login(await loginOptions(), lie));
/** Who is let in by this cookie. */
const whose = async (cookie: string) => (await ask('GET', 'me', undefined, cookie)).data.person?.id ?? null;
const invite = async (email: string) => {
  const { data } = await ask('POST', 'people', { email }, owner);
  return { id: data.person.id as string, cookie: await byLink(data.link as string) };
};

test('a passkey is added by who is signed in, and then lets them in', async () => {
  expect((await ask('POST', 'passkey/options', {})).status).toBe(401);
  const { key, status } = await add(owner);
  expect(status).toBe(200);
  expect((await ask('GET', 'me', undefined, owner)).data).toMatchObject({ ways: 1, passkeys: 1 });
  const answer = await signIn(key);
  expect(answer.status).toBe(200);
  expect(await whose(answer.cookie)).toBe(OWNER);
});

test('a passkey lets in the person it belongs to, and nobody else', async () => {
  const mei = await invite('mei@example.com');
  const { key } = await add(mei.cookie);
  expect(await whose((await signIn(key)).cookie)).toBe(mei.id);
  // Signed with another key under the name of this one.
  const forger = new Authenticator(origin);
  const forged = { ...forger.login(await loginOptions()), id: key.id, rawId: key.id };
  expect((await ask('POST', 'login/passkey', forged)).status).toBe(401);
  // Nobody takes a passkey that is taken.
  expect((await ask('POST', 'passkey/register', key.register(await registerOptions(owner)), owner)).status).toBe(400);
  expect(await whose((await signIn(key)).cookie)).toBe(mei.id);
});

test('an answer is good once, for five minutes, for a question that was asked here', async () => {
  const { key } = await add(owner);
  const first = key.login(await loginOptions());
  expect((await ask('POST', 'login/passkey', first)).status).toBe(200);
  expect((await ask('POST', 'login/passkey', first)).status).toBe(401);
  // The same question, signed anew.
  const options = await loginOptions();
  expect((await ask('POST', 'login/passkey', key.login(options))).status).toBe(200);
  expect((await ask('POST', 'login/passkey', key.login(options))).status).toBe(401);
  expect((await ask('POST', 'login/passkey', key.login({ challenge: 'bWFkZS11cA' }))).status).toBe(401);

  const late = await loginOptions();
  const adding = await registerOptions(owner);
  setSystemTime(new Date(Date.now() + 5 * 60_000 + 1000));
  try {
    expect((await ask('POST', 'login/passkey', key.login(late))).status).toBe(401);
    expect((await ask('POST', 'passkey/register', new Authenticator(origin).register(adding), owner)).status).toBe(400);
  } finally { setSystemTime(); }
  expect((await signIn(key)).status).toBe(200);
});

test('an answer made for another site, or changed on the way, is refused', async () => {
  const { key } = await add(owner);
  const lies: Lie[] = [{ origin: 'http://elsewhere.example' }, { origin: 'http://localhost:1' }, { rpId: 'elsewhere.example' }, { tamper: true }, { type: 'webauthn.create' }];
  for (const lie of lies) expect([lie, (await signIn(key, lie)).status]).toEqual([lie, 401]);
  for (const lie of lies.filter(({ tamper, type }) => !tamper && !type)) expect([lie, (await add(owner, lie)).status]).toEqual([lie, 400]);
  expect((await add(owner, { type: 'webauthn.get' })).status).toBe(400);
  expect((await signIn(key)).status).toBe(200);
});

test('a passkey whose count goes back, as a copy of it would, is refused', async () => {
  const { key } = await add(owner);
  expect((await signIn(key, { counter: 7 })).status).toBe(200);
  expect((await signIn(key, { counter: 7 })).status).toBe(401);
  expect((await signIn(key, { counter: 3 })).status).toBe(401);
  expect((await signIn(key, { counter: 8 })).status).toBe(200);
});

test('a passkey that was removed lets nobody in, and only its own person removes it', async () => {
  const sam = await invite('sam@example.com');
  const { key } = await add(sam.cookie);
  const { key: mine } = await add(owner);
  await ask('DELETE', `passkey/${mine.id}`, undefined, sam.cookie);
  expect((await signIn(mine)).status).toBe(200);
  await ask('DELETE', `passkey/${key.id}`, undefined, sam.cookie);
  expect((await signIn(key)).status).toBe(401);
});

test('whoever was put out gets in with no passkey of theirs, nor adds one', async () => {
  const kim = await invite('kim@example.com');
  const { key } = await add(kim.cookie);
  const asked = await loginOptions();
  const adding = await registerOptions(kim.cookie);
  expect((await ask('DELETE', `people/${kim.id}`, undefined, owner)).status).toBe(200);
  expect((await ask('POST', 'login/passkey', key.login(asked))).status).toBe(401);
  expect((await ask('POST', 'passkey/register', new Authenticator(origin).register(adding), kim.cookie)).status).toBe(401);
  expect(app.auth.passkeys(kim.id)).toBe(0);
});

test('a thousand questions are kept open, and the oldest makes room', async () => {
  const { key } = await add(owner);
  const [first, second] = [await app.auth.loginOptions(), await app.auth.loginOptions()];
  for (let left = 999; left > 0; left -= 1) await app.auth.loginOptions();
  expect((await ask('POST', 'login/passkey', key.login(first))).status).toBe(401);
  expect((await ask('POST', 'login/passkey', key.login(second))).status).toBe(200);
});
