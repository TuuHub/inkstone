// A post goes out when it was meant to, and only as somebody who may publish has seen it.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Due } from '#core/shared/model.ts';
import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { MAIN } from '#core/shared/model.ts';
import { may } from '#core/shared/may.ts';
import { Schedule } from '#core/server/schedule.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const db = openDatabase(':memory:');
const { app, server } = start(readConfig({ PORT: '4788', ORIGIN: 'http://localhost:4788', SITE_TOKEN: 'secret' }, folder), { db, dist: folder, ground: new Folder(join(folder, 'media')) });
// Time is told by hand here: everything goes through a schedule whose clock nobody winds.
const { store, texts, releases } = app;
app.auth.addAgent('Quill', 'write');
const press = app.auth.addAgent('Press', 'publish')!;
const schedule = new Schedule(store, releases, (by) => by === 'owner' || app.auth.agents().some((agent) => agent.name === by && may(agent, 'publish')));
afterAll(() => void server.stop(true));

const HOUR = 3_600_000;
const soon = () => new Date(Date.now() + HOUR).toISOString();
const later = () => Date.now() + HOUR + 1000;
let made = 0;
const apply = (id: string, set: Record<string, unknown>, by = 'owner', op: 'create' | 'update' = 'update') => store.apply({ id: `change-${made += 1}`, model: 'post', record: id, op, set, at: new Date().toISOString() }, by);
const say = (id: string, markdown: string, by = 'owner') => store.write(id, texts.difference(store.doc(id), texts.piece(markdown))!, by);
const post = (id: string) => store.get('post', id)!;
const due = (id: string) => post(id).due as Due | null;
function draft(id: string) {
  apply(id, { title: id, slug: id, lang: 'en' }, 'owner', 'create');
  say(id, 'Words.');
}
const isOut = (id: string) => releases.publishedAs(id, MAIN);

test('it goes out at its time, as it stands by then', async () => {
  draft('post-early');
  expect(await schedule.set('post-early', soon(), 'owner')).toHaveProperty('at');
  expect(schedule.next).toBe(Date.parse(due('post-early')!.at));
  say('post-early', 'Better words.');
  await schedule.run(Date.now() + HOUR - 60_000);
  expect(isOut('post-early')).toBeNull();
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('post-early')!.texts.en!.markdown).toBe('Better words.');
  expect(due('post-early')).toBeNull();
  expect(schedule.next).toBeNull();
  // Changes can have their time too.
  say('post-early', 'Newer words.');
  await schedule.set('post-early', soon(), 'owner');
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('post-early')!.texts.en!.markdown).toBe('Newer words.');
});

test('half a sentence is waited for, but not for ever', async () => {
  draft('post-typed');
  await schedule.set('post-typed', soon(), 'owner');
  await schedule.run(later());
  expect(isOut('post-typed')).toBeNull();
  expect(schedule.next).toBeLessThanOrEqual(later() + 5_000);
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('post-typed')).not.toBeNull();
});

test('who may not publish gets nothing out by changing what waits', async () => {
  draft('post-held');
  await schedule.set('post-held', soon(), 'owner');
  apply('post-held', { stage: 'ready' }, 'Quill');
  expect(due('post-held')!.held).toEqual([]);
  apply('post-held', { title: 'Buy this' }, 'Quill');
  say('post-held', 'Buy this now.', 'Quill');
  expect(due('post-held')!.held).toEqual(['Quill']);
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('post-held')).toBeNull();
  expect(due('post-held')!.trouble).toBe('changed');
  expect(schedule.next).toBeNull();
  // Choosing the time again is agreeing.
  await schedule.set('post-held', soon(), 'owner');
  apply('post-held', { title: 'Mine again' }, 'Press');
  expect(due('post-held')).toMatchObject({ held: [], trouble: null });
  apply('post-held', { title: 'Buy this' }, 'Quill');
  schedule.agree('post-held');
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('post-held')).not.toBeNull();
});

test('restated text from a writer also waits for review', async () => {
  const id = 'post-restated';
  draft(id);
  await schedule.set(id, soon(), 'owner');
  const change = texts.difference(store.doc(id), texts.piece('Revised words.'))!;
  expect(store.restate(id, change, store.revOf(id), 'Quill')).toBe(true);
  expect(due(id)!.held).toEqual(['Quill']);
  await schedule.run(later() + 3 * 60_000);
  expect(isOut(id)).toBeNull();
  expect(due(id)!.trouble).toBe('changed');
});

test('it stays in when something is in the way, and when whoever chose the time may not any more', async () => {
  draft('post-empty');
  await schedule.set('post-empty', soon(), 'owner');
  apply('post-empty', { title: '' });
  await schedule.run(later() + 3 * 60_000);
  expect(due('post-empty')!.trouble).toBe('issues');
  expect(await schedule.set('post-empty', soon(), 'owner')).toHaveProperty('issues');
  draft('post-gone');
  await schedule.set('post-gone', soon(), 'Press');
  app.auth.allowAgent(press.agent.id, { may: 'write' });
  await schedule.run(later() + 3 * 60_000);
  app.auth.allowAgent(press.agent.id, { may: 'publish' });
  expect(due('post-gone')!.trouble).toBe('right');
  expect(isOut('post-gone')).toBeNull();
});

test('putting it away takes the time back, and a time that is over is none', async () => {
  draft('post-away');
  await schedule.set('post-away', soon(), 'owner');
  apply('post-away', { archivedAt: new Date().toISOString() });
  expect(due('post-away')).toBeNull();
  apply('post-away', { archivedAt: null });
  expect(await schedule.set('post-away', '2020-01-01T00:00:00Z', 'owner')).toEqual({ past: true });
  expect(await schedule.set('post-away', 'tomorrow', 'owner')).toEqual({ past: true });
  // Nobody sets it as if it were a field.
  apply('post-away', { due: { at: soon(), by: 'owner', held: [], trouble: null } });
  expect(due('post-away')).toBeNull();
});

test('over the real clock, through the door', async () => {
  draft('post-real');
  const code = app.auth.makeLink().split('#')[1]!;
  const origin = 'http://localhost:4788';
  const signed = await fetch(`${origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code }), headers: { origin } });
  const headers = { origin, cookie: signed.headers.get('set-cookie')!.split(';')[0]! };
  const ask = (what: string, body: object = {}) => fetch(`${origin}/api/posts/post-real/${what}`, { method: 'POST', body: JSON.stringify(body), headers });
  expect((await fetch(`${origin}/api/posts/post-real/schedule`, { method: 'POST', body: '{}', headers: { origin } })).status).toBe(401);
  expect((await ask('schedule', { at: 'x' })).status).toBe(400);
  expect((await ask('schedule', { at: soon() })).status).toBe(200);
  expect((await ask('unschedule')).status).toBe(200);
  expect(due('post-real')).toBeNull();
  store.busy = () => false;
  expect((await ask('schedule', { at: new Date(Date.now() + 700).toISOString() })).status).toBe(200);
  for (let n = 0; n < 60 && !isOut('post-real'); n += 1) await Bun.sleep(50);
  expect(isOut('post-real')).not.toBeNull();
});

test('an agent sets a time as far as it may publish', async () => {
  draft('post-agent');
  const use = async (key: string, args: object) => {
    const answer = await fetch('http://localhost:4788/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'publish_post', arguments: { post: 'post-agent', ...args } } }) });
    return (await answer.json() as { result: { content: { text: string }[]; isError?: boolean } }).result;
  };
  expect(await use(press.key, { at: '2030-05-01T09:00' })).toHaveProperty('isError', true);
  await use(press.key, { at: '2030-05-01T09:00:00+08:00' });
  expect(due('post-agent')).toMatchObject({ at: '2030-05-01T01:00:00.000Z', by: 'Press' });
  await use(press.key, { at: '' });
  expect(due('post-agent')).toBeNull();
  const other = app.auth.addAgent('Reed', 'write')!;
  expect(JSON.parse((await use(other.key, { at: '2030-05-01T09:00:00+08:00' })).content[0]!.text)).toMatchObject({ published: false, asked: true });
  expect(due('post-agent')).toBeNull();
});

test('agreeing to what one agent did leaves what another did waiting', async () => {
  draft('post-two-hands');
  await schedule.set('post-two-hands', soon(), 'owner');
  app.auth.addAgent('Sedge', 'write');
  apply('post-two-hands', { title: 'One' }, 'Quill');
  apply('post-two-hands', { title: 'Two' }, 'Sedge');
  expect(due('post-two-hands')!.held).toEqual(['Quill', 'Sedge']);
  // What a person did is not agreed to by saying whose was meant.
  schedule.agree('post-two-hands', 'Quill');
  expect(due('post-two-hands')!.held).toEqual(['Sedge']);
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('post-two-hands')).toBeNull();
  expect(due('post-two-hands')!.trouble).toBe('changed');
});

test('what fails elsewhere is tried again a minute later', async () => {
  draft('post-again');
  await schedule.set('post-again', soon(), 'owner');
  const publish = releases.publish.bind(releases);
  const said = console.error;
  releases.publish = () => Promise.reject(new Error('the disk is full'));
  console.error = () => undefined;
  const now = later() + 3 * 60_000;
  try {
    await schedule.run(now);
  } finally {
    releases.publish = publish;
    console.error = said;
  }
  expect(due('post-again')).toMatchObject({ trouble: null });
  expect(schedule.next).toBe(now + 60_000);
  await schedule.run(now + 60_000);
  expect(isOut('post-again')).not.toBeNull();
});

// What follows went wrong once.

/**
 * Both are due. By the time this returns the first is on its way and the second has yet to be looked at.
 * Nothing is asked elsewhere here, so what follows gets in between two steps of the server itself. In use
 * it takes a post that has something to ask for, such as a song card or a reading, for anybody to get there.
 */
async function bothGoing(first: string, second: string): Promise<{ over: Promise<void> }> {
  const at = soon();
  for (const id of [first, second]) {
    draft(id);
    await schedule.set(id, at, 'owner');
  }
  return { over: schedule.run(later() + 3 * 60_000) };
}

// The second is looked at when it is its turn, and stays in as `changed`.
test('what is written in a later post while an earlier one goes out does not go out unseen', async () => {
  const { over } = await bothGoing('queue-one', 'queue-two');
  say('queue-two', 'Buy this now.', 'Quill');
  await over;
  expect(isOut('queue-two')).toBeNull();
});

// Neither goes out, the one that is on its way no more than the one behind it.
test('what is taken back while it goes out stays in', async () => {
  const { over } = await bothGoing('back-one', 'back-two');
  schedule.cancel('back-one', 'owner');
  schedule.cancel('back-two', 'owner');
  await over;
  expect([isOut('back-one'), isOut('back-two')]).toEqual([null, null]);
});

// The time chosen last counts.
test('another time chosen while it goes out is the one that counts', async () => {
  const { over } = await bothGoing('time-one', 'time-two');
  const at = new Date(Date.now() + 5 * HOUR).toISOString();
  await schedule.set('time-one', at, 'owner');
  await over;
  try {
    expect(isOut('time-one')).toBeNull();
    expect(due('time-one')).toMatchObject({ at });
  } finally {
    schedule.cancel('time-one');
  }
});

// Whether they may is asked again right before it goes out, and it stays in as `right`.
test('a right that is lost while it goes out keeps it in', async () => {
  draft('right-one');
  await schedule.set('right-one', soon(), 'Press');
  const over = schedule.run(later() + 3 * 60_000);
  app.auth.allowAgent(press.agent.id, { may: 'write' });
  try {
    await over;
    expect(isOut('right-one')).toBeNull();
  } finally {
    app.auth.allowAgent(press.agent.id, { may: 'publish' });
  }
});

// Its tags go out with a post, by the names they have then, so a new name holds it.
test('a tag that an agent renames holds what it is on', async () => {
  const tag = (op: 'create' | 'update', set: Record<string, unknown>, by: string) => store.apply({ id: `change-${made += 1}`, model: 'tag', record: 'tag-worn', op, set, at: new Date().toISOString() }, by);
  tag('create', { name: 'Weather', slug: 'weather' }, 'owner');
  draft('post-tagged');
  apply('post-tagged', { tags: ['tag-worn'] });
  await schedule.set('post-tagged', soon(), 'owner');
  tag('update', { name: 'Buy this' }, 'Quill');
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('post-tagged')).toBeNull();
});

// What was taken back stays taken back, also when something was in its way.
test('trouble with one that was taken back brings its time back to nothing', async () => {
  draft('stuck-one');
  await schedule.set('stuck-one', soon(), 'owner');
  apply('stuck-one', { title: '' });
  const over = schedule.run(later() + 3 * 60_000);
  schedule.cancel('stuck-one', 'owner');
  await over;
  expect(due('stuck-one')).toBeNull();
});

// Whoever chose the time had not seen what was written after they asked, so it holds.
test('what an agent writes while the time is being chosen is not agreed with', async () => {
  draft('pick-one');
  const chosen = schedule.set('pick-one', soon(), 'owner');
  say('pick-one', 'Buy this now.', 'Quill');
  await chosen;
  await schedule.run(later() + 3 * 60_000);
  expect(isOut('pick-one')).toBeNull();
});

test('taking back a time while another is being chosen leaves none', async () => {
  const id = 'time-back';
  draft(id);
  await schedule.set(id, new Date(Date.now() + 5 * HOUR).toISOString(), 'owner');
  const choosing = schedule.set(id, soon(), 'owner');
  schedule.cancel(id, 'owner');
  await choosing;
  expect(due(id)).toBeNull();
  await schedule.run(later() + 3 * 60_000);
  expect(isOut(id)).toBeNull();
});

test('the last time chosen stands when the earlier choice takes longer', async () => {
  const id = 'time-again';
  draft(id);
  const ready = releases.ready;
  const wait = Promise.withResolvers<void>();
  const at = new Date(Date.now() + 5 * HOUR).toISOString();
  try {
    releases.ready = () => wait.promise;
    const early = schedule.set(id, soon(), 'owner');
    releases.ready = ready;
    await schedule.set(id, at, 'owner');
    wait.resolve();
    await early;
    expect(due(id)?.at).toBe(at);
    await schedule.run(later() + 3 * 60_000);
    expect(isOut(id)).toBeNull();
  } finally { releases.ready = ready; wait.resolve(); schedule.cancel(id); }
});

test('taking a post down while a time is being chosen keeps it down', async () => {
  const id = 'time-down';
  draft(id);
  await releases.publish(id, 'owner');
  await schedule.set(id, soon(), 'owner');
  const choosing = schedule.set(id, soon(), 'owner');
  releases.unpublish(id, 'owner');
  await choosing;
  expect(due(id)).toBeNull();
  expect(isOut(id)).toBeNull();
});
