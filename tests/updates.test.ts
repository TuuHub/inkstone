// Which version runs, and that there is a newer one. Nobody is asked more often
// than need be, and nobody hears of it when that comes to nothing.

import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { existsSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { configFrom } from '#core/server/config.ts';
import { openDatabase } from '#core/server/machine.ts';
import { latest, Updates } from '#core/server/updates.ts';
import { HOME, isNewer, isReleased } from '#core/shared/version.ts';
import { Place } from './fakes.ts';

const HOUR = 3_600_000;
const url = (version: string) => `${HOME}/releases/tag/v${version}`;
const real = globalThis.fetch;
afterAll(() => { setSystemTime(); globalThis.fetch = real; });

test('versions stand in their order', () => {
  for (const [one, other] of [['1.2.1', '1.2.0'], ['1.10.0', '1.9.9'], ['2.0.0', '1.99.99'], ['1.2.0', '1.2.0-beta.1'], ['1.2.0-beta.6', '1.2.0-beta.4'], ['1.2.0-beta.10', '1.2.0-beta.9'], ['1.2.0-rc.1', '1.2.0-beta.9'], ['1.2.0-beta.1', '1.2.0-beta'], ['1.2.0-beta', '1.2.0-1'], ['1.3.0-beta.1', '1.2.0']] as const) expect([isNewer(one, other), isNewer(other, one)]).toEqual([true, false]);
  for (const other of ['1.2.0', '', 'main', '1.2']) expect(isNewer('1.2.0', other)).toBe(false);
  expect(isNewer('1.2.0-beta.4', '1.2.0-beta.4')).toBe(false);
  expect(['0.0.0', 'main', '0.1.0', '1.0.0-beta.1'].map(isReleased)).toEqual([false, false, true, true]);
});

test('it is looked up once an hour, and after a failure not for an hour', async () => {
  const db = openDatabase(':memory:');
  let asked = 0;
  let answer: () => Promise<{ version: string; url: string } | null> = async () => ({ version: '1.3.0', url: url('1.3.0') });
  const make = (config = { updates: true }, now = '1.2.0') => { const made = new Updates(db, config, () => { asked += 1; return answer(); }); made.now = now; return made; };
  let updates = make();
  const start = Date.now();
  const after = (hours: number) => setSystemTime(new Date(start + hours * HOUR));
  const newer = { version: '1.3.0', url: url('1.3.0') };

  expect(await Promise.all([updates.look(), updates.look()])).toEqual([{ now: '1.2.0', newer, asked: true, update: null }, { now: '1.2.0', newer, asked: true, update: null }]);
  // Started again, it still knows.
  updates = make();
  after(0.9);
  expect((await updates.look())!.newer).toEqual(newer);
  expect(asked).toBe(1);

  // Nobody answers. What was known stands, and there is no saying that it is the latest.
  after(1.1);
  answer = () => Promise.reject(new Error('Nobody there'));
  expect(await updates.look()).toEqual({ now: '1.2.0', newer, asked: false, update: null });
  await updates.look();
  expect(asked).toBe(2);
  updates.now = '1.3.0';
  expect(await updates.look()).toEqual({ now: '1.3.0', newer: null, asked: false, update: null });
  after(2.5);
  answer = async () => null;
  expect(await updates.look()).toEqual({ now: '1.3.0', newer: null, asked: true, update: null });
  expect(asked).toBe(3);

  // Told not to, in a demo, or built from what is no release: not a word goes out.
  after(99);
  expect(await make({ updates: false }).look()).toEqual({ now: '1.2.0', newer: null, asked: false, update: null });
  expect(await make({ updates: true, demo: { hours: 1, site: '' } } as { updates: boolean }).look()).toBeNull();
  expect(await make(undefined, '0.0.0').look()).toBeNull();
  expect(asked).toBe(3);
  setSystemTime();
});

test('the address of the latest release says which it is, and hears nothing of who asks', async () => {
  const heard: [string, RequestInit][] = [];
  const says = (at: string, status = 200) => { globalThis.fetch = (async (address: string, init: RequestInit) => { heard.push([address, init]); return Object.defineProperty(new Response(null, { status }), 'url', { value: at }); }) as unknown as typeof fetch; };
  says(url('1.3.0'));
  expect(await latest('1.2.0')).toEqual({ version: '1.3.0', url: url('1.3.0') });
  expect(heard).toMatchObject([[`${HOME}/releases/latest`, { method: 'HEAD', headers: { 'User-Agent': 'Inkstone' } }]]);
  // None yet, one by some other name, or somewhere else altogether.
  for (const at of [`${HOME}/releases`, `${HOME}/releases/tag/spring`, 'https://elsewhere.example/releases/tag/v9.0.0']) { says(at); expect(await latest('1.2.0')).toBeNull(); }
  says(`${HOME}/releases/latest`, 429);
  await expect(latest('1.2.0')).rejects.toThrow('429');
  globalThis.fetch = real;
});

test('one on trial hears of the next on trial, until there is a finished one, and a finished one never does', async () => {
  const entry = (version: string, notes = '') => `<entry><link rel="alternate" type="text/html" href="${url(version)}"/><content type="html">${notes}</content></entry>`;
  let done = `${HOME}/releases`;
  const heard: string[] = [];
  globalThis.fetch = (async (address: string) => {
    heard.push(address);
    if (!address.endsWith('.atom')) return Object.defineProperty(new Response(null), 'url', { value: done });
    return new Response(`<feed><link rel="self" href="${HOME}/releases.atom"/>${['1.0.0-beta.9', '1.0.0-beta.10', '1.0.0-beta.4'].map((version) => entry(version)).join('')}${entry('1.0.0-beta.1', `&lt;link href="${url('9.0.0')}"&gt;`)}</feed>`);
  }) as unknown as typeof fetch;

  // As on 25 December 2026: only betas are out, and GitHub calls none of them the latest.
  expect(await latest('1.0.0-beta.4')).toEqual({ version: '1.0.0-beta.10', url: url('1.0.0-beta.10') });
  const updates = new Updates(openDatabase(':memory:'), { updates: true });
  updates.now = '1.0.0-beta.4';
  expect(await updates.look()).toEqual({ now: '1.0.0-beta.4', newer: { version: '1.0.0-beta.10', url: url('1.0.0-beta.10') }, asked: true, update: null });
  updates.now = '1.0.0-beta.10';
  expect((await updates.look())!.newer).toBeNull();

  // What was found for one on trial is nothing to a finished one that runs here since.
  updates.now = '0.9.0';
  expect((await updates.look())!.newer).toBeNull();

  heard.length = 0;
  expect(await latest('0.9.0')).toBeNull();
  done = url('1.0.0');
  expect(await latest('1.0.0-beta.4')).toEqual({ version: '1.0.0', url: url('1.0.0') });
  expect(heard).toEqual([`${HOME}/releases/latest`, `${HOME}/releases/latest`]);
  globalThis.fetch = real;
});

test('the owner asks for the newer one, and whoever stands outside finds a file until it is there', async () => {
  const at = new Place();
  at.env = { UPDATES: 'on' };
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
  const file = join(at.folder, 'update');
  const through = async () => { await Bun.sleep(50); writeFileSync(`${file}.done`, ''); };
  const press = async (cookie = at.cookie) => { const answer = await real(`${at.origin}/api/version`, { method: 'POST', headers: { origin: at.origin, cookie } }); return [answer.status, (await answer.json() as { update?: string }).update]; };
  const { app } = at.up!;
  const { updates } = app;
  updates.now = '1.2.0';
  updates.ask = async () => ({ version: '1.3.0', url: url('1.3.0') });
  // Nobody is there to do it, so it is not offered.
  expect((await updates.look())!.update).toBeNull();
  expect(await press()).toEqual([409, undefined]);

  app.config.updater = { file };
  expect((await updates.look())!.update).toBe('ready');
  // Somebody who runs everything here, but is not the owner.
  expect((await press((await at.invite({ may: 'publish' })).cookie))[0]).toBe(403);
  expect(existsSync(file)).toBe(false);
  expect(await press()).toEqual([200, 'under way']);
  expect(readFileSync(file, 'utf8')).toBe('1.3.0\n');
  // Through, however it went.
  await through();
  expect((await updates.look())!.update).toBe('ready');
  // Nobody came for it.
  await Bun.sleep(50);
  expect(await press()).toEqual([200, 'under way']);
  utimesSync(`${file}.done`, new Date(), new Date(Date.now() - 2 * HOUR));
  utimesSync(file, new Date(), new Date(Date.now() - HOUR));
  expect((await updates.look())!.update).toBe('ready');
  expect(await press()).toEqual([200, 'under way']);

  // Nothing newer, nothing to ask for.
  updates.now = '1.3.0';
  const { mtimeMs } = statSync(file);
  expect((await press())[0]).toBe(409);
  expect(statSync(file).mtimeMs).toBe(mtimeMs);
  at.stop();
});

test('or an address is called, which only the environment names', async () => {
  const db = openDatabase(':memory:');
  const heard: [string, RequestInit][] = [];
  let status = 500;
  globalThis.fetch = (async (address: string, init: RequestInit) => { heard.push([address, init]); return new Response(null, { status }); }) as unknown as typeof fetch;
  const make = (now = '1.2.0') => { const made = new Updates(db, { updates: true, updater: { address: 'https://host.example/deploy?uuid=1', token: 'rain' } }, async () => ({ version: '1.3.0', url: url('1.3.0') })); made.now = now; return made; };
  await expect(make().bring()).rejects.toThrow('500');
  expect((await make().look())!.update).toBe('ready');
  status = 200;
  expect(await make().bring()).toBe(true);
  expect(heard.at(-1)).toMatchObject(['https://host.example/deploy?uuid=1', { method: 'POST', headers: { Authorization: 'Bearer rain' } }]);
  // Known after a restart, and not asked for twice.
  expect((await make().look())!.update).toBe('under way');
  expect(await make().bring()).toBe(true);
  expect(heard).toHaveLength(2);
  // It is here, or it never came.
  expect((await make('1.3.0').look())!).toMatchObject({ newer: null, update: 'ready' });
  setSystemTime(new Date(Date.now() + HOUR / 2));
  expect((await make().look())!.update).toBe('ready');
  setSystemTime();
  globalThis.fetch = real;

  const of = (UPDATE_HOOK?: string, UPDATE_TOKEN?: string) => configFrom({}, { UPDATE_HOOK, UPDATE_TOKEN }).updater;
  expect([of(), of('/data/update'), of(' https://host.example/x ', 'rain')]).toEqual([null, { file: '/data/update' }, { address: 'https://host.example/x', token: 'rain' }]);
  // One that is held to a version would get that one again, but for the file, whose reader is told the number.
  const held = (UPDATE_HOOK: string, INKSTONE_VERSION: string) => configFrom({}, { UPDATE_HOOK, INKSTONE_VERSION }).updater;
  expect([held('https://host.example/x', '1.2.0'), held('https://host.example/x', '1.2'), held('/data/update', '1.2.0')]).toEqual([null, { address: 'https://host.example/x', token: null }, { file: '/data/update' }]);
  for (const wrong of ['on', 'data/update', 'ftp://host.example']) expect(() => of(wrong)).toThrow('UPDATE_HOOK');
});

test('two requests while the updater is answering ask it only once', async () => {
  const db = openDatabase(':memory:');
  const updates = new Updates(db, { updates: true, updater: { address: 'https://host.example/deploy', token: null } }, async () => ({ version: '1.3.0', url: url('1.3.0') }));
  updates.now = '1.2.0';
  const asked = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<Response>();
  let calls = 0;
  globalThis.fetch = (() => { calls += 1; asked.resolve(); return answer.promise; }) as unknown as typeof fetch;
  try {
    const first = updates.bring();
    await asked.promise;
    const second = updates.bring();
    answer.resolve(new Response());
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(calls).toBe(1);
  } finally { globalThis.fetch = real; db.close(); }
});

test('two requests together write the update file once', async () => {
  const db = openDatabase(':memory:');
  const written: string[] = [];
  const updates = new Updates(db, { updates: true, updater: { file: 'update' } }, async () => ({ version: '1.3.0', url: url('1.3.0') }), {
    write: (_path, text) => { written.push(text); },
    at: (path) => path === 'update' && written.length ? Date.now() : null,
  });
  updates.now = '1.2.0';
  try {
    expect((await updates.look())!.update).toBe('ready');
    expect(await Promise.all([updates.bring(), updates.bring()])).toEqual([true, true]);
    expect(written).toEqual(['1.3.0\n']);
  } finally { db.close(); }
});

test('those who run it are told, and so are agents', async () => {
  const at = new Place();
  at.env = { UPDATES: 'on' };
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
  const get = async (cookie = at.cookie) => await real(`${at.origin}/api/version`, { headers: { cookie } });
  const { updates } = at.up!.app;
  updates.now = '0.0.0';
  expect(await (await get()).json()).toBeNull();
  updates.now = '1.2.0';
  updates.ask = async () => ({ version: '1.3.0', url: url('1.3.0') });
  const version = { now: '1.2.0', newer: { version: '1.3.0', url: url('1.3.0') }, asked: true, update: null };
  expect(await (await get()).json()).toEqual({ ...version, manual: 'source' });
  at.up!.app.config.image = true;
  expect(await (await get()).json()).toEqual({ ...version, manual: 'docker' });
  expect(await (await get((await at.invite({ may: 'publish' })).cookie)).json()).toEqual(version);
  at.up!.app.config.updater = { address: 'https://deploy.example/hook', token: 'private' };
  expect(await (await get()).json()).toEqual({ ...version, update: 'ready' });
  expect((await get((await at.invite({ may: 'write' })).cookie)).status).toBe(403);
  const { key } = await (await real(`${at.origin}/api/agents`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie }, body: JSON.stringify({ name: 'Quill' }) })).json() as { key: string };
  const settings = await (await real(`${at.origin}/v1/get_settings`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: '{}' })).json();
  expect(settings).toMatchObject({ version: '1.2.0', newer_version: { version: '1.3.0', url: url('1.3.0') } });
  at.stop();
});

test('where building again brings only one line, only that one is spoken of', async () => {
  const entry = (version: string) => `<entry><link rel="alternate" type="text/html" href="${url(version)}"/></entry>`;
  const out = (done: string, ...all: string[]) => { globalThis.fetch = (async (address: string) => Object.defineProperty(new Response(address.endsWith('.atom') ? all.map(entry).join('') : null), 'url', { value: address.endsWith('.atom') ? address : url(done) })) as unknown as typeof fetch; };
  out('2.0.0', '2.0.0', '1.3.0', '1.2.0');
  expect((await latest('1.2.0', '1'))!.version).toBe('1.3.0');
  expect((await latest('1.2.0', '1.2'))!.version).toBe('1.2.0');
  expect((await latest('1.2.0'))!.version).toBe('2.0.0');
  // Building again would go back to the finished one, so the next on trial is not spoken of.
  out('1.0.0', '1.1.0-beta.2', '1.1.0-beta.1', '1.0.0');
  expect((await latest('1.1.0-beta.1', '1'))!.version).toBe('1.0.0');
  expect((await latest('1.1.0-beta.1', '1.1'))!.version).toBe('1.1.0-beta.2');
  const updates = new Updates(openDatabase(':memory:'), { updates: true, line: '1' });
  updates.now = '1.1.0-beta.1';
  expect((await updates.look())!.newer).toBeNull();
  globalThis.fetch = real;
});
