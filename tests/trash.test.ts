// What was deleted: for thirty days it can be had back as it was, and nobody
// comes across it until then.

import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as Y from 'yjs';

import { openDatabase } from '#core/server/machine.ts';
import { moveIn } from '#core/server/home.ts';
import { Store } from '#core/server/store.ts';
import type { Op, Tx } from '#core/shared/protocol.ts';
import { Browser, line, Place, settled, until, words, write, type Tab } from './fakes.ts';

type Any = Record<string, any>;
const DAY = 24 * 60 * 60_000;
const change = (op: Op, record: string, set: Any = {}, model: Tx['model'] = 'post'): Tx => ({ id: crypto.randomUUID(), model, record, op, set, at: new Date().toISOString() });
const letters = (...lines: string[]) => { const doc = new Y.Doc(); for (const line of lines) write(doc, line); return Y.encodeStateAsUpdate(doc); };

// --- As it lies in the database ----------------------------------------------------

/** A library in memory, with a clock of its own. */
function library() {
  const clock = { now: Date.parse('2026-05-01T08:00:00Z') };
  const store = new Store(openDatabase(':memory:'), () => new Date(clock.now));
  const go = (...one: Parameters<typeof change>) => { const done = store.apply(change(...one)); if ('refused' in done) throw new Error(done.refused); };
  const text = (id: string, ...lines: string[]) => store.write(id, letters(...lines), 'owner');
  const names = () => store.trash().map(({ id }) => id);
  go('create', 'space-notes', { name: 'Notes', kind: 'notes', sort: 'hand' }, 'space');
  /** A note with two under it, one below the other, and one that has nothing to do with them. */
  const tree = () => {
    go('create', 'note-garden', { title: 'Garden', space: 'space-notes' });
    go('create', 'note-beds', { title: 'Beds', space: 'space-notes', under: 'note-garden' });
    go('create', 'note-beans', { title: 'Beans', space: 'space-notes', under: 'note-beds' });
    go('create', 'note-other', { title: 'Other', space: 'space-notes' });
    text('note-garden', 'Rain on the leaves.');
    text('note-beans', 'Two rows.');
  };
  return { clock, store, go, text, names, tree };
}

test('a full trash is gone through once, whoever asks for it and whatever is taken out of it', () => {
  const { clock, store, go, names } = library();
  for (let n = 0; n < 30; n += 1) go('create', `note-${n}-top`, { title: `${n}`, space: 'space-notes' });
  for (let n = 0; n < 30; n += 1) go('create', `note-${n}-low`, { title: `${n}`, space: 'space-notes', under: `note-${n}-top` });
  for (let n = 0; n < 30; n += 1) { clock.now += 1000; go('delete', `note-${n}-top`); }
  expect(names()).toEqual(Array.from({ length: 30 }, (_, n) => `note-${29 - n}-top`));
  expect(store.trash().every(({ along }) => along === 1)).toBe(true);
  // What is looked for by something no index knows goes through all of it, and inside another question it does so each time.
  const asked: string[] = [];
  const { db } = store;
  const real = db.query;
  db.query = ((sql: string) => { asked.push(sql); return real.call(db, sql); }) as never;
  try { store.trash(); store.forget('note-0-top'); clock.now += 40 * DAY; store.sweep(); } finally { db.query = real; }
  const about = asked.filter((sql) => /\btrash\b/u.test(sql));
  expect(about.length).toBeGreaterThan(1);
  for (const sql of new Set(about)) {
    const plan = db.query<{ detail: string }, string[]>(`EXPLAIN QUERY PLAN ${sql}`).all(...Array.from({ length: (db.query(sql) as unknown as { paramsCount: number }).paramsCount }, () => 'x')).map(({ detail }) => detail);
    expect([sql, plan.filter((step) => /SUBQUERY|SCAN trash/u.test(step))]).toEqual([sql, []]);
  }
  expect(names()).toEqual([]);
});

test('it comes back as it was, with all that lay under it and all that was said and kept', () => {
  const { store, go, text, names, tree, clock } = library();
  tree();
  go('create', 'remark-said', { post: 'note-beans', body: 'note-beans', text: 'Three?' }, 'remark');
  go('create', 'remark-back', { post: 'note-beans', body: 'note-beans', text: 'Two.', parent: 'remark-said' }, 'remark');
  clock.now += DAY;
  text('note-beans', 'And peas.');
  const all = () => JSON.stringify([store.list('post'), store.list('remark')].map((records) => records.sort((a, b) => a.id.localeCompare(b.id))));
  const [before, versions, texts] = [all(), store.versions('note-beans'), store.revisions()];
  expect(versions.length).toBeGreaterThan(0);

  const heard: string[] = [];
  const bodies: string[] = [];
  store.onActions((actions) => heard.push(...actions.map(({ op, model, record }) => `${op} ${model} ${record}`)));
  store.onBody(({ body }) => bodies.push(body));
  go('delete', 'note-garden');
  expect(heard.splice(0).sort()).toEqual(['delete post note-beans', 'delete post note-beds', 'delete post note-garden', 'delete remark remark-back', 'delete remark remark-said']);
  expect(store.list('post').map(({ id }) => id)).toEqual(['note-other']);
  expect(store.list('remark')).toEqual([]);
  expect(store.revisions()).toEqual({});
  // One line for all of it, by its name.
  expect(store.trash()).toEqual([{ id: 'note-garden', title: 'Garden', space: 'space-notes', by: 'owner', at: new Date(clock.now).toISOString(), along: 2 }]);

  expect(store.restore('note-beans', 'owner')).toBe(true);
  expect(names()).toEqual(['note-garden']);
  go('delete', 'note-beans');
  expect(names()).toEqual(['note-beans', 'note-garden']);
  // Deleted by itself since, so it is brought back by itself.
  expect(store.restore('note-garden', 'owner')).toBe(true);
  expect(store.restore('note-beans', 'owner')).toBe(true);
  store.set('post', 'note-beans', { under: 'note-beds' });
  expect(names()).toEqual([]);
  const same = (records: string) => records.replaceAll(/"updatedAt":"[^"]*"/gu, '');
  expect(same(all())).toBe(same(before));
  expect(store.versions('note-beans')).toEqual(versions);
  expect(store.revisions()).toEqual(texts);
  // Those under others come after them, and whoever let go of a text is given it again.
  expect(heard.indexOf('create post note-garden')).toBeLessThan(heard.indexOf('create post note-beds'));
  expect(bodies.sort()).toEqual(['note-beans', 'note-beans', 'note-garden']);
  expect(store.restore('note-garden', 'owner')).toBe(false);
});

test('what was done to it before its doer heard that it was deleted is done to it there', () => {
  const { store, go, names, tree } = library();
  tree();
  go('create', 'remark-said', { post: 'note-beans', body: 'note-beans', text: 'Three?' }, 'remark');
  go('delete', 'note-garden');
  const [lies, last] = [JSON.stringify(store.trash()), store.last()];
  const told: unknown[] = [];
  store.onActions((actions) => told.push(...actions));
  store.onBody((change) => told.push(change));
  store.onTrash(() => told.push('trash'));
  const late = (...one: Parameters<typeof change>) => expect(store.apply(change(...one), 'owner')).toEqual({ refused: 'gone' });
  late('update', 'note-beans', { title: 'Runner beans' });
  late('update', 'remark-said', { closed: 'done' }, 'remark');
  late('create', 'remark-more', { post: 'note-beds', body: 'note-beds', text: 'Wider.' }, 'remark');
  store.whereItLies('note-beans', () => store.write('note-beans', letters('And peas.'), 'owner'));
  // It lies there as before, and nobody hears of it.
  expect([told, JSON.stringify(store.trash()), store.last(), names(), store.list('remark')]).toEqual([[], lies, last, ['note-garden'], []]);

  store.restore('note-garden', 'owner');
  expect(store.get('post', 'note-beans')).toMatchObject({ title: 'Runner beans', under: 'note-beds' });
  expect(store.get('remark', 'remark-said')).toMatchObject({ closed: 'done' });
  expect(store.get('remark', 'remark-more')).toMatchObject({ text: 'Wider.' });
  expect(store.doc('note-beans').getXmlFragment('default').toString()).toContain('And peas.');
});

test('what is written in a paragraph that another took out there is kept beside it, as neither hears of the other', () => {
  for (const goes of ['at once', 'after what it stands on']) {
    const { store, go } = library();
    go('create', 'post-pond', { title: 'Pond' });
    store.write('post-pond', letters('Reeds.', 'Frogs.'), 'owner');
    const [one, two] = [store.doc('post-pond'), store.doc('post-pond')];
    const said = (doc: Y.Doc, make: () => void) => { const from = Y.encodeStateVector(doc); make(); return Y.encodeStateAsUpdate(doc, from); };
    const out = said(one, () => one.getXmlFragment('default').delete(1, 1));
    const written = [said(two, () => line(two, 1).insert(5, ' at')), said(two, () => line(two, 1).insert(8, ' dusk'))];
    go('delete', 'post-pond');
    for (const data of [out, ...(goes === 'at once' ? written : written.reverse())]) store.whereItLies('post-pond', () => store.write('post-pond', data, 'owner'));
    store.restore('post-pond', 'owner');
    expect(words(store.doc('post-pond'))).toBe('Reeds.');
    expect(store.versions('post-pond').map(({ id }) => words(store.docFrom(store.version(id)!.state)))).toContain('Reeds.|Frogs at dusk.');
  }
});

test('what it had is somebody else\'s now, or not there any more', () => {
  const { store, go, text, names } = library();
  go('create', 'tag-rain', { name: 'Rain', slug: 'rain' }, 'tag');
  go('create', 'space-second', { name: 'Second', kind: 'site' }, 'space');
  go('create', 'post-one', { title: 'One', slug: 'one', space: 'space-second', tags: ['tag-rain'] });
  store.set('post', 'post-one', { due: { at: '2026-05-02T08:00:00.000Z', by: 'owner', held: [], trouble: null }, asked: { by: 'Wren', at: '2026-05-01T08:00:00.000Z', note: '' } });
  go('create', 'note-inner', { title: 'Inner', space: 'space-notes', under: '' });
  go('create', 'note-leaf', { title: 'Leaf', space: 'space-notes', under: 'note-inner' });
  text('note-leaf', 'Green.');
  go('delete', 'post-one');
  go('create', 'post-two', { title: 'Two', slug: 'one', space: 'space-second' });
  expect(store.get('post', 'post-two')!.slug).toBe('one');
  store.restore('post-one', 'owner');
  // It does not go out by itself, whatever was planned.
  expect(store.get('post', 'post-one')).toMatchObject({ slug: 'one-2', space: 'space-second', due: null, asked: null, tags: ['tag-rain'] });

  go('delete', 'post-one');
  go('delete', 'post-two');
  go('delete', 'tag-rain', {}, 'tag');
  go('delete', 'space-second', {}, 'space');
  expect(names()).toEqual(['post-two', 'post-one']);
  store.restore('post-one', 'owner');
  expect(store.get('post', 'post-one')).toMatchObject({ slug: 'one-2', space: 'default', tags: [] });

  // The one it lay under is gone as well: at the top of its space.
  go('delete', 'note-leaf');
  go('delete', 'note-inner');
  store.restore('note-leaf', 'owner');
  expect(store.get('post', 'note-leaf')).toMatchObject({ space: 'space-notes', under: '' });
});

test('thirty days, and then it is gone with all there was of it', () => {
  const { store, go, names, tree, clock } = library();
  tree();
  go('delete', 'note-garden');
  clock.now += 29 * DAY;
  go('delete', 'note-other');
  expect(names()).toEqual(['note-other', 'note-garden']);
  clock.now += DAY;
  // At once, also where nobody has swept yet.
  expect(names()).toEqual(['note-other']);
  expect(store.restore('note-garden', 'owner')).toBe(false);
  let told = 0;
  store.onTrash(() => { told += 1; });
  store.sweep();
  store.sweep();
  expect(told).toBe(1);
  const left = (table: string, column: string) => store.db.query<{ one: string }, []>(`SELECT DISTINCT ${column} AS one FROM ${table}`).all().map(({ one }) => one);
  expect([left('trash', 'id'), left('body_updates', 'body'), left('bodies', 'body'), left('versions', 'body')]).toEqual([['note-other'], [], [], []]);
  expect(store.forget('note-other')).toBe(true);
  expect([names(), store.forget('note-other')]).toEqual([[], false]);
});

test('one with nothing in it is not kept, unless something lies under it', () => {
  const { store, go, text, names } = library();
  go('create', 'note-blank', { space: 'space-notes' });
  text('note-blank', '');
  go('delete', 'note-blank');
  expect(names()).toEqual([]);
  expect(store.db.query('SELECT 1 FROM body_updates').all()).toEqual([]);
  go('create', 'note-blank-2', { space: 'space-notes' });
  go('create', 'note-under', { title: 'Something', space: 'space-notes', under: 'note-blank-2' });
  go('delete', 'note-blank-2');
  expect(store.trash()).toMatchObject([{ id: 'note-blank-2', title: '', along: 1 }]);
});

test('a library that moved has its pictures at the new address, also in what was deleted', () => {
  const { store, go } = library();
  const picture = `/media/${'a'.repeat(32)}.png`;
  store.db.query('UPDATE about SET home = ?').run('https://old.example');
  go('create', 'post-seen', { title: 'Seen', shareImage: `https://old.example${picture}` });
  const doc = new Y.Doc();
  const image = new Y.XmlElement('image');
  image.setAttribute('src', `https://old.example${picture}`);
  doc.getXmlFragment('default').insert(0, [image]);
  store.write('post-seen', Y.encodeStateAsUpdate(doc), 'owner');
  go('delete', 'post-seen');
  moveIn(store, 'https://new.example');
  store.restore('post-seen', 'owner');
  expect(store.get('post', 'post-seen')!.shareImage).toBe(`https://new.example${picture}`);
  expect(store.doc('post-seen').getXmlFragment('default').toString()).toContain(`https://new.example${picture}`);
});

test('a cover from before the library moved can be taken back', () => {
  const { store, go } = library();
  const [first, second] = ['a', 'b'].map((letter) => `/media/${letter.repeat(32)}.png`);
  store.db.query('UPDATE about SET home = ?').run('https://old.example');
  go('create', 'post-cover', { title: 'Cover', shareImage: `https://old.example${first}` });
  go('update', 'post-cover', { shareImage: `https://old.example${second}` });
  moveIn(store, 'https://new.example');
  const covers = store.past('post-cover').map(({ was }) => (was as { shareImage?: string }).shareImage).filter(Boolean);
  // The move itself is no change that anybody made.
  expect(covers).toEqual([`https://new.example${first}`]);
});

test('what came to it while it lay there is made once, however often it is sent', () => {
  const { store, go } = library();
  go('create', 'post-tags', { title: 'Rain', tags: ['tag-wet-a'] });
  const put: Tx = { ...change('update', 'post-tags', { tags: ['tag-wet-a', 'tag-wet-b'] }), was: { tags: ['tag-wet-a'] } };
  go('delete', 'post-tags');
  expect(store.apply(put)).toEqual({ refused: 'gone' });
  expect(store.restore('post-tags', 'owner')).toBe(true);
  expect(store.get('post', 'post-tags')!.tags).toEqual(['tag-wet-a', 'tag-wet-b']);
  store.apply({ ...change('update', 'post-tags', { tags: ['tag-wet-a'] }), was: { tags: ['tag-wet-a', 'tag-wet-b'] } });
  // The line went down before the answer got there, so it comes again. By now its writer can be told that it is in there.
  expect(store.apply(put)).toMatchObject({ tx: put.id, by: 'owner', set: {}, made: { was: put.was, set: put.set } });
  expect(store.get('post', 'post-tags')!.tags).toEqual(['tag-wet-a']);
  // Its writer went on with it: only what is new in that counts.
  store.apply({ ...put, id: `${put.id}.1`, set: { tags: ['tag-wet-a', 'tag-wet-b', 'tag-wet-c'] } });
  expect(store.get('post', 'post-tags')!.tags).toEqual(['tag-wet-a', 'tag-wet-c']);
  // Gone for good, nothing is known of it any more.
  go('delete', 'post-tags');
  store.forget('post-tags');
  expect(store.db.query('SELECT * FROM late').all()).toEqual([]);
});

// --- For whoever is there --------------------------------------------------------------

const at = new Place();
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start(); });
const browsers: Browser[] = [];
const browser = (person?: ConstructorParameters<typeof Browser>[1]) => { const made = new Browser(at, person); browsers.push(made); return made; };
afterEach(() => { for (const made of browsers.splice(0)) for (const tab of [...made.tabs]) tab.kill(); });
afterAll(() => at.stop());

const call = async (method: string, path: string, body?: unknown, cookie = at.cookie) => {
  const url = new URL(`/api/${path}`, at.origin);
  if (url.origin !== at.origin || !url.pathname.startsWith('/api/')) throw new Error('Expected a local API path');
  const answer = await fetch(url, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: answer.status, data: await answer.json().catch(() => null) as Any };
};
async function agentWith(name: string, leave: Any = {}) {
  const { key, agent } = (await call('POST', 'agents', { name, may: 'publish', spaces: null, ...leave })).data;
  return async (tool: string, input: Any = {}) => {
    const { result, error } = await (await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: agent.id, method: 'tools/call', params: { name: tool, arguments: input } }) })).json() as Any;
    const said = error?.message ?? result.content[0].text;
    return error || result.isError ? { no: said } : JSON.parse(said);
  };
}
const begin = async (tab: Tab, title: string, set: Any = {}, first = 'first') => {
  const id = tab.sync.createPost({ title, ...set });
  write(await tab.text(id), first);
  await settled(tab);
  return id;
};
const titles = (tab: Tab) => tab.sync.trash.map(({ title }) => title);

test('it is seen, brought back and thrown out by those who could do that to it where it was', async () => {
  at.store.apply(change('create', 'space-shed', { name: 'Shed', kind: 'notes' }, 'space'));
  const mine = await browser().open();
  const id = await begin(mine, 'Rakes', { space: 'space-shed' });
  const secret = await begin(mine, 'Secret', { space: 'default' });
  const [writer, reader, neighbour] = [await at.invite({ may: 'write', spaces: ['space-shed'] }), await at.invite({ may: 'read', spaces: ['space-shed'] }), await at.invite({ may: 'publish', spaces: ['default'] })];
  const [theirs, looking, nextDoor] = [await browser(writer).open(), await browser(reader).open(), await browser(neighbour).open()];
  await until(() => theirs.sync.posts.length === 1);
  for (const post of [...mine.sync.posts]) mine.sync.remove('post', post.id);
  await until(() => titles(mine).length === 2 && titles(theirs).length === 1);
  await settled(mine, theirs, looking, nextDoor);
  expect(titles(mine).sort()).toEqual(['Rakes', 'Secret']);
  expect(titles(theirs)).toEqual(['Rakes']);
  expect([titles(looking), titles(nextDoor)]).toEqual([[], ['Secret']]);

  expect(mine.sync.trash.find(({ title }) => title === 'Secret')?.id).toBe(secret);
  expect((await call('POST', `trash/${secret}`, {}, writer.cookie)).status).toBe(404);
  for (const { cookie } of [reader, writer]) expect((await call('DELETE', `trash/${id}`, undefined, cookie)).status).toBe(403);
  expect((await call('POST', `trash/${id}`, {}, writer.cookie)).status).toBe(200);
  await until(() => looking.sync.posts.length === 1 && mine.sync.posts.length === 1);
  await until(() => titles(mine).length === 1);
  // Its text is there again without anybody having to load the page anew.
  await until(async () => (await looking.text(id)).getXmlFragment('default').toString().includes('first'));

  // Emptied, it is without what was theirs to delete, and nothing else.
  mine.sync.remove('post', id);
  await until(() => titles(mine).length === 2);
  expect((await call('DELETE', 'trash', undefined, neighbour.cookie)).status).toBe(200);
  await until(() => titles(mine).length === 1);
  expect(titles(mine)).toEqual(['Rakes']);
  expect((await call('POST', `trash/${secret}`, {})).status).toBe(404);
  expect((await call('DELETE', 'trash')).status).toBe(200);
  await until(() => !titles(mine).length && !titles(theirs).length);
});

test('two tabs that bring it back with what was written in it make each change once, in their order', async () => {
  const mine = browser();
  const [left, right] = [await mine.open(), await mine.open()];
  const other = await browser().open();
  const id = await begin(left, 'Rain', { tags: ['tag-wet-a'] });
  await until(() => right.sync.posts.length === 1 && other.sync.posts.length === 1);
  mine.goOffline();
  const of = (tab: Tab) => tab.sync.posts.find((post) => post.id === id);
  left.sync.update('post', id, { title: 'Rain again', tags: ['tag-wet-a', 'tag-wet-b'] });
  await until(() => of(right)?.tags.length === 2);
  right.sync.update('post', id, { tags: ['tag-wet-a'] });
  await until(() => of(left)?.tags.length === 1);
  other.sync.remove('post', id);
  await settled(other);
  mine.goOnline();
  await until(() => of(other)?.title === 'Rain again');
  await settled(left, right, other);
  expect(at.store.since(0).flatMap(({ record, op, set }: Any) => (record === id && op === 'update' && set.tags ? [set.tags] : []))).toEqual([['tag-wet-a', 'tag-wet-b'], ['tag-wet-a']]);
  for (const tab of [left, right, other]) expect(of(tab)).toMatchObject({ title: 'Rain again', tags: ['tag-wet-a'] });
  left.sync.remove('post', id);
  await settled(left);
  await call('DELETE', 'trash');
});

test('nothing of it is come across anywhere until then', async () => {
  const mine = await browser().open();
  const id = await begin(mine, 'Undertow', { slug: 'undertow', space: 'default' }, 'A word nobody else says: selkie.');
  const { data: { shared } } = await call('POST', `posts/${id}/share`, { open: true, remarks: true });
  const wren = await agentWith('Wren');
  const shown = async () => JSON.stringify([
    at.store.list('post'), await (await fetch(`${at.origin}/api/export/${id}`, { headers: { cookie: at.cookie } })).text(), (await call('GET', `versions/${id}`)).data,
    await wren('find', { words: 'selkie' }), await wren('read', { post: id }), shared ? (await fetch(`${at.origin}/api/note/${shared.key}`)).status : '',
  ]);
  expect(await shown()).toContain('selkie');
  mine.sync.remove('post', id);
  await settled(mine);
  await until(() => !at.store.get('post', id));
  expect(await shown()).not.toContain('selkie');
  const late = await browser().open();
  await settled(late);
  expect(late.sync.posts.map(({ title }) => title)).not.toContain('Undertow');
  expect(late.sync.revisions).not.toHaveProperty(id);
  expect((await late.text(id)).getXmlFragment('default').length).toBe(0);
  await call('DELETE', 'trash');
});

test('an agent deletes without a warning, finds what was deleted, and brings it back, but empties nothing', async () => {
  const wren = await agentWith('Wren two');
  const { id } = await wren('write', { title: 'Kelp', space: 'Shed', markdown: 'Long and brown.' });
  expect(await wren('delete', { post: 'Kelp' })).toEqual({ deleted: true, can_be_restored_for_days: 30 });
  const lost = await wren('read', { post: 'Kelp' });
  expect(lost.no).toContain('"Kelp" was deleted by Wren two. undo with deleted brings it back');
  expect(await wren('find', { in: 'trash', words: 'kelp' })).toEqual({ trash: [{ id, title: 'Kelp', space: 'Shed', deleted_by: 'Wren two', deleted_at: expect.any(String) }] });
  expect(await wren('find', { in: 'trash', words: 'moss' })).toEqual({ trash: [] });
  // One that is let into another space alone hears nothing of it.
  const heron = await agentWith('Heron', { spaces: ['default'] });
  expect(await heron('find', { in: 'trash' })).toEqual({ trash: [] });
  expect((await heron('undo', { deleted: id })).no).toContain('No "');
  expect((await heron('read', { post: 'Kelp' })).no).not.toContain('deleted');

  expect(await wren('undo', { deleted: 'Kelp' })).toMatchObject({ id, title: 'Kelp', space: 'Shed' });
  expect((await wren('read', { post: 'Kelp' })).markdown).toContain('Long and brown.');
  expect((await wren('undo', { deleted: 'Kelp' })).no).toContain('find in trash shows');

  // Two by one name.
  await wren('delete', { post: 'Kelp' });
  await wren('write', { title: 'Kelp', space: 'Shed', markdown: 'Another.' });
  await wren('delete', { post: 'Kelp' });
  expect((await wren('undo', { deleted: 'Kelp' })).no).toContain(id);
  expect(await wren('undo', { deleted: id })).toMatchObject({ id });
  await call('DELETE', 'trash');
});

test('an agent hears a comment once, also when its post was away in between', async () => {
  const wren = await agentWith('Wren three');
  const { id } = await wren('write', { title: 'Driftwood', space: 'Shed', markdown: 'Grey.' });
  at.store.apply(change('create', 'to-wren', { post: id, body: id, text: 'Is it?', asks: 'Wren three' }, 'remark'));
  expect((await wren('wait', { seconds: 1 })).threads).toHaveLength(1);
  at.store.apply(change('delete', id));
  at.store.restore(id, 'owner');
  expect(at.store.get('remark', 'to-wren')).toMatchObject({ text: 'Is it?', by: 'owner' });
  expect((await wren('wait', { seconds: 1 })).threads ?? []).toEqual([]);
});

// --- Written in meanwhile ----------------------------------------------------------------

test('somebody who wrote in it without knowing brings it back whole, with what they wrote', async () => {
  const [near, far] = [browser(), browser()];
  const [here, there] = [await near.open(), await far.open()];
  const id = await begin(here, 'Harbour', { space: 'space-shed', excerpt: 'Old.' });
  at.store.apply(change('create', 'said-there', { post: id, body: id, text: 'Boats?' }, 'remark'));
  await until(() => there.sync.posts.some((post) => post.id === id));
  await there.text(id);
  await settled(there);
  far.goOffline();
  await Bun.sleep(50);
  write(await there.text(id), 'Written on a boat.');
  there.sync.update('post', id, { title: 'Harbour at night' });
  // The other goes on, and then has had enough of it.
  here.sync.update('post', id, { excerpt: 'New.' });
  write(await here.text(id), 'Second.');
  await settled(here);
  here.sync.remove('post', id);
  await until(() => titles(here).includes('Harbour'));
  far.goOnline();
  await settled(there);
  await until(() => at.store.get('post', id)?.title === 'Harbour at night');
  await until(() => at.text(id).includes('Written on a boat.'));
  // Not as it was on that one screen, but as it was when it went.
  expect(at.text(id)).toContain('Second.');
  expect(at.store.get('post', id)).toMatchObject({ title: 'Harbour at night', excerpt: 'New.', space: 'space-shed' });
  expect(at.store.get('remark', 'said-there')).toMatchObject({ text: 'Boats?' });
  await until(() => !titles(here).length && here.sync.posts.some((post) => post.id === id));
  expect(at.store.trash()).toEqual([]);
});

test('a tab that let go of its text while it was deleted and brought back is told that all of it arrived', async () => {
  const place = await new Place().start();
  const tab = await new Browser(place).open();
  const post = tab.sync.createPost({ title: 'Fig' });
  const held = tab.sync.open(post);
  await held.ready;
  write(held.doc, 'first');
  await settled(tab);
  write(held.doc, 'second');
  // Sent, and before the server says so it tells of both.
  (tab.sync as Any).flush();
  held.release();
  place.store.apply(change('delete', post), 'owner');
  place.store.restore(post, 'owner');
  await until(() => place.store.get('post', post) && place.text(post).includes('second'), 'the words');
  await settled(tab);
  expect(tab.sync.posts.map(({ title }) => title)).toEqual(['Fig']);
  tab.kill();
  place.stop();
});

test('a tab that only looked at it does not bring it back', async () => {
  const [near, far] = [browser(), browser()];
  const [here, there] = [await near.open(), await far.open()];
  const id = await begin(here, 'Pier', { space: 'space-shed' });
  await until(() => there.sync.posts.some((post) => post.id === id));
  await there.text(id);
  await settled(there);
  far.goOffline();
  here.sync.remove('post', id);
  await until(() => titles(here).includes('Pier'));
  far.goOnline();
  await settled(there);
  await until(() => titles(there).includes('Pier'));
  expect(at.store.get('post', id)).toBeNull();
  expect(there.sync.posts.some((post) => post.id === id)).toBe(false);
});

test('what was written offline before it was deleted there comes back with it', async () => {
  const [near, far] = [browser(), browser()];
  const [here, there] = [await near.open(), await far.open()];
  const ids = [await begin(here, 'Dock', { space: 'space-shed' }), await begin(here, 'Quay', { space: 'space-shed' })];
  at.store.apply(change('update', ids[0]!, { langs: ['zh'] }));
  await until(() => there.sync.posts.some(({ langs }) => langs.includes('zh')));
  far.goOffline();
  const bodies = [ids[0]!, `${ids[0]!}:zh`, ids[1]!];
  for (const body of bodies) write(await there.text(body), `Late in ${body}.`);
  for (const id of ids) there.sync.remove('post', id);
  await Bun.sleep(50);
  // The other goes on in it meanwhile, and that stays too.
  write(await here.text(ids[1]!), 'On land.');
  await settled(here);
  far.goOnline();
  await until(() => titles(here).includes('Quay') && titles(here).includes('Dock'));
  await settled(there);
  expect(at.store.list('post').some(({ id }: { id: string }) => ids.includes(id))).toBe(false);
  for (const id of ids) at.store.restore(id, 'owner');
  for (const body of bodies) expect(at.text(body)).toContain(`Late in ${body}.`);
  expect(at.text(ids[1]!)).toContain('On land.');
  // On both screens as well, the one that had let go of them among them.
  for (const tab of [here, there]) for (const body of bodies) {
    const doc = await tab.text(body);
    await until(() => doc.getXmlFragment('default').toString().includes(`Late in ${body}.`));
  }
});

test('and where the two had changed the same place, neither is lost', async () => {
  const [near, far] = [browser(), browser()];
  const [here, there] = [await near.open(), await far.open()];
  const id = await begin(here, 'Weir', { space: 'space-shed' }, 'a line');
  const doc = await there.text(id);
  await until(() => words(doc) === 'a line');
  far.goOffline();
  line(doc, 0).insert(6, ' with a long thought in it');
  there.sync.remove('post', id);
  await Bun.sleep(50);
  // The paragraph is another one here by then.
  const now = await here.text(id);
  now.transact(() => { now.getXmlFragment('default').delete(0, 1); write(now, 'a heading'); });
  await settled(here);
  far.goOnline();
  await until(() => titles(here).includes('Weir'));
  await settled(there);
  at.store.restore(id, 'owner');
  const kept = at.store.versions(id).map((version: { id: number }) => words(at.store.docFrom(at.store.version(version.id).state)));
  const beside = at.store.list('remark').filter(({ post }: { post: string }) => post === id).map(({ edit }: Any) => JSON.stringify(edit));
  expect([at.text(id), ...kept, ...beside].join('\n')).toContain('with a long thought in it');
  expect(at.text(id)).toContain('a heading');
});
