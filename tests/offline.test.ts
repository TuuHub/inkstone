import { afterEach, expect, test } from 'bun:test';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import * as Y from 'yjs';

import { changeIn } from '#merge/yjs.ts';
import { Browser, line, Place, settled, until, words, write, type Tab } from './fakes.ts';

const places: Place[] = [];
const browsers: Browser[] = [];
const place = async () => { const made = await new Place().start(); places.push(made); return made; };
const browser = (at: Place) => { const made = new Browser(at); browsers.push(made); return made; };
afterEach(() => {
  for (const made of browsers.splice(0)) for (const tab of [...made.tabs]) tab.kill();
  for (const made of places.splice(0)) made.stop();
});
const quiet = () => Bun.sleep(250);
const begin = async (tab: Tab, title = 'One', first = 'first') => {
  const id = tab.sync.createPost({ title });
  write(await tab.text(id), first);
  await settled(tab);
  return id;
};

test('a title typed after an answer that never came is not lost', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  // The server takes it, and the line goes before it can say so.
  const { apply } = at.store.constructor.prototype;
  at.store.apply = function once(this: object, ...given: unknown[]) { const done = apply.apply(this, given); delete (this as { apply?: unknown }).apply; mine.goOffline(); return done; };
  tab.sync.update('post', id, { title: 'Two' });
  await until(() => !mine.online);
  tab.sync.update('post', id, { title: 'Three' });
  mine.goOnline();
  await until(() => tab.sync.status === 'synced');
  expect(at.store.get('post', id).title).toBe('Three');
});

test('what one tab wrote offline goes out from another when it is closed', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one);
  await until(() => two.sync.posts.length === 1);
  mine.goOffline();
  await quiet();
  write(await one.text(id), 'offline');
  one.sync.update('post', id, { title: 'Offline title' });
  await quiet();
  one.kill();
  // Another device goes on in the meantime.
  at.store.write(id, (() => { const doc = at.store.doc(id); const from = Y.encodeStateVector(doc); write(doc, 'elsewhere'); return Y.encodeStateAsUpdate(doc, from); })());
  mine.goOnline();
  await until(() => at.text(id).includes('offline'), 'the offline line');
  expect(at.text(id).split('|').sort()).toEqual(['elsewhere', 'first', 'offline']);
  await until(() => at.store.get('post', id).title === 'Offline title', 'the title');
});

test('what another tab sent while this one was still reading the disk does not lie over what comes after', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one);
  await until(() => two.sync.posts.length === 1);
  mine.goOffline();
  await quiet();
  // It has read that the title waits, and comes to use that only when it has long gone out.
  const inside = two.sync as unknown as { disk: { pending: () => Promise<unknown[]> }; sweep: () => Promise<void> };
  const read = inside.disk.pending.bind(inside.disk);
  let go = () => undefined as void;
  const later = new Promise<void>((done) => { go = done; });
  inside.disk.pending = async () => { inside.disk.pending = read; const found = await read(); await later; return found; };
  one.sync.update('post', id, { title: 'Mine' });
  await quiet();
  mine.goOnline();
  await until(() => at.store.get('post', id).title === 'Mine' && two.sync.posts[0]!.title === 'Mine');
  await settled(one);
  go();
  await quiet();
  at.store.set('post', id, { title: 'Theirs' }, 'owner');
  await quiet();
  await inside.sweep();
  await inside.sweep();
  expect([two.sync.status, two.sync.posts[0]!.title]).toEqual(['synced', 'Theirs']);
});

test('what one tab takes back of another\'s stays back, however long that other one goes on', async () => {
  const at = await place();
  const first = await browser(at).open();
  const id = await begin(first);
  first.sync.update('post', id, { tags: ['tag-old-one'] });
  // Both have done as much so far: nothing.
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  await until(() => [one, two].every(({ sync }) => sync.posts[0]?.tags.length === 1), 'the first tag');
  mine.goOffline();
  await quiet();
  // Neither looks at what the other does at first, as one that still takes its line for alive does not.
  const deaf = ({ sync }: Tab) => { (sync as unknown as { recall(): Promise<void> }).recall = async () => undefined; };
  const hears = async ({ sync }: Tab) => { const tab = sync as unknown as { recall?(): Promise<void> }; delete tab.recall; await tab.recall!(); };
  deaf(one);
  deaf(two);
  one.sync.update('post', id, { tags: ['tag-old-one', 'tag-new-one'] });
  await Bun.sleep(5);
  two.sync.update('post', id, { tags: [] });
  await Bun.sleep(50);
  await hears(two);
  expect(two.sync.posts[0]!.tags).toEqual(['tag-new-one']);
  two.sync.update('post', id, { tags: [] });
  await Bun.sleep(5);
  one.sync.update('post', id, { title: 'Went on' });
  await quiet();
  one.kill();
  mine.goOnline();
  await until(() => at.store.get('post', id).title === 'Went on' && two.sync.status === 'synced');
  expect(at.store.get('post', id).tags).toEqual([]);
});

test('what a tab just opened makes of a title comes after what another did to it, also where that one has yet to hear it is there', async () => {
  const at = await place();
  const mine = browser(at);
  const one = await mine.open();
  const id = await begin(one, 'Rain');
  const two = await mine.open();
  await until(() => two.sync.status === 'synced');
  // The server takes it, and the line goes before it can say so.
  const inside = one.sync as unknown as { hear(message: unknown): void; connect(): void };
  inside.hear = inside.connect = () => undefined;
  one.sync.update('post', id, { title: 'Rain on roofs' });
  await until(() => two.sync.posts[0]!.title === 'Rain on roofs');
  one.cut();
  two.sync.update('post', id, { title: 'Rain on roofs at night' });
  await Bun.sleep(50);
  expect(one.sync.posts[0]!.title).toBe('Rain on roofs at night');
});

test('a title changed right after another tab was heard keeps the word that one put in', async () => {
  const at = await place();
  const mine = browser(at);
  const one = await mine.open();
  const id = await begin(one);
  const two = await mine.open();
  await until(() => two.sync.posts.length === 1);
  mine.goOffline();
  await quiet();
  const inside = two.sync as unknown as { recall?(): Promise<void> };
  inside.recall = async () => undefined;
  one.sync.update('post', id, { title: 'One theirs' });
  await quiet();
  // Their own change to the post is the later one, and is gone on with.
  for (const name of ['a', 'b', 'c']) two.sync.createTag({ name });
  two.sync.update('post', id, { tags: ['tag-new-one'] });
  expect(two.sync.posts[0]!.title).toBe('One');
  delete inside.recall;
  await inside.recall!();
  // They write on from what stands there now.
  two.sync.update('post', id, { title: `Mine ${two.sync.posts[0]!.title}` });
  await quiet();
  mine.goOnline();
  await until(() => [one, two].every(({ sync }) => sync.status === 'synced'));
  expect(at.store.get('post', id).title).toBe('Mine One theirs');
});

test('a tab whose line comes up while it reads the disk does not take what another has sent for unsent', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  await settled(one, two);
  mine.goOffline();
  await until(() => [one, two].every(({ sync }) => sync.status === 'offline'));
  // It reads what the other has just done, and is slow about it.
  const { disk } = two.sync as unknown as { disk: { pending(): Promise<unknown[]> } };
  const { promise: end, resolve: go } = Promise.withResolvers<void>();
  let read: unknown[] = [];
  disk.pending = async function once(this: object) { delete (disk as { pending?: unknown }).pending; read = await disk.pending(); await end; return read; };
  const id = one.sync.createPost({ title: 'One' });
  await until(() => read.length === 1, 'the disk to be read');
  mine.goOnline();
  await until(() => two.sync.posts.length === 1);
  await settled(one, two);
  go();
  await quiet();
  expect([two.sync.status, two.sync.posts.map((post) => post.id)]).toEqual(['synced', [id]]);
});

test('a post that was deleted and brought back while its text is open is all there without a line', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one);
  await until(() => two.sync.posts.length === 1);
  await two.text(id);
  await settled(two);
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'delete', set: {}, at: new Date().toISOString() });
  await until(() => [one, two].every(({ sync }) => !sync.posts.length), 'both to hear that it is gone');
  mine.goOffline();
  await quiet();
  at.store.restore(id, 'owner');
  mine.goOnline();
  await until(() => [one, two].every(({ sync }) => sync.posts.length === 1), 'both to have it back');
  await settled(one, two);
  mine.goOffline();
  write(await one.text(id), 'offline');
  await quiet();
  one.kill();
  two.kill();
  expect(words(await (await mine.open()).text(id))).toBe('first|offline');
});

test('a tab that hears late that a post was deleted and came back leaves the text to the others', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one);
  await until(() => two.sync.posts.length === 1 && two.sync.copies().get(id) !== undefined, 'the text to be there as well');
  // No answer to what this one asks for on its next line ever comes.
  (two.sync as unknown as { hearBody(): void }).hearBody = () => undefined;
  two.cut();
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'delete', set: {}, at: new Date().toISOString() });
  at.store.restore(id, 'owner');
  await until(() => two.sync.status === 'offline', 'the line to be down');
  await until(() => two.sync.status !== 'offline', 'the next line');
  await quiet();
  mine.goOffline();
  write(await one.text(id), 'offline');
  await quiet();
  one.kill();
  two.kill();
  expect(words(await (await mine.open()).text(id))).toBe('first|offline');
});

test('a title that one tab goes on with stands once, though another sent the first half of it', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one, 'A');
  await until(() => two.sync.posts.length === 1);
  mine.goOffline();
  await quiet();
  const inside = ({ sync }: Tab) => sync as unknown as { recall?(): Promise<void>; connect?(now?: boolean): void; sendPending?(): void };
  one.sync.update('post', id, { title: 'A tale' });
  await until(() => two.sync.posts[0]!.title === 'A tale', 'the other tab to show it');
  // One goes on with it. The other has a line first, and has not heard of that.
  inside(two).recall = async () => undefined;
  inside(one).connect = () => undefined;
  one.sync.update('post', id, { title: 'A tale of rain' });
  await quiet();
  mine.goOnline();
  await until(() => at.store.get('post', id).title === 'A tale', 'the first half to be there');
  at.store.set('post', id, { title: 'Once, A tale' }, 'owner');
  // What this one has is still on its way, and its writer goes on from what they see.
  inside(one).sendPending = () => undefined;
  delete inside(one).connect;
  inside(one).connect!(true);
  await until(() => one.sync.posts[0]!.title.startsWith('Once'), 'the first tab to hear of that');
  expect(one.sync.posts[0]!.title).toBe('Once, A tale of rain');
  one.sync.update('post', id, { title: 'Once, A tale of rain, twice' });
  delete inside(one).sendPending;
  inside(one).sendPending!();
  await settled(one);
  expect(at.store.get('post', id).title).toBe('Once, A tale of rain, twice');
});

test('nor does it stand twice in a page that is opened once the one that went on with it is closed', async () => {
  const at = await place();
  const mine = browser(at);
  const [first, other] = [await mine.open(), await mine.open()];
  const id = await begin(first, 'Rain in the hills');
  await until(() => other.sync.posts.length === 1);
  const title = (tab: Tab) => tab.sync.posts.find((post) => post.id === id)!.title;
  // It has no line for a while, and what it wrote goes out by the other tab.
  const inside = first.sync as unknown as { connect(): void };
  inside.connect = () => undefined;
  first.cut();
  await until(() => first.sync.status === 'offline');
  first.sync.update('post', id, { title: 'Rain all day in the hills' });
  await quiet();
  other.cut();
  await until(() => at.store.get('post', id).title === 'Rain all day in the hills', 'the first half');
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: 'Soft Rain and all day fog in the hills' }, at: new Date().toISOString() });
  await until(() => title(other) === 'Soft Rain and all day fog in the hills', 'what somebody else made of it');
  await quiet();
  first.sync.update('post', id, { title: 'Rain all day in the hills again' });
  await quiet();
  mine.goOffline();
  first.kill();
  other.kill();
  const next = await mine.open();
  expect(title(next)).toBe('Soft Rain and all day fog in the hills again');
  mine.goOnline();
  await settled(next);
  expect(at.store.get('post', id).title).toBe('Soft Rain and all day fog in the hills again');
});

test('what was written in a new post is not taken for deleted by a tab that sends it before the post', async () => {
  const at = await place();
  const mine = browser(at);
  const [first, other] = [await mine.open(), await mine.open()];
  await until(() => other.sync.status === 'synced');
  // Its line is down while that of the other is up, and it is closed before it comes back.
  const inside = first.sync as unknown as { connect(): void };
  inside.connect = () => undefined;
  first.cut();
  await until(() => first.sync.status === 'offline');
  const id = first.sync.createPost({ title: 'One' });
  write(await first.text(id), 'only here');
  await quiet();
  first.kill();
  expect(other.sync.posts).toHaveLength(0);
  await other.text(id, false);
  await quiet();
  await settled(other);
  expect(other.sync.posts.map((post) => post.id)).toEqual([id]);
  expect(at.text(id)).toBe('only here');
  expect(words(await other.text(id))).toBe('only here');
});

test('writing offline in a post that was deleted elsewhere brings it back', async () => {
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [here, there] = [await mine.open(), await other.open()];
  const id = await begin(here);
  await until(() => there.sync.posts.length === 1);
  mine.goOffline();
  write(await here.text(id), 'an evening of work');
  here.sync.update('post', id, { title: 'Better' });
  await quiet();
  there.sync.remove('post', id);
  await settled(there);
  expect(at.store.get('post', id)).toBeNull();
  mine.goOnline();
  await until(() => at.store.get('post', id), 'the post');
  await until(() => at.text(id).includes('an evening'), 'the text');
  expect(at.text(id)).toBe('first|an evening of work');
  expect(at.store.get('post', id).title).toBe('Better');
});

test('a post nobody wrote in goes when it is deleted, and one\'s own deleting holds', async () => {
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [here, there] = [await mine.open(), await other.open()];
  const [a, b] = [await begin(here), await begin(here, 'B')];
  await until(() => there.sync.posts.length === 2);
  there.sync.remove('post', a);
  mine.goOffline();
  write(await here.text(b), 'then thought better of it');
  here.sync.remove('post', b);
  mine.goOnline();
  await settled(here, there);
  await quiet();
  expect(at.store.list('post')).toEqual([]);
  expect(here.sync.posts).toEqual([]);
});

test('a new library at the same address does not wipe what this browser has', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab, 'Precious', 'the only copy left');
  at.stop();
  at.file = join(at.folder, 'two.db');
  await at.start();
  await until(() => at.up!.app.lines.size > 0 && tab.sync.status === 'synced', 'the new library', 8000);
  await quiet();
  const aside = await tab.sync.aside();
  expect(aside?.posts).toBe(1);
  // It is nobody's business there until the owner says so.
  expect(at.store.list('post')).toEqual([]);
  await tab.sync.bringBack();
  await until(() => at.store.get('post', id) && at.text(id) !== '', 'the post');
  expect(at.text(id)).toBe('the only copy left');
  expect(await tab.sync.aside()).toBeNull();
}, 15_000);

test('a server put back to an older copy is given what it lacks', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  const gone = await begin(tab, 'Deleted later');
  at.store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const copy = join(at.folder, 'backup.db');
  copyFileSync(at.file, copy);
  // All of this happens after the backup, and the server had said yes to it.
  write(await tab.text(id), 'after the backup');
  tab.sync.update('post', id, { title: 'Later title' });
  const later = await begin(tab, 'Later', 'a whole post');
  await settled(tab);
  at.stop();
  at.file = copy;
  await at.start();
  // The old library moves on before this browser comes back.
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: gone, op: 'delete', set: {}, at: new Date().toISOString() });
  for (let n = 0; n < 12; n += 1) at.store.apply({ id: crypto.randomUUID(), model: 'tag', record: crypto.randomUUID(), op: 'create', set: { name: `t${n}`, slug: `t${n}` }, at: new Date().toISOString() });
  await until(() => at.store.get('post', later), 'the later post', 8000);
  await until(() => at.text(id).includes('after the backup') && at.text(later) !== '', 'the texts');
  expect(at.text(later)).toBe('a whole post');
  expect(at.store.get('post', id).title).toBe('Later title');
  await settled(tab);
  expect(at.store.get('post', gone)).toBeNull();
  expect(tab.sync.list('tag').length).toBe(12);
}, 15_000);

test('a server that only started again is not taken for one that was put back', async () => {
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [one, two, away] = [await mine.open(), await mine.open(), await other.open()];
  await begin(one);
  await until(() => two.sync.posts.length === 1 && away.sync.posts.length === 1);
  const recovered: string[] = [];
  const inside = two.sync as unknown as { recover: (...given: unknown[]) => void; connect?: (now?: boolean) => void };
  const { recover } = inside;
  inside.recover = function (this: unknown, ...given: unknown[]) { recovered.push('two'); recover.apply(this, given); };
  // This tab takes its time to come back, and the one beside it has long gone on with the new life of the server.
  inside.connect = () => undefined;
  at.stop();
  await at.start();
  const later = await begin(away, 'Later', 'more');
  await until(() => one.sync.posts.length === 2);
  await until(() => one.sync.copies().get(later), 'the later text');
  await quiet();
  delete inside.connect;
  two.cut();
  (two.sync as unknown as { connect(now?: boolean): void }).connect(true);
  await until(() => two.sync.posts.length === 2);
  await settled(two);
  expect(recovered).toEqual([]);
  expect(words(await two.text(later))).toBe('more');
}, 15_000);

test('an address that is taken gets a number, and the title is not lost over it', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  tab.sync.createPost({ title: 'Other', slug: 'taken' });
  await settled(tab);
  mine.goOffline();
  tab.sync.update('post', id, { title: 'New title' });
  tab.sync.update('post', id, { slug: 'taken' });
  mine.goOnline();
  await quiet();
  await until(() => tab.sync.status === 'synced');
  expect(at.store.get('post', id)).toMatchObject({ title: 'New title', slug: 'taken-2' });
});

test('words written offline into a paragraph that was deleted meanwhile are in the history', async () => {
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [here, there] = [await mine.open(), await other.open()];
  const id = await begin(here, 'One', 'a line');
  const doc = await there.text(id);
  await until(() => words(doc) === 'a line');
  mine.goOffline();
  line(await here.text(id), 0).insert(6, ' with a long thought in it');
  await quiet();
  // Made a heading elsewhere: the paragraph goes and another block comes.
  doc.transact(() => { doc.getXmlFragment('default').delete(0, 1); write(doc, 'a heading'); });
  await settled(there);
  mine.goOnline();
  await settled(here);
  await quiet();
  const kept = at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state)));
  expect(kept).toContain('a line with a long thought in it');
  expect(kept).toContain('a heading');
});

test('and the other way round: deleted offline, written in meanwhile', async () => {
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [here, there] = [await mine.open(), await other.open()];
  const id = await begin(here, 'One', 'a line');
  const doc = await there.text(id);
  await until(() => words(doc) === 'a line');
  mine.goOffline();
  (await here.text(id)).getXmlFragment('default').delete(0, 1);
  await quiet();
  line(doc, 0).insert(6, ' that went on');
  await settled(there);
  mine.goOnline();
  await settled(here);
  await quiet();
  const kept = at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state)));
  expect(kept).toContain('a line that went on');
});

test('what one tab wrote in a line that another of them had not seen yet, and that was gone by the time it had', async () => {
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [one, two, there] = [await mine.open(), await mine.open(), await other.open()];
  const id = await begin(one, 'One', 'a line');
  const [here, next, doc] = [await one.text(id), await two.text(id), await there.text(id)];
  await until(() => [next, doc].every((each) => words(each) === 'a line'));
  await settled(one, two);
  interface Inside { connect(now?: boolean): void; hearBody(frame: unknown): void }
  const [first, second] = [one.sync, two.sync] as unknown as [Inside, Inside];
  const { connect, hearBody } = first;
  first.connect = second.connect = () => undefined;
  one.cut();
  write(doc, 'another');
  await until(() => words(next) === 'a line|another');
  two.cut();
  // Whoever takes it out will not have read what is about to be written in it.
  doc.getXmlFragment('default').delete(1, 1);
  await settled(there);
  // The one asks what it has missed, and what the other writes is quicker than the answer.
  const frames: unknown[] = [];
  first.hearBody = (frame) => { frames.push(frame); };
  first.connect = connect;
  first.connect(true);
  await until(() => frames.length, 'the answer');
  line(next, 1).insert(7, ' with a long thought in it');
  await until(() => here.store.pendingStructs, 'it to be heard of');
  two.kill();
  first.hearBody = hearBody;
  for (const frame of frames) first.hearBody(frame);
  await settled(one);
  await quiet();
  expect(words(here)).toBe('a line');
  const kept = at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state)));
  expect(kept.some((said: string) => said.includes('with a long thought in it'))).toBe(true);
});

test('a browser that cannot keep things says so, and keeps them once it can', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  mine.goOffline();
  await quiet();
  const { IDBObjectStore } = await import('fake-indexeddb');
  const { add, put } = IDBObjectStore.prototype;
  const full = () => { throw new DOMException('no room', 'QuotaExceededError'); };
  IDBObjectStore.prototype.add = IDBObjectStore.prototype.put = full;
  try {
    write(await tab.text(id), 'nowhere to put it');
    await until(() => tab.sync.trouble === 'unkept', 'a warning');
    expect(tab.sync.safety).toBe('unkept');
  } finally {
    Object.assign(IDBObjectStore.prototype, { add, put });
  }
  await until(() => tab.sync.trouble === null, 'the disk');
  await quiet();
  tab.kill();
  const next = await mine.open();
  expect(words(await next.text(id))).toBe('first|nowhere to put it');
}, 10_000);

for (const [where, room] of [['', 5_000_000], [', though it is more than fits on the shelf', 0]] as const) test(`what was still on its way to the disk when the page was left is there the next time${where}`, async () => {
  const at = await place();
  const mine = browser(at);
  mine.shelf.room = room;
  const tab = await mine.open();
  const id = await begin(tab);
  await settled(tab);
  mine.goOffline();
  await quiet();
  const text = await tab.text(id);
  tab.slow();
  write(text, 'the last words');
  tab.leave();
  await quiet();
  const next = await mine.open();
  expect(words(await next.text(id))).toBe('first|the last words');
  expect(next.sync.safety).toBe('here');
  mine.goOnline();
  await settled(next);
  expect(at.text(id)).toBe('first|the last words');
  expect(mine.shelf.length).toBe(0);
}, 10_000);

test('who signs out leaves nothing on the shelf', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  mine.goOffline();
  await quiet();
  tab.slow();
  write(await tab.text(id), 'the last words');
  (tab.sync as unknown as { flush(): void }).flush();
  expect(mine.shelf.length).toBeGreaterThan(0);
  const { disk } = tab.sync as unknown as { disk: { clear(): Promise<void>; write: () => Promise<void> } };
  disk.write = () => Promise.resolve();
  await disk.clear();
  expect(mine.shelf.length).toBe(0);
});

test('the last words are kept too where the disk let go of the text, or began it anew, before they came', async () => {
  const at = await place();
  const mine = browser(at);
  const [tab, other] = [await mine.open(), await mine.open()];
  const id = await begin(tab);
  await settled(tab, other);
  const text = await tab.text(id);
  write(text, 'second');
  await settled(tab, other);
  mine.goOffline();
  await quiet();
  tab.slow();
  write(text, 'the last words');
  // What the other tab does when the post is deleted: it has not heard of them.
  const { disk } = other.sync as unknown as { disk: { dropBody(body: string): Promise<void> } };
  await disk.dropBody(id);
  tab.leave();
  other.kill();
  await quiet();
  const next = await mine.open();
  expect(words(await next.text(id))).toBe('first|second|the last words');
  mine.goOnline();
  await settled(next);
  expect(at.text(id)).toBe('first|second|the last words');
}, 10_000);

test('words are kept that a tab without a line wrote where another device had taken the paragraph out, though the post was deleted and came back', async () => {
  const at = await place();
  const mine = browser(at);
  const [one, two] = [await mine.open(), await mine.open()];
  const id = await begin(one);
  write(await one.text(id), 'second');
  await until(() => two.sync.posts.length === 1);
  await two.text(id);
  await settled(one, two);
  await until(async () => words(await two.text(id)) === 'first|second');
  // Only the first tab hears what becomes of the post from here on.
  mine.online = false;
  two.cut();
  await until(() => two.sync.status === 'offline');
  const elsewhere = at.store.doc(id);
  const from = Y.encodeStateVector(elsewhere);
  elsewhere.getXmlFragment('default').delete(1, 1);
  at.store.write(id, Y.encodeStateAsUpdate(elsewhere, from));
  await until(async () => words(await one.text(id)) === 'first', 'the paragraph to go');
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'delete', set: {}, at: new Date().toISOString() });
  await until(() => !one.sync.posts.length, 'the post to go');
  await quiet();
  const text = line(await two.text(id), 1);
  text.insert(text.length, ' and more');
  at.store.restore(id, 'owner');
  await until(() => one.sync.posts.length === 1, 'the post to be back');
  await quiet();
  two.kill();
  mine.goOnline();
  await quiet();
  await settled(one);
  const kept = () => at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state)));
  await until(() => [at.text(id), ...kept()].some((all) => all.includes('and more')), 'the words to be among the versions');
}, 10_000);

test('the last words of a page that closed at once are kept where their paragraph had just been taken out, though an agent wrote before the page came back', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab, 'One', 'first');
  const text = await tab.text(id);
  write(text, 'second');
  await settled(tab);
  // Taken out elsewhere, and this page closes before it hears of that.
  const doc: Y.Doc = at.store.doc(id);
  at.store.write(id, changeIn(doc, () => doc.getXmlFragment('default').delete(0, 1)));
  line(text, 0).insert(5, ' thoughts');
  tab.leave();
  await until(() => Buffer.from(at.store.body(id).state).includes('thoughts'), 'the last words at the server');
  const { texts } = at.up!.app;
  const now: Y.Doc = at.store.doc(id);
  at.store.write(id, texts.difference(now, texts.fromMarkdown('second, and more')), 'agent');
  const next = await mine.open();
  await next.text(id);
  await settled(next);
  await quiet();
  expect(at.text(id)).toBe('second, and more');
  const kept = at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state)));
  expect(kept).toContain('first thoughts|second');
});
test('what else was changed in the moment of leaving is there the next time too, once and as it was last', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  tab.sync.update('post', id, { title: 'First' });
  await settled(tab);
  mine.goOffline();
  await quiet();
  tab.sync.update('post', id, { title: 'Second' });
  await quiet();
  tab.slow();
  // One goes on with what is on the disk already, one is new.
  tab.sync.update('post', id, { title: 'Second and more' });
  tab.sync.set({ name: 'Changed on the way out' });
  tab.leave();
  await quiet();
  const next = await mine.open();
  const shown = () => [next.sync.posts.find((post) => post.id === id)!.title, next.sync.settings.name];
  expect(shown()).toEqual(['Second and more', 'Changed on the way out']);
  expect((next.sync as unknown as { pending: unknown[] }).pending).toHaveLength(2);
  mine.goOnline();
  await settled(next);
  expect(shown()).toEqual(['Second and more', 'Changed on the way out']);
  expect(at.store.get('post', id).title).toBe('Second and more');
  expect(next.sync.settings.name).toBe('Changed on the way out');
}, 10_000);

test('a page that is shown again after it was left leaves nothing behind', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  await settled(tab);
  const versions = () => at.store.versions(id).length as number;
  const before = versions();
  for (const word of ['one', 'two', 'three']) {
    write(await tab.text(id), word);
    tab.sync.update('post', id, { title: word });
    window.dispatchEvent(new Event('pagehide'));
  }
  const disk = (tab.sync as unknown as { disk: { late: Map<string, unknown>; putLate: Set<string>; db: IDBDatabase } }).disk;
  await until(() => !disk.late.size && !disk.putLate.size);
  await settled(tab);
  const next = await mine.open();
  await settled(next);
  expect(mine.shelf.length).toBe(0);
  expect(words(await next.text(id))).toBe('first|one|two|three');
  expect(at.text(id)).toBe('first|one|two|three');
  expect(at.store.get('post', id).title).toBe('three');
  // The one that any writing begins with.
  expect(versions()).toBe(before + 1);
}, 10_000);

test('it says since when the server has a post', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  await settled(tab);
  const began = new Date().toISOString();
  await Bun.sleep(5);
  // The server writes the post itself anew once a minute at most.
  write(await tab.text(id), 'a little later');
  await settled(tab);
  const saved = tab.sync.savedAt(id);
  expect(saved > began).toBe(true);
  mine.goOffline();
  write(await tab.text(id), 'with no line');
  await until(() => tab.sync.safety === 'here', 'the disk');
  expect(tab.sync.savedAt(id)).toBe(saved);
  const another = tab.sync.createPost({ title: 'Only here' });
  expect(tab.sync.savedAt(another)).toBe('');
  mine.goOnline();
  await until(() => tab.sync.safety === 'saved', 'the server');
  expect(tab.sync.savedAt(id) > saved).toBe(true);
  expect(tab.sync.savedAt(another)).not.toBe('');
}, 10_000);

test('it says where the writing is, and never that it is saved before it is', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  await settled(tab);
  expect(tab.sync.safety).toBe('saved');
  const text = await tab.text(id);

  // Whatever it said, held against what was so at that moment.
  const said: string[] = [];
  tab.sync.subscribe(() => {
    const { safety } = tab.sync;
    if (said.at(-1) !== safety) said.push(safety);
    if (safety === 'saved') expect(at.text(id)).toBe(words(text));
  });
  write(text, 'with a line');
  expect(tab.sync.safety).toBe('saving');
  await until(() => tab.sync.safety === 'saved', 'the server');
  expect(said).toEqual(['saving', 'saved']);

  mine.goOffline();
  await until(() => tab.sync.safety === 'offline', 'the line to go');
  write(text, 'without one');
  // Not here either yet: the disk has still to say so.
  expect(tab.sync.safety).toBe('saving');
  await until(() => tab.sync.safety === 'here', 'the disk');
  tab.sync.update('post', id, { title: 'Another' });
  expect(tab.sync.safety).toBe('saving');
  await until(() => tab.sync.safety === 'here', 'the disk again');

  mine.goOnline();
  await until(() => tab.sync.safety === 'saved', 'the server again');
  expect(at.text(id)).toContain('without one');
}, 10_000);

test('a text others wrote in is not taken for an empty one before it is here', async () => {
  const at = await place();
  const mine = await browser(at).open();
  const id = await begin(mine);
  const blank = mine.sync.createPost({ title: 'Nothing yet' });
  await settled(mine);

  const theirs = browser(at);
  const tab = await theirs.open();
  // A slow line: what there is has been said, and the texts are still to come.
  const inside = tab.sync as unknown as { hearBody: (frame: unknown) => void };
  inside.hearBody = () => undefined;
  await until(() => tab.sync.posts.length === 2, 'the posts');
  await Promise.all([tab.text(id), tab.text(blank)]);
  expect([tab.sync.awaits(id), tab.sync.awaits(blank)]).toEqual([true, false]);

  // Nor after the page was opened again, with no line at all.
  theirs.goOffline();
  await until(() => tab.sync.status === 'offline', 'the line to go');
  expect([tab.sync.awaits(id), tab.sync.awaits(blank)]).toEqual([true, false]);
  tab.kill();
  const again = await theirs.open();
  const [text] = await Promise.all([again.text(id), again.text(blank)]);
  await until(() => again.sync.status === 'offline', 'it to see that there is none');
  expect([again.sync.awaits(id), again.sync.awaits(blank)]).toEqual([true, false]);

  theirs.goOnline();
  await until(() => !again.sync.awaits(id), 'the text');
  expect(words(text)).toContain('first');
});

test('nor by a new browser that has the posts, and lost its line before it said what there is', async () => {
  const at = await place();
  const id = await begin(await browser(at).open());
  // What a new browser is given to begin with is made now and then. After this it has the post in it.
  at.stop();
  await at.start();
  const theirs = browser(at);
  const tab = await theirs.open();
  (tab.sync as unknown as { hear: () => void }).hear = () => undefined;
  await until(() => tab.sync.posts.length === 1, 'the post');
  await tab.text(id);
  expect(tab.sync.awaits(id)).toBe(true);
  theirs.goOffline();
  await until(() => tab.sync.status === 'offline', 'the line to go');
  expect(tab.sync.awaits(id)).toBe(true);
  await quiet();
  tab.kill();
  const again = await theirs.open();
  const text = await again.text(id);
  await until(() => again.sync.status === 'offline', 'it to see that there is none');
  expect(again.sync.awaits(id)).toBe(true);
  theirs.goOnline();
  await until(() => !again.sync.awaits(id), 'the text');
  expect(words(text)).toBe('first');
});

test('a text the server cannot take holds up no other', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const [bad, good] = [await begin(tab, 'Bad'), await begin(tab, 'Good')];
  mine.goOffline();
  write(await tab.text(bad), 'too much');
  write(await tab.text(good), 'fine');
  const real = at.store.write.bind(at.store);
  at.store.write = (body: string, ...rest: unknown[]) => { if (body === bad) throw new Error('disk full'); return real(body, ...rest); };
  mine.goOnline();
  await until(() => at.text(good).includes('fine'), 'the other text');
  await until(() => tab.sync.trouble === 'stuck', 'a warning');
  expect(tab.sync.safety).toBe('stuck');
  at.store.write = real;
  mine.goOffline();
  mine.goOnline();
  await until(() => at.text(bad).includes('too much'), 'the text');
  await settled(tab);
});

test('a page that closes just as the server has taken a change opens again with it', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  await quiet();
  // It is gone before it could put by what came of it.
  let came = false;
  const { disk } = tab.sync as unknown as { disk: { saveRecords: () => Promise<void> } };
  disk.saveRecords = () => { came = true; return new Promise(() => undefined); };
  tab.sync.update('post', id, { title: 'Two' });
  await until(() => came, 'the answer');
  await quiet();
  mine.goOffline();
  tab.kill();
  const again = await mine.open();
  expect(again.sync.posts.find((post) => post.id === id)!.title).toBe('Two');
  mine.goOnline();
  await settled(again);
  expect(at.store.get('post', id).title).toBe('Two');
});

test('a title does not hold twice what a page that is gone had sent, and another heard of', async () => {
  const at = await place();
  const mine = browser(at);
  const [writer, other] = [await mine.open(), await mine.open()];
  const id = await begin(writer, 'Rain');
  await settled(writer, other);
  // It is gone before it hears of its own change, which the other tab is told of.
  const { disk } = writer.sync as unknown as { disk: { dropPending: () => Promise<void>; saveRecords: () => Promise<void> } };
  disk.dropPending = disk.saveRecords = () => new Promise(() => undefined);
  writer.sync.update('post', id, { title: 'Rain again' });
  const title = (tab: Tab) => tab.sync.posts.find((post) => post.id === id)!.title;
  await until(() => at.store.get('post', id).title === 'Rain again' && title(other) === 'Rain again');
  writer.kill();
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: 'Soft rain, again and again' }, at: new Date().toISOString() });
  await until(() => title(other) === 'Soft rain, again and again');
  await quiet();
  // The same from one that puts it by on its way out, and as it leaves sends it too.
  const last = await mine.open();
  await settled(last);
  last.slow();
  last.sync.update('post', id, { title: 'Soft rain, again and again and on' });
  last.leave();
  await until(() => title(other) === 'Soft rain, again and again and on');
  at.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: 'Soft rain, on and on' }, at: new Date().toISOString() });
  await until(() => title(other) === 'Soft rain, on and on');
  await quiet();
  mine.goOffline();
  other.kill();
  const next = await mine.open();
  expect(title(next)).toBe('Soft rain, on and on');
  expect((next.sync as unknown as { pending: unknown[] }).pending).toHaveLength(0);
}, 10_000);

test('a title does not hold twice what came to it while its post was deleted', async () => {
  const at = await place();
  const mine = browser(at);
  const [writer, other] = [await mine.open(), await mine.open()];
  const id = await begin(writer, 'Rain');
  await settled(writer, other);
  // Somebody deletes it a moment before the change gets there, and its writer is gone before the answer.
  const { store } = at;
  const { apply } = store;
  let came = '';
  store.apply = (tx: { id: string; at: string }, ...who: unknown[]) => {
    store.apply = apply;
    came = tx.id;
    store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'delete', set: {}, at: tx.at });
    writer.kill();
    return store.apply(tx, ...who);
  };
  writer.sync.update('post', id, { title: 'Rain again' });
  await until(() => came !== '' && !other.sync.posts.some((post) => post.id === id), 'the other tab to hear that it is gone');
  expect(store.restore(id, 'owner')).toBe(true);
  expect(store.get('post', id).title).toBe('Rain again');
  store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: 'Soft rain, again and again' }, at: new Date().toISOString() });
  await until(() => other.sync.posts.find((post) => post.id === id)?.title === 'Soft rain, again and again', 'the title');
  await quiet();
  mine.goOffline();
  other.kill();
  const next = await mine.open();
  expect(next.sync.posts.find((post) => post.id === id)!.title).toBe('Soft rain, again and again');
  expect((next.sync as unknown as { pending: unknown[] }).pending).toHaveLength(0);
}, 10_000);

test('a line that died without a word is given up on', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = await begin(tab);
  const inside = tab.sync as unknown as { patience: number; watch: ReturnType<typeof setTimeout> | undefined };
  clearTimeout(inside.watch);
  Object.assign(inside, { patience: 200, watch: undefined });
  const { app } = at.up!;
  // Everything goes into the void, as on a phone that changed networks.
  const { hear } = app;
  for (const socketLine of app.lines) { socketLine.deaf = true; }
  app.hear = (from: { deaf?: boolean }, message: unknown) => { if (!from.deaf) hear(from, message); };
  write(await tab.text(id), 'into the void');
  await until(() => at.text(id).includes('into the void'), 'the text', 6000);
}, 10_000);

test('a post does not lose fields to a page that knows fewer', async () => {
  const at = await place();
  const tab = await browser(at).open();
  const id = await begin(tab);
  tab.sync.update('post', id, { title: 'Kept', nonsense: 1 } as never);
  await until(() => at.store.get('post', id).title === 'Kept', 'the title');
});

test('a tab that only looks on does not pass a deletion off as one made knowingly', async () => {
  const at = await place();
  const mine = browser(at);
  const [writer, looker] = [await mine.open(), await mine.open()];
  const id = await begin(writer);
  await until(() => looker.sync.posts.length === 1);
  const seen = await looker.text(id);
  await until(() => words(seen) === 'first' && looker.sync.status === 'synced', 'the text');
  // The one that writes has no line; the one that looks on hears of a new word.
  const inside = writer.sync as unknown as { connect(): void };
  const { connect } = inside;
  inside.connect = () => undefined;
  writer.cut();
  await until(() => writer.sync.status === 'offline');
  const doc = at.store.doc(id);
  const from = Y.encodeStateVector(doc);
  line(doc, 0).insert(5, ' unseen');
  at.store.write(id, Y.encodeStateAsUpdate(doc, from));
  await until(() => words(seen) === 'first unseen', 'the new word');
  (await writer.text(id)).getXmlFragment('default').delete(0, 1);
  await until(() => words(seen) === '', 'the deletion');
  await quiet();
  writer.kill();
  inside.connect = connect;
  looker.cut();
  await until(() => at.text(id) === '', 'the deletion at the server');
  await settled(looker);
  const kept = at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state)));
  expect(kept).toContain('first unseen');
});

test('a text first written after the backup is given back too, by a page that was closed in between', async () => {
  const at = await place();
  const mine = browser(at);
  const tab = await mine.open();
  const id = tab.sync.createPost({ title: 'Only a title' });
  await until(() => at.store.get('post', id), 'the post');
  at.store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const copy = join(at.folder, 'backup.db');
  copyFileSync(at.file, copy);
  write(await tab.text(id), 'its first words');
  tab.sync.createTag({ name: 'later' });
  await settled(tab);
  expect(at.text(id)).toBe('its first words');
  await quiet();
  tab.kill();
  at.stop();
  at.file = copy;
  await at.start();
  expect(at.text(id)).toBe('');
  const again = await mine.open();
  await until(() => at.text(id) === 'its first words', 'the text');
  await settled(again);
}, 15_000);

test('while a word is being composed what others write waits, and the word is not sent by halves', async () => {
  const at = await place();
  const [mine, other] = [browser(at), browser(at)];
  const [here, there] = [await mine.open(), await other.open()];
  const id = await begin(here);
  await until(() => there.sync.posts.length === 1);
  const [text, theirs] = [await here.text(id), await there.text(id)];
  await until(() => words(theirs) === 'first', 'the text there');

  const end = here.sync.compose(id);
  line(text, 0).insert(5, ' ni');
  line(theirs, 0).insert(0, 'Their ');
  await settled(there);
  await Bun.sleep(200);
  expect(words(text)).toBe('first ni');
  expect(at.text(id)).toBe('Their first');
  line(text, 0).delete(6, 2);
  line(text, 0).insert(6, '你');
  end();
  expect(words(text)).toBe('Their first 你');
  await settled(here);
  await until(() => words(theirs) === 'Their first 你', 'the word there');

  // The line goes while one is composed: the comparison afterwards brings what was missed.
  const again = here.sync.compose(id);
  line(text, 0).insert(line(text, 0).length, '好');
  line(theirs, 0).insert(0, 'Well: ');
  await settled(there);
  await Bun.sleep(50);
  mine.goOffline();
  await Bun.sleep(20);
  mine.goOnline();
  await Bun.sleep(100);
  expect(words(text)).toBe('Their first 你好');
  again();
  await until(() => words(text) === 'Well: Their first 你好' && at.text(id) === words(text), 'both');
});
