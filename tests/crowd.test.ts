// Many who write and more who watch: each is told as little as will do, and
// nobody lacks anything in the end.

import { afterEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

import { inFewer, Letters, Lines, type Line } from '#core/server/lines.ts';
import { BLOCKS, BODY, readBody } from '#core/shared/protocol.ts';
import { Browser, line, Place, settled, until, words, write } from './fakes.ts';

const stops: (() => void)[] = [];
afterEach(() => { for (const stop of stops.splice(0)) stop(); });

test('changes that follow one another are said in one breath, and nothing passes anything else', () => {
  const sync = (...actions: number[]) => JSON.stringify({ type: 'sync', actions });
  const letter = new Uint8Array([1]);
  expect(inFewer([sync(1), sync(2, 3), letter, sync(4), '{"type":"pong"}', sync(5), sync(6)])).toEqual([sync(1, 2, 3), letter, sync(4), '{"type":"pong"}', sync(5, 6)]);
  expect(inFewer([])).toEqual([]);
});

/** Lines that keep what they are told, and a text that somebody writes in. */
function crowd() {
  const lines = new Lines();
  const letters = new Letters(lines, (_, frame, but, to = lines) => { for (const one of to) if (!but(one)) one.send(frame); });
  stops.push(() => letters.stop());
  const text = new Y.Doc();
  let rev = 0;
  const join = () => {
    const [copy, revs] = [new Y.Doc(), [] as number[]];
    const made: Line = {
      id: crypto.randomUUID(), session: '', ready: true, here: null, close: () => undefined,
      send: (frame) => { const { kind, rev, data } = readBody(frame as Uint8Array); expect(kind).toBe(BODY.update); revs.push(rev); Y.applyUpdate(copy, data); },
    };
    lines.add(made);
    return { line: made, revs, copy, said: () => copy.getText().toString(), look: () => { letters.open(made, 'post-a'); lines.move(made, { body: 'post-a' }); } };
  };
  const say = (words: string, from: { line: Line; copy: Y.Doc } | null = null, now = false) => {
    const before = Y.encodeStateVector(text);
    text.getText().insert(text.getText().length, words);
    const data = Y.encodeStateAsUpdate(text, before);
    if (from) Y.applyUpdate(from.copy, data);
    letters.add({ body: 'post-a', rev: rev += 1, by: 'owner', data, from: from?.line }, now);
  };
  return { letters, join, say };
}

test('whoever looks hears every letter, the others the first at once and the rest in one', async () => {
  const { join, say } = crowd();
  const [writer, near, far] = [join(), join(), join()];
  writer.look();
  near.look();
  for (const word of ['a', 'b', 'c', 'd']) say(word, writer);
  expect([writer.revs, near.revs, far.revs]).toEqual([[], [1, 2, 3, 4], [1]]);
  await until(() => far.revs.length > 1);
  expect(far.revs).toEqual([1, 4]);
  expect([near.said(), far.said(), writer.said()]).toEqual(['abcd', 'abcd', 'abcd']);
  // Nobody waits for what an agent did, nor for what came before it.
  say('e', writer);
  say('f', null, true);
  expect(far.revs).toEqual([1, 4, 5, 6]);
  expect(far.said()).toBe('abcdef');
});

test('whoever opens a post has all of it before the next letter', () => {
  const { join, say } = crowd();
  const far = join();
  for (const word of ['a', 'b', 'c']) say(word);
  expect(far.said()).toBe('a');
  far.look();
  expect(far.said()).toBe('abc');
  say('d');
  expect(far.revs).toEqual([1, 3, 4]);
});

test('a line that joins later is not given what it was told that it lacks', async () => {
  const { letters, join, say } = crowd();
  for (const word of ['a', 'b']) say(word);
  const late = join();
  letters.join(late.line);
  say('c');
  await until(() => late.revs.length > 0);
  // Only what came since. The rest it asks for, or brings together with its own.
  expect(late.revs).toEqual([3]);
  expect(late.said()).toBe('');
});

test('what was undone is not told', async () => {
  const { letters, join, say } = crowd();
  const far = join();
  for (const word of ['a', 'b', 'c']) say(word);
  letters.undo(() => 2);
  await until(() => far.revs.length > 1);
  expect(far.revs).toEqual([1, 2]);
  expect(far.said()).toBe('ab');
});

/** Two devices with one post, and the server they are on. */
async function two() {
  const at = await new Place().start();
  const browsers = [new Browser(at), new Browser(at)] as const;
  stops.push(() => { for (const { tabs } of browsers) for (const tab of [...tabs]) tab.kill(); at.stop(); });
  const [here, there] = [await browsers[0].open(), await browsers[1].open()];
  return { at, here, there };
}

test('a post that is opened before the server knows of it is looked at all the same', async () => {
  const { at, here, there } = await two();
  const id = here.sync.createPost({ title: 'One' });
  const mine = await here.text(id);
  write(mine, 'first');
  await settled(here);
  await until(() => at.up!.app.lines.at(id).size === 1, 'the server to know who looks');
  await until(() => there.sync.posts.length === 1);
  const theirs = await there.text(id);
  await until(() => words(theirs) === 'first');
  for (const letter of 'abc') line(theirs, 0).insert(0, letter);
  await until(() => words(mine) === 'cbafirst', 'the letters', 500);
});

test('when a step cannot be put by, all that it was made of is done again, one at a time', async () => {
  const { at, here, there } = await two();
  const id = here.sync.createPost({ title: 'One' });
  const [mine, theirs] = [await here.text(id), await there.text(id)];
  write(mine, 'first');
  await settled(here, there);
  await until(() => words(theirs) === 'first');

  const { db } = at.store;
  const real = db.transaction;
  const isStep = (work: () => unknown) => String(work).includes('done < all.length');
  let fails = 0;
  // All goes well until the end of a step, where the disk is full.
  db.transaction = (work: () => unknown) => real(!isStep(work) || fails++ > 2 ? work : () => { work(); throw new Error('disk full'); });
  for (const letter of 'abc') line(mine, 0).insert(0, letter);
  here.sync.update('post', id, { title: 'Two' });
  await settled(here);
  expect(fails).toBeGreaterThan(0);
  db.transaction = real;
  expect(at.text(id)).toBe('cbafirst');
  expect(at.store.get('post', id).title).toBe('Two');
  await until(() => words(theirs) === 'cbafirst' && there.sync.posts[0]!.title === 'Two', 'the other to hear of it');
});

/** A line of its own, which says what it was told, a list for each message. */
async function listen(at: Place) {
  const socket = new WebSocket(`${at.origin.replace('http', 'ws')}/sync`, { headers: { cookie: at.cookie, origin: at.origin } } as never);
  const heard: string[][] = [];
  socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
    if (typeof data !== 'string') return;
    const { type, actions = [] } = JSON.parse(data) as { type: string; actions?: { set: { title?: string } }[] };
    if (type === 'sync') heard.push(actions.map(({ set }) => set.title!)); else if (type === 'pong' || type === 'trash') heard.push([type]);
  };
  await new Promise((resolve) => { socket.onopen = resolve; });
  stops.push(() => socket.close());
  const say = (message: object) => socket.send(JSON.stringify(message));
  say({ type: 'hello', sync: 0, db: '', blocks: BLOCKS });
  // The last of what is said at the start.
  await until(() => heard.length > 0);
  heard.length = 0;
  return { heard, say, all: () => heard.flat() };
}

test('whoever has a post open hears at once what changes about it, the others a moment later and in one', async () => {
  const at = await new Place().start();
  stops.push(() => at.stop());
  const title = (words: string) => at.store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-a', op: at.store.has('post', 'post-a') ? 'update' : 'create', set: { title: words }, at: new Date().toISOString() }, 'owner');
  title('0');
  const [near, far] = [await listen(at), await listen(at)];
  near.say({ type: 'here', body: 'post-a' });
  await until(() => at.up!.app.lines.at('post-a').size === 1);
  // After a pause nobody waits.
  title('1');
  await until(() => near.all().includes('1') && far.all().includes('1'));
  for (const words of ['2', '3', '4']) { title(words); await until(() => near.all().includes(words)); }
  expect(far.heard).toEqual([['1']]);
  await until(() => far.all().includes('4'));
  expect(far.heard).toEqual([['1'], ['2', '3', '4']]);
  expect(near.heard).toEqual([['1'], ['2'], ['3'], ['4']]);

  // What it asked for does not wait, and does not go past what does.
  title('5');
  await Bun.sleep(20);
  expect(far.all()).not.toContain('5');
  far.say({ type: 'ping' });
  await until(() => far.all().includes('pong'));
  expect(far.heard.slice(2)).toEqual([['5'], ['pong']]);

  // It is still told when something after it could not be put by.
  await Bun.sleep(250);
  title('6');
  await until(() => far.all().includes('6'));
  title('7');
  await Bun.sleep(20);
  const { db } = at.store;
  const real = db.transaction;
  let fails = 0;
  db.transaction = (work: () => unknown) => real(!String(work).includes('done < all.length') || fails++ ? work : () => { work(); throw new Error('disk full'); });
  far.say({ type: 'ping' });
  await until(() => far.all().filter((word) => word === 'pong').length === 2);
  db.transaction = real;
  expect(fails).toBeGreaterThan(0);
  expect(far.heard.slice(4)).toEqual([['6'], ['7'], ['pong']]);
});
