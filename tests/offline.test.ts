import { afterEach, expect, test } from 'bun:test';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import * as Y from 'yjs';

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
  } finally {
    Object.assign(IDBObjectStore.prototype, { add, put });
  }
  await until(() => tab.sync.trouble === null, 'the disk');
  await quiet();
  tab.kill();
  const next = await mine.open();
  expect(words(await next.text(id))).toBe('first|nowhere to put it');
}, 10_000);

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
  at.store.write = real;
  mine.goOffline();
  mine.goOnline();
  await until(() => at.text(bad).includes('too much'), 'the text');
  await settled(tab);
});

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
