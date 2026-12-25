// Which version runs, and that there is a newer one. Nobody is asked more often
// than need be, and nobody hears of it when that comes to nothing.

import { afterAll, expect, setSystemTime, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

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

  expect(await Promise.all([updates.look(), updates.look()])).toEqual([{ now: '1.2.0', newer, asked: true }, { now: '1.2.0', newer, asked: true }]);
  // Started again, it still knows.
  updates = make();
  after(0.9);
  expect((await updates.look())!.newer).toEqual(newer);
  expect(asked).toBe(1);

  // Nobody answers. What was known stands, and there is no saying that it is the latest.
  after(1.1);
  answer = () => Promise.reject(new Error('Nobody there'));
  expect(await updates.look()).toEqual({ now: '1.2.0', newer, asked: false });
  await updates.look();
  expect(asked).toBe(2);
  updates.now = '1.3.0';
  expect(await updates.look()).toEqual({ now: '1.3.0', newer: null, asked: false });
  after(2.5);
  answer = async () => null;
  expect(await updates.look()).toEqual({ now: '1.3.0', newer: null, asked: true });
  expect(asked).toBe(3);

  // Told not to, in a demo, or built from what is no release: not a word goes out.
  after(99);
  expect(await make({ updates: false }).look()).toEqual({ now: '1.2.0', newer: null, asked: false });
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
  expect(await updates.look()).toEqual({ now: '1.0.0-beta.4', newer: { version: '1.0.0-beta.10', url: url('1.0.0-beta.10') }, asked: true });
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

test('those who run it are told, and so are agents', async () => {
  const at = new Place();
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
  const get = async (cookie = at.cookie) => await real(`${at.origin}/api/version`, { headers: { cookie } });
  const { updates } = at.up!.app;
  updates.now = '0.0.0';
  expect(await (await get()).json()).toBeNull();
  updates.now = '1.2.0';
  updates.ask = async () => ({ version: '1.3.0', url: url('1.3.0') });
  expect(await (await get()).json()).toEqual({ now: '1.2.0', newer: { version: '1.3.0', url: url('1.3.0') }, asked: true });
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
