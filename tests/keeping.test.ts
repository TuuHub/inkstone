// Offline mode at work: what it fetches, what it says of how far it is, and what
// it lets go. The browser around it is made up, and its clock is turned by hand.

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

import { canKeep, forgetOffline, offline, setOffline, startOffline } from '../src/client/sync/offline.ts';
import type { Sync } from '../src/client/sync/sync.ts';
import { until, write } from './fakes.ts';

const HASH = 'a'.repeat(32);
const A = `/media/${HASH}.webp`;
const B = '/media/b.jpg';
const FAR = 'https://pics.example/far.jpg';

type Shelves = Map<string, Map<string, Response>>;
const shelves: Shelves = new Map();
/** Set with `setTimeout` and not yet run. */
let timers: { run: () => void; wait: number }[] = [];
let answers: Record<string, () => Response> = {};
let asked: string[] = [];
let storage: Record<string, string> = {};
let quota = { usage: 0, quota: 10 ** 12 };
let full = false;
/** Whether our own server answers, when another site does not. */
let line = true;

const bare = (at: string | { url: string }) => (typeof at === 'string' ? at : at.url).replace('https://here.example', '');
const shelf = (name: string) => {
  const all = shelves.get(name) ?? new Map<string, Response>();
  shelves.set(name, all);
  return {
    put: async (at: string, response: Response) => { if (full) throw new DOMException('no room', 'QuotaExceededError'); all.set(bare(at), response); },
    keys: async () => [...all.keys()].map((at) => ({ url: at.startsWith('/') ? `https://here.example${at}` : at })),
    delete: async (at: string | { url: string }) => all.delete(bare(at)),
  };
};
const caches = {
  open: async (name: string) => shelf(name),
  delete: async (name: string) => shelves.delete(name),
  match: async (at: string, { cacheName }: { cacheName?: string } = {}) => {
    for (const name of cacheName ? [cacheName] : shelves.keys()) { const hit = shelves.get(name)?.get(bare(at)); if (hit) return hit.clone(); }
    return undefined;
  },
};

const fetched = async (at: string): Promise<Response> => {
  asked.push(at);
  if (at === '/files.json') {
    if (!line) throw new TypeError('no line');
    return new Response('["/assets/app.js"]', { headers: { 'content-type': 'application/json' } });
  }
  const answer = answers[at];
  if (!answer) throw new TypeError(`refused: ${at}`);
  return answer();
};

const real = Object.fromEntries((['window', 'document', 'caches', 'localStorage', 'fetch', 'navigator'] as const).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
const prod = process.env.PROD;
const put = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

/** A library with one text, as far as offline mode asks it anything. */
const library = () => {
  const doc = new Y.Doc();
  write(doc, 'words');
  const noted: Record<string, unknown> = {};
  const listeners: (() => void)[] = [];
  const sync = {
    lacks: 0 as number | null,
    posts: [{ cover: A }] as unknown[], spaces: [] as unknown[], settings: {}, blocks: [], you: null,
    rev: 1, reads: 0,
    copies: () => new Map([['one', sync.rev]]),
    glance: async (_: string, look: (doc: Y.Doc) => unknown) => { sync.reads += 1; return look(doc); },
    noted: async (key: string) => noted[key],
    note: async (key: string, value: unknown) => { noted[key] = value; },
    subscribe: (listener: () => void) => { listeners.push(listener); return () => undefined; },
    onTurn: (listener: () => void) => { listeners.push(listener); },
    changed: () => { for (const listener of listeners) listener(); },
  };
  return { doc, sync };
};
const start = (sync: ReturnType<typeof library>['sync']) => startOffline(sync as unknown as Sync);

/** Lets what was put off happen, and waits for what it says at the end. */
async function turn(state: string): Promise<number[]> {
  const due = timers;
  timers = [];
  for (const { run } of due) run();
  await until(() => offline().state === state, `${state}, not ${offline().state}`, 2000);
  // What it does after saying so.
  await Bun.sleep(0);
  return due.map(({ wait }) => wait);
}

beforeAll(() => {
  process.env.PROD = '1';
  put('window', {
    setTimeout: (run: () => void, wait: number) => timers.push({ run, wait }),
    clearTimeout: (id: number) => { if (id) timers.splice(id - 1, 1); },
    addEventListener: () => undefined, location: { origin: 'https://here.example' }, caches,
  });
  put('document', { readyState: 'complete' });
  put('caches', caches);
  put('fetch', fetched);
  put('localStorage', { getItem: (key: string) => storage[key] ?? null, setItem: (key: string, value: string) => { storage[key] = value; }, removeItem: (key: string) => { delete storage[key]; } });
  put('navigator', { serviceWorker: { ready: Promise.resolve() }, storage: { estimate: async () => quota, persist: async () => true } });
});
afterAll(async () => {
  await forgetOffline();
  for (const [name, was] of Object.entries(real)) if (was) Object.defineProperty(globalThis, name, was); else delete (globalThis as Record<string, unknown>)[name];
  if (prod === undefined) delete process.env.PROD; else process.env.PROD = prod;
});
beforeEach(async () => {
  await forgetOffline();
  shelves.clear();
  timers = [];
  asked = [];
  storage = {};
  quota = { usage: 0, quota: 10 ** 12 };
  full = false;
  line = true;
  answers = { [A]: () => new Response('a'), [B]: () => new Response('b'), [FAR]: () => new Response('far'), '/assets/app.js': () => new Response('code') };
});
const kept = () => [...shelves.get('offline')?.keys() ?? []].sort();

test('offline mode keeps the app and every picture, also those only a text speaks of', async () => {
  const { doc, sync } = library();
  const picture = new Y.XmlElement('image');
  picture.setAttribute('src', B);
  const film = new Y.XmlElement('video');
  film.setAttribute('src', '/media/c.mp4');
  const made = new Y.XmlElement('html');
  made.setAttribute('html', `<p><img alt="" src="${FAR}?a=1&amp;b=2"></p>`);
  doc.getXmlFragment('default').push([picture, film, made]);
  answers[`${FAR}?a=1&b=2`] = () => new Response('far');
  expect(canKeep()).toBe(true);
  start(sync);
  expect(offline().on).toBe(false);
  setOffline(true);
  expect(offline()).toMatchObject({ on: true, state: 'keeping' });
  await turn('ready');
  expect(kept()).toEqual(['/assets/app.js', B, A, `${FAR}?a=1&b=2`].sort());
  expect(offline()).toMatchObject({ lost: 0, done: 4, of: 4 });
  expect(JSON.parse(storage.offline!)).toMatchObject({ state: 'ready' });
});

test('a picture that was looked at here is taken from there, and one that nothing shows any more is let go', async () => {
  const { sync } = library();
  await shelf('media').put(A, new Response('seen'));
  start(sync);
  setOffline(true);
  await turn('ready');
  expect(asked).not.toContain(A);
  expect(await shelves.get('offline')!.get(A)!.clone().text()).toBe('seen');
  sync.posts = [{ cover: B }];
  sync.changed();
  // A while after the last change, not at each one.
  expect(timers.map(({ wait }) => wait)).toEqual([3000]);
  await turn('ready');
  expect(kept()).toEqual(['/assets/app.js', B]);
});

test('a text is read again for its pictures only once it has changed', async () => {
  const { sync } = library();
  start(sync);
  setOffline(true);
  await turn('ready');
  expect(sync.reads).toBe(1);
  for (const [rev, reads] of [[1, 1], [2, 2]] as const) {
    sync.rev = rev;
    sync.posts = [{ cover: B, at: rev }];
    sync.changed();
    await turn('ready');
    expect(sync.reads).toBe(reads);
  }
});

test('the pictures wait for the texts, and for a line to have them by', async () => {
  const { sync } = library();
  sync.lacks = null;
  start(sync);
  setOffline(true);
  await turn('waits');
  expect(kept()).toEqual([]);
  sync.lacks = 2;
  sync.changed();
  await turn('keeping');
  // Looked for again soon, as texts come in one by one.
  expect(timers.map(({ wait }) => wait)).toEqual([500]);
  sync.lacks = 0;
  await turn('ready');
  expect(kept()).toContain(A);
});

test('a picture that is not to be had is counted as lost and holds up nothing', async () => {
  const { sync } = library();
  sync.posts = [{ cover: A, shareImage: FAR }, { cover: B }];
  answers[B] = () => new Response('', { status: 404 });
  // The other site does not let a page read it, and our own server answers.
  delete answers[FAR];
  start(sync);
  setOffline(true);
  await turn('ready');
  expect(offline().lost).toBe(2);
  expect(kept()).toEqual(['/assets/app.js', A]);
});

test('a server that is busy, or no line, is waited for and asked again', async () => {
  const { sync } = library();
  answers[A] = () => new Response('', { status: 503 });
  start(sync);
  setOffline(true);
  await turn('waits');
  expect(timers.map(({ wait }) => wait)).toEqual([30_000]);
  answers[A] = () => new Response('a');
  await turn('ready');
  expect(offline().lost).toBe(0);
  // Neither the other site nor our own server answers: that is the line, and not the picture.
  sync.posts = [{ cover: A, shareImage: FAR }];
  delete answers[FAR];
  line = false;
  sync.changed();
  await turn('waits');
  expect(offline().lost).toBe(0);
});

test.each([['the browser says so', () => { quota = { usage: 900, quota: 1000 }; }], ['the browser only finds out', () => { full = true; }]])('it stops where there is no room, when %s', async (_, fill) => {
  const { sync } = library();
  const many = Array.from({ length: 30 }, (__, at) => `/media/p${at}.jpg`);
  for (const at of many) answers[at] = () => new Response('p');
  sync.posts = many.map((cover) => ({ cover }));
  fill();
  start(sync);
  setOffline(true);
  await turn('full');
  // Those already on their way may still land, and no more are asked for.
  expect(asked.filter((at) => at.startsWith('/media/')).length).toBeLessThan(12);
});

test('turning it off, or signing out, leaves no copies of pictures behind', async () => {
  const { sync } = library();
  start(sync);
  setOffline(true);
  await turn('ready');
  setOffline(false);
  expect(offline()).toMatchObject({ on: false, bytes: 0 });
  expect([storage.offline, shelves.has('offline')]).toEqual([undefined, false]);
  await shelf('media').put(B, new Response('seen'));
  await shelf('pieces').put(B, new Response('seen'));
  await forgetOffline();
  expect([...shelves.keys()].filter((name) => name !== 'app')).toEqual([]);
});
