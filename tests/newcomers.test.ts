// A browser that has nothing yet is given the library as it was made ready for
// all who are new, and has everything all the same.

import { afterEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

import { packOf, packsFor, readPack, writePack } from '#core/shared/packs.ts';
import { Browser, Place, settled, until, words, write, type Tab } from './fakes.ts';

type Any = Record<string, any>;
const places: Place[] = [];
const browsers: Browser[] = [];
const browser = (at: Place, person?: ConstructorParameters<typeof Browser>[1]) => { const made = new Browser(at, person); browsers.push(made); return made; };
afterEach(() => {
  for (const made of browsers.splice(0)) for (const tab of [...made.tabs]) tab.kill();
  for (const made of places.splice(0)) made.stop();
});

const say = (at: Place, body: string, line: string) => {
  const doc: Y.Doc = at.store.doc(body);
  const from = Y.encodeStateVector(doc);
  write(doc, line);
  at.store.write(body, Y.encodeStateAsUpdate(doc, from), 'owner');
};
const make = (at: Place, id: string, space: string, line = `The words of ${id}`) => {
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title: id, space }, at: new Date().toISOString() }, 'owner');
  say(at, id, line);
};
/** A library with two spaces, and what is asked of it. */
const place = async (posts = 300) => {
  const at = await new Place().start();
  places.push(at);
  for (const id of ['space-open', 'space-shut']) at.store.apply({ id: crypto.randomUUID(), model: 'space', record: id, op: 'create', set: { kind: 'notes', name: id }, at: new Date().toISOString() }, 'owner');
  for (let n = 0; n < posts; n += 1) make(at, `post-${n}`, n % 10 ? 'space-open' : 'space-shut');
  const asked: string[] = [];
  const { body } = at.store.constructor.prototype;
  /** The texts that were read for somebody. */
  at.store.body = function read(this: object, id: string) { asked.push(id); return body.call(this, id); };
  const ask = (path: string, cookie = at.cookie) => fetch(`${at.origin}/api/${path}`, { headers: { cookie } });
  return Object.assign(at, { asked, ask });
};
const lacks = (tab: Tab) => tab.sync.lacks;
const all = async (tab: Tab) => { await settled(tab); await until(() => lacks(tab) === 0, 'all of the texts'); };
/** What this browser has on its disk, with nobody to ask. */
const kept = async (tab: Tab, body: string) => {
  const { updates } = await (tab.sync as Any).disk.text(body);
  const doc = new Y.Doc();
  for (const update of updates) Y.applyUpdate(doc, update);
  return words(doc);
};

test('a pack says what was put into it, and a post stays in its own', () => {
  const texts = [{ body: 'post-1', rev: 7, state: new Uint8Array([1, 2, 3]) }, { body: 'post-1:en', rev: 90_000, state: new Uint8Array() }];
  expect(readPack(writePack(texts))).toEqual(texts);
  expect([0, 1, 64, 65, 10_000].map(packsFor)).toEqual([1, 1, 1, 1, 128]);
  for (const names of [(n: number) => `post-${n}`, (n: number) => `post-${String(n * 10).padStart(6, '0')}`, () => `post-${crypto.randomUUID()}`]) {
    const sizes = new Array<number>(128).fill(0);
    for (let n = 0; n < 10_000; n += 1) sizes[packOf(names(n), 128)]! += 1;
    expect(Math.max(...sizes)).toBeLessThan(130);
  }
});

test('a new browser has every text without asking for each, and what is new after that', async () => {
  const at = await place();
  const tab = await browser(at).open();
  await all(tab);
  expect(tab.sync.posts).toHaveLength(300);
  for (const id of ['post-0', 'post-1', 'post-149']) expect(await kept(tab, id)).toBe(`The words of ${id}`);
  expect(new Set(at.asked).size).toBe(300);
  // The next one is given what the first was.
  at.asked.length = 0;
  say(at, 'post-3', 'and more');
  const next = await browser(at).open();
  await all(next);
  expect([...new Set(at.asked)]).toEqual(['post-3']);
  expect(await kept(next, 'post-3')).toBe('The words of post-3|and more');
  // Both hear of what comes now.
  say(at, 'post-5', 'later');
  make(at, 'post-new', 'space-open');
  for (const one of [tab, next]) await until(() => (one.sync as Any).meta.get('post-5').rev === at.store.revOf('post-5') && (one.sync as Any).meta.get('post-new')?.rev === at.store.revOf('post-new'), 'the rest');
  expect(await kept(next, 'post-5')).toBe('The words of post-5|later');
});

test('what happened since the library was made ready comes by the line', async () => {
  const at = await place(60);
  await all(await browser(at).open());
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-1', op: 'update', set: { title: 'Other' }, at: new Date().toISOString() }, 'owner');
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-2', op: 'delete', set: {}, at: new Date().toISOString() }, 'owner');
  const { records } = await (await at.ask('library?for=owner')).json() as Any;
  expect(records.some(({ record }: Any) => record.id === 'post-2')).toBe(true);
  const tab = await browser(at).open();
  await all(tab);
  expect(tab.sync.posts.find(({ id }) => id === 'post-1')!.title).toBe('Other');
  expect(tab.sync.posts.some(({ id }) => id === 'post-2')).toBe(false);
  expect((tab.sync as Any).lastSync).toBe(at.store.last());
});

test('it is only what somebody may see', async () => {
  const at = await place();
  const one = await at.invite({ may: 'write', spaces: ['space-open'] });
  expect((await at.ask('library?for=owner', one.cookie)).status).toBe(409);
  const told = await (await at.ask(`library?for=${one.id}`, one.cookie)).text();
  expect(told).toContain('post-1"');
  expect(told).not.toContain('space-shut');
  expect(told).not.toContain('post-10"');
  const counts = await (await at.ask('texts', one.cookie)).json() as Record<string, number>;
  expect(Object.keys(counts)).toEqual(['space-open']);
  const packs = await (await at.ask('texts')).json() as Record<string, number>;
  expect((await at.ask(`texts/space-shut/${packs['space-shut']}/0`, one.cookie)).status).toBe(404);
  for (const strange of ['space-open/3/0', `space-open/${counts['space-open']}/99`, 'space-open/x/y', 'nowhere/1/0']) expect((await at.ask(`texts/${strange}`)).status).toBe(404);

  const tab = await browser(at, one).open();
  await all(tab);
  expect(tab.sync.posts).toHaveLength(270);
  expect((tab.sync as Any).meta.has('post-10')).toBe(false);
  // One that leaves the space is in no pack from then on, however lately that was made.
  const read = async () => {
    const texts = [];
    for (let n = 0; n < counts['space-open']!; n += 1) texts.push(...readPack(new Uint8Array(await (await at.ask(`texts/space-open/${counts['space-open']}/${n}`, one.cookie)).arrayBuffer())));
    return texts.map(({ body }) => body);
  };
  expect(await read()).toContain('post-7');
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-7', op: 'update', set: { space: 'space-shut' }, at: new Date().toISOString() }, 'owner');
  const now = await read();
  expect(now).not.toContain('post-7');
  expect(now).toHaveLength(269);
});

test('without an answer the line gives all of it', async () => {
  const at = await place(60);
  const mine = browser(at);
  const { fetch: open } = at.up!.app;
  at.up!.app.fetch = (request: Request, hold: unknown) => (/\/api\/(?:library|texts)/u.test(request.url) ? new Response(null, { status: 500 }) : open(request, hold));
  const tab = await mine.open();
  await all(tab);
  expect(tab.sync.posts).toHaveLength(60);
  expect(await kept(tab, 'post-59')).toBe('The words of post-59');
});
