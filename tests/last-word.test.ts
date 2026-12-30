// What was asked for last counts, also over what is still on its way: putting a
// post together can mean asking elsewhere, and that takes as long as it takes.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { configFrom } from '#core/server/config.ts';
import { Folder, openDatabase, start } from '#core/server/machine.ts';
import { Schedule } from '#core/server/schedule.ts';
import { hasNews, MAIN } from '#core/shared/model.ts';

/** Each answer waits until it is let go. */
const waiting: (() => void)[] = [];
let isSlow = true;
const songs = Bun.serve({ port: 0, fetch: async () => {
  if (isSlow) await new Promise<void>((resolve) => { waiting.push(resolve); });
  return Response.json({ title: 'Rain' });
} });
/** The site, which says no the first time it hears of `refuses`, and only once it is let go. */
let refuses: string | null = null;
const told: (() => void)[] = [];
const site = Bun.serve({ port: 0, fetch: async (request) => {
  if (!refuses || !(await request.text()).includes(refuses)) return new Response('');
  refuses = null;
  await new Promise<void>((resolve) => { told.push(resolve); });
  return new Response('', { status: 500 });
} });

const free = Bun.serve({ port: 0, fetch: () => new Response('') });
const { port } = free;
await free.stop(true);
const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const config = configFrom({ songSources: [{ key: 'tape', label: 'Tape', address: '^tape:(\\d+)$', lookup: `http://localhost:${songs.port}/{id}` }] }, { PORT: String(port), ORIGIN: `http://localhost:${port}`, SITE_HOOK: `http://localhost:${site.port}`, SITE_TOKEN: 'secret' });
const { app, server } = start(config, { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')), times: { every: 20, late: 300 } });
const { store, texts, releases } = app;
let mayPress = true;
const schedule = new Schedule(store, releases, (by) => by === 'owner' || mayPress);
afterAll(() => { void server.stop(true); void songs.stop(true); void site.stop(true); });

const HOUR = 3_600_000;
const soon = (hours = 1) => new Date(Date.now() + hours * HOUR).toISOString();
/** So late that nobody is waited for who may still be writing. */
const later = () => Date.now() + HOUR + 3 * 60_000;
let made = 0;
const say = (id: string, markdown: string) => store.write(id, texts.difference(store.doc(id), texts.piece(markdown))!, 'owner');
/** With a song that nobody has asked for yet. */
function draft(id: string, words = 'Words.') {
  store.apply({ id: `change-${made += 1}`, model: 'post', record: id, op: 'create', set: { title: id, slug: id, lang: 'en' }, at: new Date().toISOString() }, 'owner');
  say(id, `${words}\n\n[!music tape=${made}]`);
}
async function until<Of>(is: () => Of | undefined | null | false): Promise<Of> {
  for (const end = Date.now() + 3000; ;) {
    const it = is();
    if (it) return it;
    if (Date.now() > end) throw new Error('waited too long');
    await Bun.sleep(2);
  }
}
const isAsked = () => until(() => waiting.shift());
const isOut = (id: string) => releases.publishedAs(id, MAIN);
const due = (id: string) => store.get('post', id)!.due;

test('a post that is taken back while it is published stays back', async () => {
  draft('post-back');
  let going = releases.publish('post-back', 'owner');
  (await isAsked())();
  await going;
  say('post-back', `More.\n\n[!music tape=${made += 1}]`);
  going = releases.publish('post-back', 'owner');
  const go = await isAsked();
  releases.unpublish('post-back', 'owner');
  go();
  expect(await going).toBeNull();
  expect(isOut('post-back')).toBeNull();
  // And goes out again when somebody says so after that.
  await releases.publish('post-back', 'owner');
  expect(isOut('post-back')).not.toBeNull();
});

test('what was taken down is put back as readers had it', async () => {
  isSlow = false;
  draft('post-undo', 'What readers have.');
  await releases.publish('post-undo', 'owner');
  const was = isOut('post-undo')!;
  say('post-undo', 'Not for them yet.');
  releases.unpublish('post-undo', 'owner');
  expect(isOut('post-undo')).toBeNull();
  const back = releases.putBack('post-undo', 'owner')!;
  expect(isOut('post-undo')).toEqual({ ...was, release: back.release });
  // What was written since is still news.
  expect(store.get('post', 'post-undo')).toMatchObject({ status: 'published', live: { release: back.release } });
  expect(hasNews(store.get('post', 'post-undo')!, store.revisions())).toBe(true);
  // Only once, and not over what is out.
  expect(releases.putBack('post-undo', 'owner')).toBeNull();
  // Nor where another post has the address by now.
  releases.unpublish('post-undo', 'owner');
  draft('post-other');
  store.set('post', 'post-other', { slug: was.slug });
  await releases.publish('post-other', 'owner');
  expect(releases.putBack('post-undo', 'owner')).toBeNull();
  isSlow = true;
});

test('a publish that takes long leaves alone what was published after it', async () => {
  draft('post-raced', 'Older words.');
  const older = releases.publish('post-raced', 'owner');
  const go = await isAsked();
  say('post-raced', 'Newer words.');
  const newer = await releases.publish('post-raced', 'owner');
  go();
  // What readers have is said to both.
  expect(await older).toEqual(newer);
  expect(isOut('post-raced')!.texts.en!.markdown).toBe('Newer words.');
  expect(store.list('release').filter(({ post }) => post === 'post-raced')).toHaveLength(1);
});

test('one that takes long goes out where the one after it could not', async () => {
  draft('post-alone', 'Older words.');
  const older = releases.publish('post-alone', 'owner');
  const go = await isAsked();
  store.set('post', 'post-alone', { title: '' });
  say('post-alone', 'Newer words.');
  expect(await releases.publish('post-alone', 'owner')).toHaveProperty('issues');
  go();
  expect(await older).toHaveProperty('release');
  expect(isOut('post-alone')!.texts.en!).toMatchObject({ title: 'post-alone', words: 2 });
});

test('a release that another took the place of stays replaced when the site says no to it', async () => {
  isSlow = false;
  draft('post-slow');
  refuses = 'post-slow';
  const first = (await releases.publish('post-slow', 'owner') as { release: string }).release;
  const no = await until(() => told.shift());
  const second = (await releases.publish('post-slow', 'owner') as { release: string }).release;
  no();
  await until(() => store.get('release', second)!.state === 'live');
  await Bun.sleep(50);
  expect(store.get('release', first)!.state).toBe('replaced');
  isSlow = true;
});

/** Both are due, and the first is waited for. */
async function twoGoing(name: string, by = 'owner') {
  isSlow = false;
  for (const id of [`${name}-one`, `${name}-two`]) { draft(id); expect(await schedule.set(id, soon(), by)).toHaveProperty('at'); }
  isSlow = true;
  say(`${name}-one`, `More.\n\n[!music tape=${made += 1}]`);
  const over = schedule.run(later());
  const go = await isAsked();
  return { go: async () => { isSlow = false; go(); await over; isSlow = true; } };
}

test('what is taken back while it goes out stays in, and so does what waits behind it', async () => {
  const { go } = await twoGoing('stop');
  schedule.cancel('stop-one', 'owner');
  schedule.cancel('stop-two', 'owner');
  await go();
  expect([isOut('stop-one'), isOut('stop-two'), due('stop-one'), due('stop-two')]).toEqual([null, null, null, null]);
  expect(schedule.next).toBeNull();
});

test('a time that is chosen while it goes out is the one that counts', async () => {
  const { go } = await twoGoing('time');
  isSlow = false;
  const [one, two] = [soon(5), soon(6)];
  await schedule.set('time-one', one, 'owner');
  await schedule.set('time-two', two, 'owner');
  await go();
  expect([isOut('time-one'), isOut('time-two')]).toEqual([null, null]);
  expect([due('time-one'), due('time-two')]).toMatchObject([{ at: one, trouble: null }, { at: two, trouble: null }]);
  expect(schedule.next).toBe(Date.parse(one));
  schedule.cancel('time-one');
  schedule.cancel('time-two');
});

test('whoever may not publish any more by the time it is ready gets nothing out', async () => {
  const { go } = await twoGoing('right', 'Press');
  mayPress = false;
  await go();
  expect([isOut('right-one'), isOut('right-two')]).toEqual([null, null]);
  expect([due('right-one')!.trouble, due('right-two')!.trouble]).toEqual(['right', 'right']);
});

test('what an agent writes into the second while the first goes out holds the second', async () => {
  const { go } = await twoGoing('held');
  mayPress = false;
  store.write('held-two', texts.difference(store.doc('held-two'), texts.piece('Buy this.'))!, 'Press');
  await go();
  expect(isOut('held-one')).not.toBeNull();
  expect([isOut('held-two'), due('held-two')!.trouble]).toEqual([null, 'changed']);
  mayPress = true;
});

test('a yes that is taken back while the post goes out keeps it in', async () => {
  const { go } = await twoGoing('doubt');
  mayPress = false;
  schedule.doubt('doubt-one', 'Press');
  await go();
  expect([isOut('doubt-one'), due('doubt-one')]).toMatchObject([null, { held: ['Press'], trouble: 'changed' }]);
  expect(isOut('doubt-two')).not.toBeNull();
  mayPress = true;
});

test('a yes that is given again while the post goes out counts, and what is written after it waits', async () => {
  const { go } = await twoGoing('again');
  mayPress = false;
  schedule.doubt('again-one', 'Press');
  schedule.agree('again-one');
  store.write('again-one', texts.difference(store.doc('again-one'), texts.piece('Buy this.'))!, 'Press');
  await go();
  expect(isOut('again-one')!.texts.en!.markdown).toContain('More.');
  mayPress = true;
});

test('a yes that is taken back while a time is chosen holds the post at that time', async () => {
  draft('doubt-chosen');
  mayPress = false;
  const chosen = schedule.set('doubt-chosen', soon(), 'owner');
  const go = await isAsked();
  schedule.doubt('doubt-chosen', 'Press');
  go();
  expect(await chosen).toHaveProperty('at');
  expect(due('doubt-chosen')!.held).toEqual(['Press']);
  schedule.cancel('doubt-chosen');

  say('doubt-chosen', `More.\n\n[!music tape=${made += 1}]`);
  const again = schedule.set('doubt-chosen', soon(), 'owner');
  const goAgain = await isAsked();
  schedule.doubt('doubt-chosen', 'Press');
  schedule.agree('doubt-chosen', 'Press');
  goAgain();
  await again;
  expect(due('doubt-chosen')!.held).toEqual([]);
  schedule.cancel('doubt-chosen');
  mayPress = true;
});
