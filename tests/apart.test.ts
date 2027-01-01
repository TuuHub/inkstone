// Two that wrote in one sentence while there was no line between them. What
// comes of it reads like something one of them wrote, and the words of the
// other wait beside it.

import { afterEach, expect, setSystemTime, test } from 'bun:test';
import * as Y from 'yjs';

import { add, all, Browser, drop, line, part, Place, settled, swap, turn, until, words, write } from './fakes.ts';

const places: Place[] = [];
const browsers: Browser[] = [];
const place = async () => { const made = await new Place().start(); places.push(made); return made; };
const browser = (at: Place) => { const made = new Browser(at); browsers.push(made); return made; };
afterEach(() => {
  setSystemTime();
  for (const made of browsers.splice(0)) for (const tab of [...made.tabs]) tab.kill();
  for (const made of places.splice(0)) made.stop();
});
const quiet = () => Bun.sleep(250);

/** Sets the clock to so many minutes ago. */
const ago = (minutes: number) => { setSystemTime(); if (minutes) setSystemTime(new Date(Date.now() - minutes * 60_000)); };
const FIRST = 'The rain fell on the roof all night.';
/** Two devices with the same text open, the first of which goes offline. */
const apart = async (...lines: string[]) => {
  ago(60);
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [here, there] = [await mine.open(), await other.open()];
  const id = here.sync.createPost({ title: 'One' });
  const doc = await here.text(id);
  for (const said of lines) write(doc, said);
  await settled(here);
  await until(() => there.sync.posts.length === 1);
  const far = await there.text(id);
  await until(() => words(far) === lines.join('|'));
  const said: string[] = [];
  for (const tab of [here, there]) tab.sync.onNews(({ what }) => { said.push(what); });
  mine.goOffline();
  await quiet();
  ago(0);
  return {
    at, mine, here, there, id, doc, far, said,
    /** Everyone reads the same afterwards. */
    back: async () => {
      await settled(there);
      mine.goOnline();
      await settled(here, there);
      await until(() => words(far) === words(doc), 'both tabs to hear the result');
      expect(words(doc)).toBe(at.text(id));
      expect(words(far)).toBe(at.text(id));
      return at.text(id);
    },
    /** Who wrote what waits in the margin, and what it would read there. */
    beside: () => at.store.list('remark').filter(({ edit, closed }: any) => edit && !closed).map(({ by, edit }: any) => [by, edit.content.map(reading).join('|')]),
    kept: () => at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state))),
  };
};
const reading = (node: any): string => node.text ?? (node.content ?? []).map(reading).join('');

for (const how of ['at once', 'delete first', 'write first', 'write and lose the line', 'keep writing']) test(`a change that gets there before the question about the text comes back, ${how}`, async () => {
  const more = how === 'keep writing';
  const { at, mine, doc, far, here, there, id, beside } = await apart(FIRST, ...(more ? ['A boat crossed the lake.'] : []));
  ago(10);
  if (more) swap('boat', 'steamer', 1)(doc);
  else swap('on the roof', 'over the harbour')(doc);
  ago(0);
  // The line is back. A change comes down it before the two sides can compare notes.
  const inside = here.sync as unknown as { ask(body: string, text: unknown): void };
  const { ask } = inside;
  let later: (() => void) | undefined;
  inside.ask = (body, text) => { later = () => ask.call(inside, body, text); };
  mine.goOnline();
  await until(() => later, 'the question');
  const again = how === 'write and lose the line';
  if (more) {
    swap('lake', 'river', 1)(far);
    there.sync.hurry();
    await settled(there);
    await until(() => words(doc).endsWith('river.'));
    ago(5);
    line(doc, 1).insert('A steamer crossed the river'.length, 'side');
    swap('on the roof', 'over the harbour')(doc);
    ago(0);
  }
  if (how === 'at once' || more) swap('on the roof', 'against the window')(far);
  else {
    const row = line(far, 0);
    const start = FIRST.indexOf('on the roof');
    const put = () => row.insert(start, 'against the window');
    const first = how === 'write first' || again;
    const cut = () => row.delete(start + (first ? 'against the window'.length : 0), 'on the roof'.length);
    if (first) put(); else cut();
    there.sync.hurry();
    await settled(there);
    if (again) {
      await until(() => words(doc).includes('against the window'));
      mine.goOffline();
      await until(() => here.sync.status === 'offline');
    }
    if (first) cut(); else put();
  }
  there.sync.hurry();
  await settled(there);
  inside.ask = ask;
  if (again) mine.goOnline(); else later!();
  await settled(here, there);
  await until(() => words(doc) === at.text(id) && words(far) === at.text(id));
  expect(at.text(id)).toBe('The rain fell against the window all night.' + (more ? '|A steamer crossed the riverside.' : ''));
  expect(beside()).toEqual([['owner', 'over the harbour']]);
});

test('a reopened tab hears the insertion before the answer carries the deletion', async () => {
  const { at, mine, doc, far, here, there, id, beside } = await apart(FIRST);
  ago(10);
  swap('on the roof', 'over the harbour')(doc);
  here.leave();
  ago(0);
  line(far, 0).delete(FIRST.indexOf('on the roof'), 'on the roof'.length);
  await settled(there);
  const next = await mine.open();
  const again = await next.text(id);
  expect(words(again)).toContain('harbour');
  const inside = next.sync as unknown as { ask(body: string, text: unknown): void };
  const { ask } = inside;
  let later: (() => void) | undefined;
  inside.ask = (body, text) => { later = () => ask.call(inside, body, text); };
  mine.goOnline();
  await until(() => later);
  line(far, 0).insert(FIRST.indexOf('on the roof'), 'against the window');
  await settled(there);
  await until(() => words(again).includes('window'));
  inside.ask = ask;
  later!();
  await settled(next, there);
  await until(() => words(again) === at.text(id) && words(far) === at.text(id));
  expect(at.text(id)).toBe('The rain fell against the window all night.');
  expect(beside()).toEqual([['owner', 'over the harbour']]);
});

test('the words written later stand, the others wait beside them', async () => {
  const { doc, far, back, beside, said } = await apart(FIRST);
  swap('on the roof', 'over the harbour')(far);
  await quiet();
  swap('on the roof', 'against the window')(doc);
  expect(await back()).toBe('The rain fell against the window all night.');
  expect(beside()).toEqual([['owner', 'over the harbour']]);
  expect(said).toEqual([]);
});

test('what was written offline earlier gives way to what was written since', async () => {
  const { doc, far, back, beside, said } = await apart(FIRST);
  ago(10);
  swap('on the roof', 'against the window')(doc);
  await quiet();
  ago(0);
  swap('on the roof', 'over the harbour')(far);
  expect(await back()).toBe('The rain fell over the harbour all night.');
  expect(beside()).toEqual([['owner', 'against the window']]);
  expect(said).toEqual([]);
});

for (const online of [true, false]) test(`two change the same words before either hears of the other, ${online ? 'both online' : 'as one comes back'}`, async () => {
  const { at, mine, id, doc, far, here, there, beside } = await apart(FIRST);
  if (online) { mine.goOnline(); await settled(here, there); }
  // The earlier wording is still being composed when the other reaches the server.
  const done = there.sync.compose(id);
  ago(10);
  swap('on the roof', 'over the harbour')(far);
  ago(0);
  swap('on the roof', 'against the window')(doc);
  if (!online) mine.goOnline();
  await settled(here);
  done();
  await settled(here, there);
  await until(() => words(doc) === at.text(id) && words(far) === at.text(id));
  expect(at.text(id)).toBe('The rain fell against the window all night.');
  expect(beside()).toEqual([['owner', 'over the harbour']]);
});

test('two change the same words, one after the server has answered the other', async () => {
  const { at, mine, id, doc, far, here, there, beside } = await apart(FIRST);
  ago(10);
  swap('on the roof', 'over the harbour')(doc);
  ago(0);
  const first = here.sync as unknown as { hearBody(frame: unknown): void };
  const { hearBody } = first;
  const frames: unknown[] = [];
  first.hearBody = (frame) => { frames.push(frame); };
  mine.goOnline();
  await until(() => frames.length, 'the answer');
  swap('on the roof', 'against the window')(far);
  await settled(there);
  first.hearBody = hearBody;
  for (const frame of frames) first.hearBody(frame);
  await settled(here, there);
  await until(() => words(doc) === at.text(id) && words(far) === at.text(id));
  expect(at.text(id)).toBe('The rain fell against the window all night.');
  expect(beside()).toEqual([['owner', 'over the harbour']]);
});

test('a person\'s words stand over those of an agent, however old', async () => {
  const { at, id, doc, back, beside } = await apart(FIRST);
  ago(10);
  swap('on the roof', 'against the window')(doc);
  await quiet();
  ago(0);
  const there = at.store.doc(id);
  const before = Y.encodeStateVector(there);
  swap('on the roof', 'over the harbour')(there);
  at.store.write(id, Y.encodeStateAsUpdate(there, before), 'Ada');
  expect(await back()).toBe('The rain fell against the window all night.');
  expect(beside()).toEqual([['Ada', 'over the harbour']]);
});

test('three that come back one after the other: the latest writing stands, not the latest to come', async () => {
  const { at, mine, id, doc, far, there, back, beside } = await apart(FIRST);
  const other = [...browsers][1]!;
  other.goOffline();
  const reader = browser(at);
  const third = await reader.open();
  const last = await third.text(id);
  await until(() => words(last) === FIRST);
  reader.lag = () => 60;
  ago(20);
  swap('on the roof', 'against the window')(doc);
  await quiet();
  ago(10);
  swap('on the roof', 'over the harbour')(far);
  await quiet();
  ago(0);
  // Written first, and the first to be back.
  mine.goOnline();
  await quiet();
  other.goOnline();
  await settled(there);
  expect(await back()).toBe('The rain fell over the harbour all night.');
  await until(() => words(last) === words(doc), 'the third tab to hear the result');
  expect(words(last)).toBe('The rain fell over the harbour all night.');
  expect(beside()).toEqual([['owner', 'against the window']]);
});

test('what one did elsewhere in the text, and to where it stands, goes with what the other wrote', async () => {
  const { doc, far, back, beside, said } = await apart('The rain fell on the roof. We stayed in.', 'Then it stopped.');
  all(swap('stayed in', 'stayed inside'), swap('Then', 'At noon', 1))(doc);
  all(part('We stayed'), turn('heading', 2))(far);
  expect(await back()).toBe('The rain fell on the roof. |We stayed inside.|At noon it stopped.');
  expect(beside()).toEqual([]);
  expect(said).toEqual([]);
});

test('a line that one took out and the other wrote in: both are kept, and that is said', async () => {
  const { doc, far, back, kept, said } = await apart('The rain fell on the roof.', 'Then it stopped.');
  add('stopped', ' for good', 1)(doc);
  drop(1)(far);
  await back();
  expect(kept().join('\n')).toContain('Then it stopped for good.');
  expect(said).toEqual(['both']);
});

test('two tabs of one browser bring it once', async () => {
  const { mine, id, doc, far, here, back, beside, said } = await apart(FIRST);
  const next = await mine.open();
  const beneath = await next.text(id);
  swap('on the roof', 'against the window')(doc);
  await until(() => words(beneath) === words(doc));
  swap('fell', 'drummed')(beneath);
  swap('on the roof', 'over the harbour')(far);
  await quiet();
  await back();
  await settled(here, next);
  expect(await back()).toBe('The rain drummed against the window all night.');
  expect(words(beneath)).toBe(words(doc));
  expect(beside()).toEqual([['owner', 'fell over the harbour']]);
  expect(said).toEqual([]);
});

test('a line that goes again before the server has said so, and more written until it is back', async () => {
  const { at, mine, id, doc, far, there, back, beside, said } = await apart(FIRST);
  swap('on the roof', 'over the harbour')(far);
  await settled(there);
  swap('on the roof', 'against the window')(doc);
  // The server never sees what comes, and the browser has what the server had.
  const real = at.store.write.bind(at.store);
  at.store.write = () => { mine.goOffline(); throw new Error('gone'); };
  mine.goOnline();
  await until(() => !mine.online);
  at.store.write = real;
  await until(() => words(doc).includes('harbour'));
  add('night.', ' We slept.')(doc);
  await quiet();
  expect(await back()).toBe('The rain fell against the window all night. We slept.');
  expect(beside()).toEqual([['owner', 'over the harbour']]);
  expect(said).toEqual([]);
  expect(words(at.store.doc(id))).toBe(words(doc));
});

test('and a tab that is closed right then leaves it to the next', async () => {
  const { at, mine, id, doc, far, here, there, beside } = await apart(FIRST);
  swap('on the roof', 'over the harbour')(far);
  await settled(there);
  swap('on the roof', 'against the window')(doc);
  const real = at.store.write.bind(at.store);
  at.store.write = () => { mine.goOffline(); throw new Error('gone'); };
  mine.goOnline();
  await until(() => !mine.online);
  at.store.write = real;
  await quiet();
  here.kill();
  mine.online = true;
  const next = await mine.open();
  await settled(next);
  await until(() => at.text(id) === 'The rain fell against the window all night.', at.text(id));
  expect(words(await next.text(id))).toBe(at.text(id));
  expect(beside()).toEqual([['owner', 'over the harbour']]);
});
