// A page of an earlier version and what it does about it: it loads the new one,
// once there is one and nothing half-written would be lost by it, and two tabs
// of different age are kept off one copy.

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';

import { BLOCKS } from '#core/shared/protocol.ts';
import type { Disk } from '../src/client/sync/disk.ts';
import { minds, renew, renewSoon, staysNew } from '../src/client/sync/renew.ts';
import { until } from './fakes.ts';

const PAGE = '<div id="root"></div><script src="/assets/new.js"></script><link href="/assets/new.css">';
let stored: Record<string, string> = {};
let reloads = 0;
let page: () => Promise<Response>;
const shelf = new Map<string, unknown>();
const added: string[] = [];

const names = ['window', 'document', 'caches', 'fetch', 'sessionStorage'] as const;
const real = Object.fromEntries(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
const put = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
const document = { activeElement: null as unknown };

beforeAll(() => {
  const caches = { open: async () => ({ match: async (at: string) => shelf.get(at), add: async (at: string) => { added.push(at); shelf.set(at, 'code'); }, put: async (at: string, response: Response) => void shelf.set(at, await response.text()) }) };
  put('window', { location: { reload: () => { reloads += 1; } }, caches });
  put('caches', caches);
  put('document', document);
  put('sessionStorage', { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => { stored[key] = value; } });
  put('fetch', () => page());
});
afterAll(() => { for (const name of names) { const was = real[name]; if (was) Object.defineProperty(globalThis, name, was); else delete (globalThis as Record<string, unknown>)[name]; } });
beforeEach(() => {
  stored = {};
  reloads = 0;
  page = async () => new Response(PAGE);
  shelf.clear();
  added.length = 0;
  document.activeElement = null;
});

test('a new page is loaded with its code already kept, and not again within a minute', async () => {
  shelf.set('/assets/new.css', 'had');
  expect(await renew()).toBe(true);
  expect([reloads, added, shelf.get('/')]).toEqual([1, ['/assets/new.js'], PAGE]);
  expect(await renew()).toBe(false);
  expect(reloads).toBe(1);
});

test.each([
  ['there is no line', () => Promise.reject(new TypeError('no line'))],
  ['the server is away', async () => new Response(PAGE, { status: 502 })],
  ['something else answers in its place', async () => new Response('<p>Sign in to the network</p>')],
])('nothing is loaded anew when %s, and it can be tried again at once', async (_, answer) => {
  page = answer;
  expect(await renew()).toBe(false);
  expect([reloads, stored]).toEqual([0, {}]);
});

test('the new page waits for a line that is half written, and is asked for once', async () => {
  const events = new EventTarget();
  minds(events);
  const field = Object.assign(new EventTarget(), { value: 'half a comm', isConnected: true, closest: () => 'form' });
  events.dispatchEvent(Object.defineProperty(new Event('input'), 'target', { value: field }));
  const first = renewSoon();
  expect(renewSoon()).toBe(first);
  await Bun.sleep(20);
  expect(reloads).toBe(0);
  // Sent, so there is nothing to lose any more. It looks again a second later.
  field.value = '';
  expect(await first).toBe(true);
  expect(reloads).toBe(1);
});

/** What a copy in the browser says of the blocks it was written with. */
const disk = (blocks?: number) => {
  const kept: Record<string, unknown> = blocks === undefined ? {} : { blocks };
  return { kept, disk: { get: async (key: string) => kept[key], set: async (key: string, value: unknown) => { kept[key] = value; } } as unknown as Disk };
};

test('a page notes on the copy which blocks it knows, and leaves a newer copy alone', async () => {
  for (const before of [undefined, BLOCKS - 1, BLOCKS]) {
    const copy = disk(before);
    let old = 0;
    await staysNew(copy.disk, () => { old += 1; });
    expect([copy.kept.blocks, old]).toEqual([BLOCKS, 0]);
  }
  const newer = disk(BLOCKS + 1);
  let old = 0;
  await staysNew(newer.disk, () => { old += 1; });
  // Loaded anew, and said to be old in case that did not help.
  expect([newer.kept.blocks, old, reloads]).toEqual([BLOCKS + 1, 1, 1]);
});

test('a tab that hears of a newer one beside it goes for the new page', async () => {
  let old = 0;
  await staysNew(disk().disk, () => { old += 1; });
  const beside = new BroadcastChannel('inkstone-blocks');
  try {
    beside.postMessage(BLOCKS);
    await Bun.sleep(20);
    expect([old, reloads]).toEqual([0, 0]);
    beside.postMessage(BLOCKS + 1);
    await until(() => old, 'it to say that it is old');
    expect(reloads).toBe(1);
  } finally { beside.close(); }
});
