// Many who write and more who watch: each is told as little as will do, and
// nobody lacks anything in the end.

import { afterEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

import { inFewer, Letters, Lines, type Line } from '#core/server/lines.ts';
import { BLOCKS, BODY, inPieces, partOfMany, readBodies, readBody, writeBody, writeMany } from '#core/shared/protocol.ts';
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
  const letters = new Letters(lines, (all, to = lines) => { for (const one of to) for (const { frame, but } of all) if (![...but].includes(one)) one.send(frame); });
  stops.push(() => letters.stop());
  const text = new Y.Doc();
  let rev = 0;
  const join = () => {
    const [copy, revs] = [new Y.Doc(), [] as number[]];
    const made: Line = {
      id: crypto.randomUUID(), session: '', ready: true, many: false, here: null, awake: 0, close: () => undefined,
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
    letters.add({ body: 'post-a', rev: rev += 1, by: 'owner', data, all: rev === 1, from: from?.line }, now);
  };
  return { letters, join, say };
}

test('whoever looks hears every letter, the others what came in a moment and then what came in a second', async () => {
  const { join, say } = crowd();
  const [writer, near, far] = [join(), join(), join()];
  writer.look();
  near.look();
  for (const word of ['a', 'b', 'c', 'd']) say(word, writer);
  expect([writer.revs, near.revs, far.revs]).toEqual([[], [1, 2, 3, 4], []]);
  await until(() => far.revs.length > 0, 'the first', 300);
  expect(far.revs).toEqual([4]);
  expect([near.said(), far.said(), writer.said()]).toEqual(['abcd', 'abcd', 'abcd']);
  for (const word of ['e', 'f']) say(word, writer);
  await Bun.sleep(300);
  expect(far.revs).toEqual([4]);
  // Nobody waits for what an agent did, nor for what came before it.
  say('g', null, true);
  await until(() => far.revs.length > 1, 'the agent', 300);
  expect(far.revs).toEqual([4, 7]);
  say('h', writer);
  await until(() => far.revs.length > 2);
  expect(far.revs).toEqual([4, 7, 8]);
  expect([near.said(), far.said(), writer.said()]).toEqual(['abcdefgh', 'abcdefgh', 'abcdefgh']);
});

test('whoever opens a post has all of it before the next letter', () => {
  const { join, say } = crowd();
  const far = join();
  for (const word of ['a', 'b', 'c']) say(word);
  expect(far.said()).toBe('');
  far.look();
  expect(far.said()).toBe('abc');
  say('d');
  expect(far.revs).toEqual([3, 4]);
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
  await until(() => far.revs.length > 0);
  expect(far.revs).toEqual([2]);
  expect(far.said()).toBe('ab');
});

test('what all who are there have already is not put together for nobody', async () => {
  const lines = new Lines();
  let turns = 0;
  const letters = new Letters(lines, (all, to = lines) => { for (const one of to) for (const letter of all) if (![...letter.but].includes(one)) one.send(letter.frame); turns += 1; });
  stops.push(() => letters.stop());
  let heard = 0;
  const near: Line = { id: 'near', session: '', ready: true, many: true, here: null, awake: 0, send: () => { heard += 1; }, close: () => undefined };
  lines.add(near);
  lines.move(near, { body: 'post-a' });
  // No updates at all, so that whoever tries to make one of the two of them is told so.
  const data = new Uint8Array([255, 255, 255]);
  for (let rev = 1; rev <= 2; rev += 1) letters.add({ body: 'post-a', rev, by: 'owner', data, all: false, from: null }, false);
  await until(() => turns > 2, 'its turn');
  expect(heard).toBe(2);
});

test('of very many texts not all is told at once, but all of it is told', async () => {
  const lines = new Lines();
  const told: number[] = [];
  const letters = new Letters(lines, (all) => { if (all.length) told.push(all.length); });
  stops.push(() => letters.stop());
  const data = Y.encodeStateAsUpdate(new Y.Doc());
  for (let n = 0; n < 250; n += 1) letters.add({ body: `post-${n}`, rev: n, by: 'owner', data, all: true, from: null }, false);
  const of = () => told.slice(250);
  await until(() => of().reduce((sum, some) => sum + some, 0) === 250, 'all of them', 1500);
  expect(of()).toEqual([100, 100, 50]);
});

test('frames go in few pieces and come out as they went in', () => {
  const frame = (n: number, size = 10) => writeBody({ kind: BODY.update, body: `post-${n}`, rev: n, by: 'owner', data: new Uint8Array(size).fill(n) });
  const some = Array.from({ length: 300 }, (_, n) => frame(n));
  const many = (frames: Uint8Array[]) => inPieces(frames, partOfMany).map((piece) => writeMany(piece.map(partOfMany)));
  expect(many(some)).toHaveLength(1);
  expect(many(some).flatMap(readBodies)).toEqual(some.map(readBody));
  // A long one goes by itself.
  const long = [frame(1), frame(2, 100_000), frame(3), frame(4)];
  expect(many(long).map((piece) => readBodies(piece).map(({ rev }) => rev))).toEqual([[1], [2], [3, 4]]);
  expect(many([])).toEqual([]);
});

test('what came into many texts is told in one piece, but for who wrote it, and for a page that does not know how', async () => {
  const at = await new Place().start();
  stops.push(() => at.stop());
  const make = (model: string, record: string, set: object) => at.store.apply({ id: crypto.randomUUID(), model, record, op: 'create', set, at: new Date().toISOString() }, 'owner');
  make('space', 'space-open', { kind: 'notes', name: 'Open' });
  const texts = Array.from({ length: 10 }, (_, n) => `post-${n}`);
  for (const id of texts) make('post', id, { title: id, space: id < 'post-3' ? 'space-open' : 'default' });
  const line = async (cookie: string, hello: object) => {
    const socket = new WebSocket(`${at.origin.replace('http', 'ws')}/sync`, { headers: { cookie, origin: at.origin } } as never);
    socket.binaryType = 'arraybuffer';
    const told: string[][] = [];
    let isIn = false;
    socket.onmessage = ({ data }) => { if (typeof data === 'string') isIn ||= data.includes('"trash"'); else if (new Uint8Array(data)[0] !== BODY.ack) told.push(readBodies(new Uint8Array(data)).map(({ body }) => body)); };
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS, ...hello }));
    stops.push(() => socket.close());
    await until(() => isIn, 'the line');
    return { told, write: (body: string) => { const doc = new Y.Doc(); write(doc, body); socket.send(writeBody({ kind: BODY.update, body, number: 1, data: Y.encodeStateAsUpdate(doc) })); } };
  };
  const one = await at.invite({ may: 'write', spaces: ['space-open'] });
  const [writer, far, old, near] = [await line(at.cookie, { many: true }), await line(at.cookie, { many: true }), await line(at.cookie, {}), await line(one.cookie, { many: true })];
  for (const id of texts) writer.write(id);
  await until(() => far.told.flat().length === 10 && old.told.length === 10 && near.told.flat().length === 3, 'the first');
  for (const all of [far, old, near]) all.told.length = 0;
  for (const id of texts) for (let twice = 0; twice < 2; twice += 1) writer.write(id);
  await until(() => old.told.length === 10 && far.told.length > 0 && near.told.length > 0, 'the rest');
  expect(far.told.map((piece) => piece.toSorted())).toEqual([texts]);
  expect(near.told.map((piece) => piece.toSorted())).toEqual([texts.slice(0, 3)]);
  expect(old.told.flat().sort()).toEqual(texts);
  expect(writer.told).toEqual([]);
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
  // Each goes out before the next, and nobody waits for it to arrive. A machine that took longer over the three than the others are left waiting is asked again.
  let words: string[];
  let from: number;
  let round = 0;
  do {
    await until(() => far.all().length === near.all().length);
    for (const one of [near, far]) one.heard.length = 0;
    words = ['a', 'b', 'c'].map((letter) => `${letter}${round}`);
    round += 1;
    from = performance.now();
    for (const one of words) { title(one); await new Promise((done) => { setImmediate(done); }); }
  } while (performance.now() - from > 100);
  await until(() => far.all().includes(words.at(-1)!));
  expect(far.heard).toEqual([words]);
  expect(near.heard).toEqual(words.map((one) => [one]));

  // What it asked for does not wait, and does not go past what does.
  title('5');
  await Bun.sleep(20);
  expect(far.all()).not.toContain('5');
  far.say({ type: 'ping' });
  await until(() => far.all().includes('pong'));
  expect(far.heard.slice(1)).toEqual([['5'], ['pong']]);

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
  expect(far.heard.slice(3)).toEqual([['6'], ['7'], ['pong']]);
});
