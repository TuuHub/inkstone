// A browser that was here before is told of the texts it cannot know of, and of
// no others. It has all of them all the same.

import { afterEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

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
const change = (at: Place, op: 'create' | 'update' | 'delete', record: string, set: object = {}, model = 'post') => at.store.apply({ id: crypto.randomUUID(), model, record, op, set, at: new Date().toISOString() }, 'owner');
const make = (at: Place, id: string, space = 'space-open') => { change(at, 'create', id, { title: id, space, lang: 'en' }); say(at, id, `The words of ${id}`); };
const place = async (posts = 12) => {
  const at = await new Place().start();
  places.push(at);
  for (const id of ['space-open', 'space-shut']) change(at, 'create', id, { kind: 'notes', name: id }, 'space');
  for (let n = 0; n < posts; n += 1) make(at, `post-${n}`);
  return at;
};
const all = async (tab: Tab) => { await settled(tab); await until(() => tab.sync.lacks === 0, 'all of the texts'); };
/** Once all of it is there, that is put by too. */
const putBy = async (tab: Tab) => { const { going } = (tab.sync as Any).disk; do { await Promise.all(going); await Bun.sleep(1); } while (going.size); };
/** What this browser has on its disk, with nobody to ask. */
const kept = async (tab: Tab, body: string) => {
  await putBy(tab);
  const doc = new Y.Doc();
  for (const update of (await (tab.sync as Any).disk.text(body)).updates) Y.applyUpdate(doc, update);
  return words(doc);
};
const last = (tab: Tab) => { const { type, whole, bodies } = tab.told.findLast((one) => ['since', 'all'].includes(one.type))!; return { type, isWhole: whole !== undefined, told: Object.keys(bodies!).sort() }; };
/** Its page is closed, and opened again later. What it says goes to the disk first. */
const again = async (mine: Browser, meanwhile: () => unknown = () => undefined): Promise<Tab> => {
  for (const tab of [...mine.tabs]) { await putBy(tab); tab.kill(); }
  await meanwhile();
  const tab = await mine.open();
  await all(tab);
  return tab;
};
const isSame = async (at: Place, tab: Tab) => {
  for (const { id } of tab.sync.posts) expect([id, await kept(tab, id)]).toEqual([id, at.text(id)]);
  expect(tab.sync.revisions).toEqual(at.store.revisions());
};

test('whoever comes back hears of the texts that changed, and knows how far all of them are', async () => {
  const at = await place();
  const mine = browser(at);
  await all(await mine.open());
  let tab = await again(mine, () => { say(at, 'post-3', 'and more'); make(at, 'post-new'); });
  expect(last(tab)).toEqual({ type: 'since', isWhole: true, told: ['post-3', 'post-new'] });
  await isSame(at, tab);
  tab = await again(mine);
  expect(last(tab)).toEqual({ type: 'since', isWhole: true, told: [] });
  await isSame(at, tab);
  // The same for a line that was only cut, and for a server that began anew.
  mine.goOffline();
  say(at, 'post-4', 'while it was gone');
  mine.goOnline();
  await until(() => last(tab).told.length === 1, 'the line');
  await all(tab);
  expect(last(tab)).toEqual({ type: 'since', isWhole: true, told: ['post-4'] });
  at.stop();
  await at.start();
  await until(() => tab.told.filter(({ type }) => type === 'since').length === 3, 'the line to the new one', 10_000);
  await all(tab);
  expect(last(tab)).toEqual({ type: 'since', isWhole: true, told: [] });
  await isSame(at, tab);
});

test('what was still on its way is told of again', async () => {
  const at = await place(60);
  const mine = browser(at);
  await all(await mine.open());
  await isSame(at, await again(mine, () => { for (let n = 0; n < 60; n += 1) say(at, `post-${n}`, 'and more'); }));
  for (const tab of [...mine.tabs]) tab.kill();
  for (let n = 0; n < 60; n += 1) say(at, `post-${n}`, 'and the last');
  // This time the line goes down in the middle.
  const { body } = at.store.constructor.prototype;
  let left = 20;
  at.store.body = function read(this: object, id: string) { if ((left -= 1) === 0) mine.goOffline(); return body.call(this, id); };
  const tab = await mine.open();
  await until(() => left <= 0 && tab.sync.lacks === null, 'the middle');
  delete at.store.body;
  mine.goOnline();
  await until(() => last(tab) && tab.told.filter(({ type }) => type === 'since').length === 2, 'the line');
  await all(tab);
  expect(last(tab).isWhole).toBe(true);
  expect(last(tab).told).toHaveLength(60);
  await isSame(at, tab);
});

test('what waited to be told when the line went down is told of', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  await all(tab);
  await tab.text('post-1');
  await until(() => at.up!.app.lines.at('post-1').size === 1, 'them to look at it');
  // The second change to a text that nobody looks at waits a moment. One to the text on the screen does not.
  for (const line of ['one', 'two']) say(at, 'post-2', line);
  say(at, 'post-1', 'three');
  await until(() => (tab.sync as Any).meta.get('post-1').rev === at.store.revOf('post-1'), 'what is on the screen');
  expect((tab.sync as Any).meta.get('post-2').rev).toBeLessThan(at.store.revOf('post-2'));
  const back = await again(mine);
  expect(last(back).told).toContain('post-2');
  await isSame(at, back);
});

test('a post that was brought back, or into their sight, comes with its text', async () => {
  const at = await place();
  make(at, 'post-far', 'space-shut');
  change(at, 'delete', 'post-5');
  const one = await at.invite({ may: 'write', spaces: ['space-open'] });
  const [mine, theirs] = [browser(at), browser(at, one)];
  for (const each of [mine, theirs]) await all(await each.open());
  const meanwhile = () => { at.store.restore('post-5', 'owner'); change(at, 'update', 'post-far', { space: 'space-open' }); };
  for (const each of [mine, theirs]) for (const tab of [...each.tabs]) { await putBy(tab); tab.kill(); }
  meanwhile();
  for (const each of [mine, theirs]) {
    const tab = await each.open();
    await all(tab);
    expect(tab.sync.posts.some(({ id }) => id === 'post-5')).toBe(true);
    expect(await kept(tab, 'post-5')).toBe('The words of post-5');
    expect(await kept(tab, 'post-far')).toBe('The words of post-far');
  }
});

test('one that comes to them while they are here has all of its text once somebody writes in it', async () => {
  const at = await place();
  for (const id of ['post-far', 'post-off']) make(at, id, 'space-shut');
  const mine = browser(at, await at.invite({ may: 'write', spaces: ['space-open'] }));
  let tab = await mine.open();
  await all(tab);
  for (const id of ['post-far', 'post-off']) change(at, 'update', id, { space: 'space-open' });
  await until(() => tab.sync.posts.some(({ id }) => id === 'post-off'), 'the posts');
  say(at, 'post-far', 'and more');
  await until(() => (tab.sync as Any).meta.get('post-far')?.rev === at.store.revOf('post-far'), 'its text');
  await all(tab);
  expect(await kept(tab, 'post-far')).toBe('The words of post-far|and more');
  // Nobody wrote in the other. It is told of when they come back.
  tab = await again(mine);
  expect(last(tab)).toEqual({ type: 'since', isWhole: true, told: ['post-far', 'post-off'] });
  expect(await kept(tab, 'post-off')).toBe('The words of post-off');
});

test('what somebody wrote in a text that they did not have yet is not taken for all of it', async () => {
  const at = await place();
  make(at, 'post-far', 'space-shut');
  const tab = await browser(at, await at.invite({ may: 'write', spaces: ['space-open'] })).open();
  await all(tab);
  change(at, 'update', 'post-far', { space: 'space-open' });
  await until(() => tab.sync.posts.some(({ id }) => id === 'post-far'), 'the post');
  const empty = new Y.Doc();
  write(empty, 'and more');
  at.store.write('post-far', Y.encodeStateAsUpdate(empty), 'owner');
  await until(() => (tab.sync as Any).meta.get('post-far')?.rev === at.store.revOf('post-far'), 'its text');
  await all(tab);
  expect(await kept(tab, 'post-far')).toBe(at.text('post-far'));
});

test('a text that one tab has open and another began anew is whole on the disk', async () => {
  const at = await place();
  const mine = browser(at);
  const one = await mine.open();
  await all(one);
  await one.text('post-5');
  await until(() => (one.sync as Any).texts.get('post-5').level, 'the answer about it');
  // Deleted, brought back while nobody here can hear of it, and written in before it is here again.
  change(at, 'delete', 'post-5');
  await until(() => !one.sync.posts.some(({ id }) => id === 'post-5'), 'the deletion');
  await putBy(one);
  mine.goOffline();
  at.store.restore('post-5', 'owner');
  const two = await mine.open();
  write(await two.text('post-5'), 'and more');
  await putBy(two);
  two.kill();
  mine.goOnline();
  await all(one);
  expect(at.text('post-5')).toContain('and more');
  expect(at.text('post-5')).toContain('The words of post-5');
  expect(await kept(one, 'post-5')).toBe(at.text('post-5'));
});

test('once a day, and with too many missing, it is told of all', async () => {
  const at = await place();
  const mine = browser(at);
  let tab = await mine.open();
  await all(tab);
  await putBy(tab);
  const { disk, whole } = tab.sync as Any;
  await disk.set('whole', { ...whole, at: whole.at - 25 * 3_600_000 });
  tab = await again(mine);
  expect(last(tab)).toMatchObject({ type: 'since', isWhole: false });
  expect(last(tab).told).toHaveLength(12);
  tab = await again(mine, () => { for (let n = 0; n < 101; n += 1) change(at, 'create', `post-bare-${n}`, { title: `${n}`, space: 'space-open' }); });
  expect(last(tab)).toMatchObject({ type: 'since', isWhole: true });
  tab = await again(mine);
  expect(last(tab)).toMatchObject({ type: 'since', isWhole: false });
  await isSame(at, tab);
});
