import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FACE_PAIRS, newFaces } from '@bunizao/blocks/face';
import * as Y from 'yjs';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { Auth } from '#core/server/auth.ts';
import { Store } from '#core/server/store.ts';
import { looksIn, People, Sight } from '#core/server/people.ts';
import { drawnIn, lookOf } from '#core/shared/face/address.ts';
import { isPerson, MAIN, NEW_REMARK, OWNER } from '#core/shared/model.ts';
import { RealSocket } from './fakes.ts';
import { BLOCKS, BODY, readBody, writeBody, type FromServer, type SyncAction, type Tx } from '#core/shared/protocol.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-people-'));
writeFileSync(join(folder, 'config.json'), '{}');
copyFileSync(join(import.meta.dir, '../index.html'), join(folder, 'index.html'));
const port = 4797;
const origin = `http://localhost:${port}`;
const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(() => { void server.stop(true); });

const { store } = app;
const people = new People(store, app.auth);
const as = (cookie: string) => async (method: string, path: string, body?: unknown) => {
  const response = await fetch(`${origin}/api/${path}`, { method, headers: { cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, data: await response.json().catch(() => null) as any };
};
const enter = async (link: string) => {
  const answer = await fetch(`${origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code: link.split('#')[1] }) });
  return answer.status === 200 ? answer.headers.get('set-cookie')!.split(';')[0]! : null;
};
const owner = as((await enter(app.auth.makeLink()))!);
await owner('POST', 'account', { name: '林一', email: 'lin@example.com' });

store.add('space', 'space-shared', { name: '一起写', icon: '', kind: 'notes', order: 1, address: '', translation: '', draft: '', draws: [] }, 'owner');
store.add('space', 'space-secret', { name: '日记', icon: '', kind: 'notes', order: 2, address: '', translation: '', draft: '', draws: [] }, 'owner');
const tx = (model: Tx['model'], op: Tx['op'], record: string, set: Record<string, unknown> = {}): Tx => ({ id: crypto.randomUUID(), model, op, record, set, at: new Date().toISOString() });
const make = (id: string, space: string) => { store.apply(tx('post', 'create', id, { space, title: id })); store.add('remark', `about-${id}`, { ...NEW_REMARK, post: id, body: id, text: '好' }, 'owner'); };
make('post-shared', 'space-shared');
make('post-secret', 'space-secret');
make('post-site-1', MAIN);

const invite = async (email: string, leave: object) => {
  const { status, data } = await owner('POST', 'people', { email, ...leave });
  expect(status).toBe(201);
  return { id: data.person.id as string, link: data.link as string };
};

test('somebody is let in by a link that is good once, and says who they are', async () => {
  for (const [email, error] of [['', 'email'], ['nobody', 'email'], ['Lin@example.com', 'taken']]) expect(await owner('POST', 'people', { email })).toEqual({ status: 400, data: { error } });
  expect((await owner('POST', 'people', { email: 'a@example.com', spaces: ['space-nowhere'] })).data).toEqual({ error: 'leave' });
  const { id, link } = await invite(' Mei@Example.com', { may: 'write', spaces: ['space-shared'] });
  expect(isPerson(id)).toBe(true);
  expect((await owner('GET', 'people')).data.people).toMatchObject([{ id, name: '', email: 'mei@example.com', may: 'write', spaces: ['space-shared'], waits: expect.any(Number) }]);
  // Another link takes the place of the first.
  const { data: { link: second } } = await owner('POST', `people/${id}/link`);
  expect(await enter(link)).toBeNull();
  const cookie = (await enter(second))!;
  expect(await enter(second)).toBeNull();
  const mei = as(cookie);
  expect((await mei('GET', 'me')).data).toMatchObject({ in: true, owner: false, ways: 0, may: 'write', spaces: ['space-shared'], person: { id, name: '', email: 'mei@example.com' } });
  expect((await mei('POST', 'account', { site: '别的名字', name: '小梅', email: 'mei@example.com' })).data.person.name).toBe('小梅');
  expect(store.settings.name).not.toBe('别的名字');
  expect(await mei('POST', 'account/password', { password: '一二三四五六七八' })).toMatchObject({ status: 200 });
  expect((await owner('GET', 'me')).data).toMatchObject({ person: { password: false }, people: { owner: '林一', [id]: '小梅' } });
  expect((await owner('GET', 'people')).data.people[0]).toMatchObject({ name: '小梅', waits: null });

  // Their own devices, and nobody else's.
  const mine = (await mei('GET', 'devices')).data.devices;
  expect(mine).toHaveLength(1);
  const [theirs] = (await owner('GET', 'devices')).data.devices;
  await mei('DELETE', `devices/${theirs.id}`);
  expect((await owner('GET', 'me')).data.in).toBe(true);

  // Every way in ends at once. What they wrote keeps their name.
  await owner('DELETE', `people/${id}`);
  expect((await mei('GET', 'me')).data).toMatchObject({ in: false });
  expect((await mei('GET', 'devices')).status).toBe(401);
  expect(await as('')('POST', 'login/password', { email: 'mei@example.com', password: '一二三四五六七八' })).toMatchObject({ status: 401 });
  expect((await owner('GET', 'me')).data.people[id]).toBe('小梅');
  await invite('mei@example.com', {});
  expect(await owner('DELETE', 'people/owner')).toMatchObject({ status: 404 });
});

test('nothing outside their spaces or above their level answers', async () => {
  const enterAs = async (email: string, leave: object) => as((await enter((await invite(email, leave)).link))!);
  const writer = await enterAs('writer@example.com', { may: 'write', spaces: ['space-shared'] });
  const reader = await enterAs('reader@example.com', { may: 'read' });
  const editor = await enterAs('editor@example.com', { may: 'publish', spaces: ['space-shared'] });
  const second = await enterAs('second@example.com', { may: 'publish' });

  for (const one of [writer, reader, editor, second]) {
    for (const path of ['people', 'agents']) expect((await one('GET', path)).status).toBe(403);
    expect((await one('POST', 'people', { email: 'more@example.com' })).status).toBe(403);
    expect((await one('POST', 'oauth/allow', {})).status).toBe(403);
  }
  for (const path of ['sites', 'storage']) {
    for (const one of [writer, reader, editor]) expect((await one('GET', path)).status).toBe(403);
    expect((await second('GET', path)).status).toBe(200);
  }
  for (const path of ['versions/post-secret', 'export/post-secret', 'posts/post-secret/parts']) {
    expect((await writer('GET', path)).status).toBe(404);
    expect((await reader('GET', path)).status).toBe(200);
  }
  for (const what of ['publish', 'draft', 'share', 'unpublish', 'put-back', 'adopt', 'keep', 'take-back', 'dismiss', 'without']) {
    expect((await editor('POST', `posts/post-secret/${what}`, {})).status).toBe(404);
    expect((await reader('POST', `posts/post-secret/${what}`, {})).status).toBe(what === 'without' ? 200 : 403);
  }
  expect((await writer('POST', 'posts/post-shared/share', { open: true })).status).toBe(403);
  expect((await editor('POST', 'posts/post-shared/share', { open: true })).status).toBe(200);
  expect((await reader('POST', 'ask', { question: '?' })).status).toBe(403);
  expect((await fetch(`${origin}/api/me`, { headers: { cookie: '' } }).then((answer) => answer.json()) as { people?: object }).people).toBeUndefined();
});

test('only the owner points the server at what is inside their network', async () => {
  const second = as((await enter((await invite('inside@example.com', { may: 'publish' })).link))!);
  const site = `sites/${MAIN}`;
  for (const inside of ['http://127.0.0.1:9/x', 'http://169.254.169.254/latest', 'http://nas/x', 'http://10.0.0.2/x', 'http://[::1]/x']) {
    expect(await second('POST', `${site}/notices`, { url: inside })).toEqual({ status: 400, data: { error: 'inside' } });
    expect(await second('PATCH', site, { hook: inside })).toEqual({ status: 400, data: { error: 'inside' } });
    expect((await second('PUT', `${site}/outlet`, { address: inside, key: 'k' })).data).toMatchObject({ field: 'address' });
    expect(await second('PUT', 'storage', { endpoint: inside, bucket: 'b', key: 'k', secret: 's' })).toEqual({ status: 400, data: { field: 'endpoint' } });
  }
  expect((await owner('PATCH', site, { hook: 'http://127.0.0.1:9/x' })).status).toBe(200);
  expect((await second('PATCH', site, { hook: '' })).status).toBe(200);
  expect((await second('POST', `${site}/notices`, { url: 'https://93.184.216.34/x' })).status).toBe(201);
});

test('a change is looked at before it is written', () => {
  const member = (level: 'read' | 'suggest' | 'write' | 'publish', spaces: string[] | null = ['space-shared']) => ({ id: 'p_00000000-0000-4000-8000-000000000000', may: level, without: [], spaces, places: {}, agents: false });
  const ask = (level: Parameters<typeof member>[0], ...what: Parameters<typeof tx>) => people.trouble(member(level), tx(...what));
  expect(people.trouble({ id: OWNER, may: 'publish', without: [], spaces: null, places: {}, agents: true }, tx('settings', 'update', 'settings', { name: 'x' }))).toBeNull();
  expect(ask('write', 'post', 'update', 'post-shared', { title: 'x' })).toBeNull();
  expect(ask('suggest', 'post', 'update', 'post-shared', { title: 'x' })).toBe('may');
  expect(ask('publish', 'post', 'update', 'post-secret', { title: 'x' })).toBe('gone');
  // Neither taken out of their sight nor put where they cannot see.
  expect(ask('publish', 'post', 'update', 'post-shared', { space: 'space-secret' })).toBe('space');
  expect(ask('publish', 'post', 'create', 'post-new-1', {})).toBe('space');
  expect(ask('write', 'post', 'create', 'post-new-1', { space: 'space-shared' })).toBeNull();
  expect(ask('write', 'post', 'delete', 'post-shared')).toBe('may');
  expect(ask('publish', 'post', 'delete', 'post-shared')).toBeNull();
  // Readers have the picture of a tag at once, and its name only when a post goes out.
  expect(ask('write', 'tag', 'create', 'tag-new', { name: 'x' })).toBeNull();
  expect(ask('write', 'tag', 'create', 'tag-new', { name: 'x', image: 'https://example.com/x.jpg' })).toBe('may');
  expect(ask('publish', 'tag', 'create', 'tag-new', { name: 'x', image: 'https://example.com/x.jpg' })).toBeNull();
  expect(ask('suggest', 'remark', 'create', 'remark-new', { post: 'post-shared' })).toBeNull();
  expect(ask('read', 'remark', 'create', 'remark-new', { post: 'post-shared' })).toBe('may');
  expect(ask('publish', 'remark', 'create', 'remark-new', { post: 'post-secret' })).toBe('gone');
  expect(ask('publish', 'remark', 'update', 'about-post-secret', { text: 'x' })).toBe('gone');
  for (const [model, record] of [['settings', 'settings'], ['space', 'space-shared'], ['block', 'block-one']] as const) expect(ask('publish', model, 'update', record, { name: 'x' })).toBe('may');
  expect(people.trouble(member('publish', null), tx('space', 'update', 'space-shared', { name: 'x' }))).toBeNull();
  expect(people.writes(member('write'), 'post-shared:en')).toBe(true);
  expect(people.writes(member('write'), 'post-secret')).toBe(false);
  expect(people.writes(member('suggest'), 'post-shared')).toBe(false);
});

test('they are told of their own spaces and nothing of the others', () => {
  const sight = new Sight(store, { id: 'p_00000000-0000-4000-8000-000000000000', spaces: ['space-shared'], places: {}, agents: true });
  const told = JSON.stringify(sight.records());
  expect(told).toContain('post-shared');
  expect(told).toContain('about-post-shared');
  for (const word of ['post-secret', 'space-secret', '日记', 'post-site-1']) expect(told).not.toContain(word);
  store.write('post-secret', new Uint8Array([0, 0]));
  store.write('post-shared', new Uint8Array([0, 0]));
  expect(Object.keys(JSON.parse(sight.revisions()) as object)).toEqual(['post-shared']);
  expect(sight.agents([{ name: 'A', spaces: ['space-secret'], listens: true }, { name: 'B', spaces: ['space-secret', 'space-shared'], listens: true }])).toEqual([{ name: 'B', spaces: ['space-shared'], listens: true }]);

  const heard: SyncAction[] = [];
  store.onActions((actions) => heard.push(...sight.actions(actions)));
  const last = () => heard.splice(0);
  // What somebody sent before it was brought together with the rest is theirs.
  expect(store.apply({ ...tx('post', 'update', 'post-shared', { title: 'Two' }), was: { title: 'Half a word' } })).toMatchObject({ made: { was: { title: 'Half a word' }, set: { title: 'Two' } } });
  expect(last().at(-1)).toMatchObject({ record: 'post-shared', op: 'update', set: { title: 'Two' } });
  expect(JSON.stringify(sight.actions(store.since(store.last() - 1)))).not.toContain('Half');
  store.apply(tx('post', 'update', 'post-secret', { title: '看不见' }));
  store.apply(tx('remark', 'update', 'about-post-secret', { text: '看不见' }));
  expect(last()).toEqual([]);
  // Brought in, it is there from its first word on, in numbers a browser takes one after another.
  store.apply(tx('post', 'update', 'post-secret', { space: 'space-shared' }));
  const came = last();
  expect(came.map(({ model, op }) => [model, op])).toEqual([['remark', 'create'], ['post', 'create']]);
  expect(came.at(-1)).toMatchObject({ sync: store.last(), set: { title: '看不见', space: 'space-shared' } });
  expect(came[0]!.sync).toBeGreaterThan(store.last() - 1);
  expect(came[0]!.sync).toBeLessThan(came[1]!.sync);
  store.apply(tx('post', 'update', 'post-secret', { space: 'space-secret' }));
  const went = last();
  expect(went.map(({ model, record, op, set }) => [model, record, op, set])).toEqual([['remark', 'about-post-secret', 'delete', {}], ['post', 'post-secret', 'delete', {}]]);
  expect(JSON.stringify(went)).not.toContain('space-secret');
});

const until = async <T>(read: () => T | undefined | null | false): Promise<T> => {
  for (const end = Date.now() + 2000; ;) {
    const value = read();
    if (value) return value;
    if (Date.now() > end) throw new Error('waited too long');
    await Bun.sleep(5);
  }
};
async function line(cookie: string, sync = 0) {
  const heard: FromServer[] = [];
  const frames: ReturnType<typeof readBody>[] = [];
  const socket = new RealSocket(`${origin.replace('http', 'ws')}/sync`, { headers: { cookie } } as never);
  socket.binaryType = 'arraybuffer';
  socket.onmessage = ({ data }) => { if (typeof data === 'string') heard.push(JSON.parse(data)); else frames.push(readBody(new Uint8Array(data as ArrayBuffer))); };
  let closed = 0;
  socket.onclose = ({ code }) => { closed = code; };
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.send(JSON.stringify({ type: 'hello', sync, db: sync ? store.id : '', run: sync ? store.run : undefined, blocks: BLOCKS }));
  const first = await until(() => heard.find(({ type }) => type === 'all' || type === 'since'));
  return { socket, heard, frames, first, send: (what: Tx) => socket.send(JSON.stringify({ type: 'tx', tx: what })), get closed() { return closed; } };
}
const letters = (word: string) => { const doc = new Y.Doc(); doc.getXmlFragment('default').insert(0, [new Y.XmlText(word)]); return Y.encodeStateAsUpdate(doc); };

test('over the socket a person hears, reads and changes only what is theirs', async () => {
  const { id, link } = await invite('socket@example.com', { may: 'write', spaces: ['space-shared'] });
  const cookie = (await enter(link))!;
  await as(cookie)('POST', 'account', { name: '阿光', email: 'socket@example.com' });
  const theirs = await line(cookie);
  expect(theirs.heard[0]).toMatchObject({ type: 'you', you: { id, may: 'write', spaces: ['space-shared'], people: { [id]: '阿光' } } });
  expect(theirs.first.type).toBe('all');
  const said = JSON.stringify(theirs.heard);
  expect(said).toContain('post-shared');
  for (const word of ['post-secret', 'space-secret', 'post-site-1', '日记', 'example.com']) expect(said).not.toContain(word);

  // A text of another space is answered as one that never was, and takes nothing.
  const secret = letters('不能写');
  store.write('post-secret', letters('只有我'));
  theirs.socket.send(writeBody({ kind: BODY.ask, body: 'post-secret', data: new Uint8Array() }));
  theirs.socket.send(writeBody({ kind: BODY.ask, body: 'post-nowhere', data: new Uint8Array() }));
  const [hidden, nowhere] = await until(() => theirs.frames.length >= 2 && theirs.frames.splice(0));
  expect({ ...hidden, body: '' }).toEqual({ ...nowhere!, body: '' });
  const before = store.revisions()['post-secret'];
  theirs.socket.send(writeBody({ kind: BODY.update, body: 'post-secret', number: 1, data: secret }));
  expect(await until(() => theirs.frames.shift())).toMatchObject({ kind: BODY.ack, body: 'post-secret', rev: 0 });
  expect(store.revisions()['post-secret']).toBe(before!);
  store.write('post-shared', letters('一起'));
  expect(await until(() => theirs.frames.shift())).toMatchObject({ kind: BODY.update, body: 'post-shared', by: 'owner' });

  // What they write goes by their name.
  theirs.socket.send(writeBody({ kind: BODY.update, body: 'post-shared', number: 1, data: letters('我也写') }));
  expect(await until(() => theirs.frames.shift())).toMatchObject({ kind: BODY.ack, body: 'post-shared' });
  expect(store.versions('post-shared')[0]!.before).toBe(id);
  const made = tx('post', 'create', 'post-theirs', { space: 'space-shared', title: '光' });
  theirs.send(made);
  await until(() => theirs.heard.some((message) => message.type === 'sync' && message.actions.some((action) => action.tx === made.id)));
  expect(store.get('post', 'post-theirs')!.madeBy).toBe(id);
  const bad = tx('post', 'update', 'post-secret', { title: 'x' });
  theirs.send(bad);
  expect(await until(() => theirs.heard.find((message) => message.type === 'refused'))).toEqual({ type: 'refused', tx: bad.id, reason: 'gone' });

  const invalid = tx('post', 'unknown' as Tx['op'], 'post-theirs', { title: 'x' });
  const beforeInvalid = store.last();
  expect(people.trouble(people.member(id)!, invalid)).toBe('op');
  theirs.send(invalid);
  expect(await until(() => theirs.heard.find((message) => message.type === 'refused' && message.tx === invalid.id))).toEqual({ type: 'refused', tx: invalid.id, reason: 'op' });
  expect(store.apply(invalid)).toEqual({ refused: 'op' });
  expect(store.get('post', 'post-theirs')!.title).toBe('光');
  expect(store.last()).toBe(beforeInvalid);

  // Deleted things they never knew of are not spoken of either.
  store.apply(tx('post', 'create', 'post-passing', { space: 'space-secret' }));
  store.apply(tx('post', 'delete', 'post-passing'));
  store.apply(tx('post', 'delete', 'post-theirs'));
  await until(() => theirs.heard.some((message) => JSON.stringify(message).includes('"delete"')));
  expect(JSON.stringify(theirs.heard)).not.toContain('post-passing');

  // With less to do they are cut off, and come back to that.
  const [last, had] = [store.last(), theirs.heard.length];
  expect(had).toBeGreaterThan(0);
  await owner('PATCH', `people/${id}`, { may: 'read' });
  await until(() => theirs.closed);
  expect(theirs.closed).toBe(4409);
  const again = await line(cookie, last);
  expect(again.first.type).toBe('since');
  again.socket.send(writeBody({ kind: BODY.update, body: 'post-shared', number: 1, data: letters('还想写') }));
  expect(await until(() => again.heard.find((message) => message.type === 'barred'))).toEqual({ type: 'barred', body: 'post-shared' });
  // Let into other spaces, what they had is not theirs any more.
  await owner('PATCH', `people/${id}`, { spaces: ['space-secret'] });
  await until(() => again.closed);
  const third = await line(cookie, store.last());
  expect(third.first.type).toBe('all');
  expect(JSON.stringify(third.first)).toContain('日记');
  expect(JSON.stringify(third.first)).not.toContain('post-shared');
  await owner('DELETE', `people/${id}`);
  await until(() => third.closed);
  expect(third.closed).toBe(4401);
  await expect(line(cookie)).rejects.toBeDefined();
});

test('who has a post open is told to those who may see it, and to nobody else', async () => {
  const come = async (email: string, spaces: string[]) => {
    const { id, link } = await invite(email, { may: 'write', spaces });
    return { id, ...await line((await enter(link))!) };
  };
  const [one, two, far] = [await come('one@example.com', ['space-shared']), await come('two@example.com', ['space-shared']), await come('far@example.com', ['space-secret'])];
  const here = (who: typeof one) => who.heard.filter((message) => message.type === 'here');
  const say = (who: typeof one, what: object) => who.socket.send(JSON.stringify({ type: 'here', ...what }));
  say(one, { body: 'post-shared', caret: ['a', 'b'] });
  // A post they may not see is not a place to be, and a caret is two short strings.
  say(far, { body: 'post-shared' });
  say(two, { body: 'post-shared', caret: ['x'.repeat(500), 'y'] });
  expect(await until(() => here(one)[0])).toEqual({ type: 'here', line: expect.any(String) as never, by: two.id, body: 'post-shared' });
  // Whoever comes later is told of those who are there, and from then on where in it they are.
  const heard = await until(() => here(two)[0]) as FromServer & { line: string };
  expect(heard).toEqual({ type: 'here', line: expect.any(String) as never, by: one.id, body: 'post-shared', caret: ['a', 'b'] });
  say(one, { body: 'post-shared', caret: ['b', 'c'] });
  expect(await until(() => here(two)[1]) as object).toEqual({ ...heard, caret: ['b', 'c'] });
  // On a board of it: the pointer and what is held, and no more of it than fits.
  say(one, { body: 'post-shared', caret: ['b', 'c'], board: { id: 'plan', at: [40, -8], picked: ['a', 7, 'x'.repeat(100), 'constructor', '__proto__', 'b'], more: 'not this' } });
  const { caret: _, ...there } = heard as Extract<FromServer, { type: 'here' }> & { line: string };
  expect(await until(() => here(two)[2]) as object).toEqual({ ...there, board: { id: 'plan', at: [40, -8], picked: ['a', 'b'] } });
  say(one, { body: 'post-shared', board: { id: 'plan', at: [1e9, 0], picked: Array.from({ length: 500 }, (_one, at) => `thing-${at}`) } });
  const some = await until(() => here(two)[3]) as unknown as { board: { at?: unknown; picked: string[] } };
  expect([some.board.at, some.board.picked[0], JSON.stringify(some.board.picked).length < 1100]).toEqual([undefined, 'thing-0', true]);
  say(one, { body: 'post-shared', board: { id: '<not an id>' } });
  expect(await until(() => here(two)[4]) as object).toEqual(there);
  say(one, { body: 'post-shared', caret: ['b', 'c'] });
  await until(() => here(two)[5]);
  // Somebody who goes elsewhere hears no more of it, and neither side thinks the other is still there.
  const late = await come('late@example.com', ['space-shared']);
  say(late, { body: 'post-shared' });
  await until(() => here(late).length === 2);
  await until(() => here(two).length === 7);
  say(late, { body: null });
  const gone = await until(() => here(late).length === 4 && here(late).slice(2)) as unknown as { body: string | null }[];
  expect(gone.map(({ body }) => body)).toEqual([null, null]);
  expect(await until(() => here(two)[7])).toMatchObject({ by: late.id, body: null });
  one.socket.close();
  expect(await until(() => here(two)[8])).toEqual({ type: 'here', line: heard.line, by: one.id, body: null });
  expect([here(far).length, here(late).length]).toEqual([0, 4]);
  for (const { socket } of [two, far, late]) socket.close();
});

/** An agent let in to do everything. */
const agent = async (name: string) => {
  const { data: { key } } = await owner('POST', 'agents', { name, may: 'publish' });
  return async (tool: string, args: object = {}) => {
    const response = await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) });
    const [{ text }] = (await response.json() as any).result.content;
    try { return JSON.parse(text); } catch { return text; }
  };
};

test('an agent hears a person by name, with how far their word goes', async () => {
  const call = await agent('Helper');
  const { id, link } = await invite('asks@example.com', { may: 'write', spaces: ['space-shared'] });
  const cookie = (await enter(link))!;
  await as(cookie)('POST', 'account', { name: '小满', email: 'asks@example.com' });
  store.apply(tx('post', 'create', 'post-asks', { space: 'space-shared', title: '问' }));
  const said = { post: 'post-asks', body: 'post-asks', text: '帮我改短', asks: 'Helper' };
  const theirs = await line(cookie);
  theirs.send(tx('remark', 'create', 'asked-by-person', said));
  // The agent sees more than they do, and could tell them of it. The owner says whether that is all right.
  await new Promise((done) => { setTimeout(done, 50); });
  expect(store.get('remark', 'asked-by-person')).toBeNull();
  await owner('PATCH', `people/${id}`, { agents: true });
  const again = await line(cookie);
  again.send(tx('remark', 'create', 'asked-by-person', said));
  await until(() => store.get('remark', 'asked-by-person'));
  const mine = (await call('list_comments', { for_me: true })).threads;
  expect(mine).toMatchObject([{ comment: 'asked-by-person', by: 'person', name: '小满', may: ['suggest', 'write'], for: 'Helper', text: '帮我改短' }]);
  expect(JSON.stringify(mine)).not.toContain(id);
  // Whoever may only comment does not write through an agent either.
  await owner('PATCH', `people/${id}`, { may: 'suggest' });
  expect((await call('list_comments', { for_me: true })).threads).toEqual([]);
  const now = people.member(id)!;
  expect(people.trouble(now, tx('remark', 'create', 'asked-again', said) as Tx)).toBe('may');
  expect(people.trouble(now, tx('remark', 'create', 'just-said', { ...said, asks: null }) as Tx)).toBeNull();
});

test('something is put to one person by name, by a person or an agent', async () => {
  const call = await agent('Asker');
  store.apply(tx('post', 'create', 'post-named', { space: 'space-secret', title: '点名' }));
  const come = async (name: string, may: string) => { const { data } = await owner('POST', 'places/post-named/people', { who: name, may }); return { id: data.person.id as string, cookie: (await enter(data.link))! }; };
  const [mei, lan, reader] = [await come('阿梅', 'suggest'), await come('阿兰', 'write'), await come('只读的', 'read')];
  // Those who only read could not answer.
  const { data: { people: beside } } = await as(mei.cookie)('GET', 'posts/post-named/beside');
  expect(beside[0]).toBe(OWNER);
  expect([mei, lan, reader].map(({ id }) => beside.includes(id))).toEqual([true, true, false]);
  expect((await as(reader.cookie)('GET', 'posts/post-secret/beside')).status).toBe(404);
  // It takes no more than a comment does, while an agent is asked by whoever may write.
  const said = { post: 'post-named', body: 'post-named', text: '你看呢' };
  expect(people.trouble(people.member(mei.id)!, tx('remark', 'create', 'to-lan', { ...said, asks: lan.id }) as Tx)).toBeNull();
  expect(people.trouble(people.member(mei.id)!, tx('remark', 'create', 'to-agent', { ...said, asks: 'Asker' }) as Tx)).toBe('may');
  expect(people.trouble(people.member(reader.id)!, tx('remark', 'create', 'to-mei', { ...said, asks: mei.id }) as Tx)).toBe('may');

  const { comment } = await call('add_comment', { post: 'post-named', text: '这个词是你们那边的说法吗？', for: ' 阿梅 ' });
  expect(store.get('remark', comment)).toMatchObject({ by: 'Asker', asks: mei.id });
  store.add('remark', 'mei-answers', { ...NEW_REMARK, ...said, parent: comment, text: '是的', asks: OWNER, by: mei.id }, mei.id);
  const { threads } = await call('list_comments', { post: 'post-named' });
  expect(threads).toMatchObject([{ comment, for: '阿梅', replies: [{ by: 'person', name: '阿梅', for: 'owner', text: '是的' }] }]);
  expect(JSON.stringify(threads)).not.toContain(mei.id);
  // With the verbs, on an answer and with a suggestion too.
  expect(store.get('remark', (await call('comment', { to: comment, text: '谢谢', for: 'owner' })).comment)).toMatchObject({ parent: comment, asks: OWNER });
  for (const name of ['只读的', '阿檐']) expect(await call('comment', { post: 'post-named', text: '在吗', for: name })).toMatch(new RegExp(`"${name}"\\. There is owner, .*阿梅, 阿兰\\.`, 'u'));
});

test('two who write at once are one version each, an agent in between makes more', () => {
  store.apply(tx('post', 'create', 'post-turns', { space: 'space-shared' }));
  const other = 'p_00000000-0000-4000-8000-000000000001';
  for (let turn = 0; turn < 6; turn += 1) store.write('post-turns', letters(String(turn)), turn % 2 ? other : 'owner');
  expect(store.versions('post-turns').map(({ before }) => before)).toEqual(['owner', other]);
  store.write('post-turns', letters('a'), 'Agent');
  store.write('post-turns', letters('b'), 'owner');
  expect(store.versions('post-turns').map(({ before }) => before)).toEqual(['owner', 'Agent', 'owner', other]);
});

test('everybody has a face from the start, and can choose another', async () => {
  const { id, link } = await invite('face@example.com', { may: 'read' });
  const them = as((await enter(link))!);
  const { person, faces } = (await them('GET', 'me')).data;
  expect(drawnIn(person.avatar)).toBeNumber();
  expect(faces[id]).toBe(person.avatar);
  // Nobody starts in the colours of somebody else, while there are colours left.
  const [last, ...taken] = newFaces(FACE_PAIRS);
  expect(newFaces(1, taken)[0]! % FACE_PAIRS).toBe(last! % FACE_PAIRS);
  const said = { name: '圆圆', email: 'face@example.com' };
  expect((await them('POST', 'account', { ...said, avatar: '/face/7.svg' })).data.person.avatar).toBe('/face/7.svg');
  // What is no face, or none given, leaves the one there is.
  for (const avatar of [undefined, 7, '', '/face/-1.svg', '/face/4294967296.svg', '/api/me', 'javascript:alert(1)', '//x.example']) expect((await them('POST', 'account', { ...said, avatar })).data.person.avatar).toBe('/face/7.svg');
  // A picture of their own, though they may only read.
  const cookie = (await enter((await owner('POST', `people/${id}/link`)).data.link))!;
  const send = (type: string) => fetch(`${origin}/api/account/picture`, { method: 'POST', headers: { cookie, 'content-type': type }, body: 'GIF89a' });
  expect((await send('video/mp4')).status).toBe(415);
  const { url } = await (await send('image/gif')).json() as { url: string };
  expect((await them('POST', 'account', { ...said, avatar: url })).data.person.avatar).toBe(url);
  expect((await owner('GET', 'me')).data.faces[id]).toBe(url);
  const drawn = await fetch(`${origin}/face/7.svg`);
  expect([drawn.status, drawn.headers.get('content-type')]).toEqual([200, 'image/svg+xml']);
  expect((await fetch(`${origin}/face/x.svg`)).status).toBe(404);
});

test('an author who signs in here has the face of that person, one who does not has their own', () => {
  const [ann, bo] = [{ id: 'author-ann', name: 'Ann', url: '', bio: '', avatar: '', person: OWNER }, { id: 'author-bo', name: 'Bo', url: '', bio: '', avatar: '' }];
  const { authors } = store.settings;
  store.set('settings', 'settings', { authors: [ann, bo] }, OWNER);
  store.apply(tx('post', 'create', 'post-by-two', { space: 'space-shared', authors: ['author-ann', 'author-bo'] }));
  const looks = () => app.releases.compose(store.get('post', 'post-by-two')!, 'r').authors.map(({ avatar }) => avatar.replace(origin, ''));
  app.auth.setLook(OWNER, '/face/11.svg');
  expect(looks()).toEqual(['/face/11.svg', lookOf('author-bo')]);
  app.auth.setLook(OWNER, '/face/12.svg');
  expect(looks()[0]).toBe('/face/12.svg');
  store.set('settings', 'settings', { authors }, OWNER);
});

test('an agent changes the face of the owner and of an author from elsewhere, not of somebody who signs in', async () => {
  const call = await agent('Painter');
  const { id } = await invite('drawn@example.com', { may: 'write' });
  const { authors } = store.settings;
  const of = (name: string, person?: string) => ({ id: `author-${name}`, name, url: '', bio: '', avatar: '', ...(person ? { person } : {}) });
  store.set('settings', 'settings', { authors: [of('me', OWNER), of('them', id), of('other')] }, OWNER);
  const { authors: read } = await call('get_settings');
  expect(JSON.stringify(read)).not.toContain(id);
  expect(read[2].avatar).toBe(lookOf('author-other'));
  // Given back as it was read, it changes nothing.
  await call('set_settings', { authors: read });
  expect(store.settings.authors).toEqual([of('me', OWNER), of('them', id), of('other')]);
  const dressed = (at: number, avatar: string) => read.map((author: object, index: number) => (index === at ? { ...author, avatar } : author));
  await call('set_settings', { authors: dressed(0, '/face/21.svg') });
  expect(app.auth.person(OWNER)!.avatar).toBe('/face/21.svg');
  read[0].avatar = '/face/21.svg';
  expect(await call('set_settings', { authors: dressed(1, '/face/22.svg') })).toContain('chooses their own face');
  await call('set_settings', { authors: dressed(2, '/face/23.svg') });
  expect((await call('get_settings')).authors.map(({ avatar }: { avatar: string }) => avatar)).toEqual(['/face/21.svg', looksIn(store.db)[id]!, '/face/23.svg']);
  store.set('settings', 'settings', { authors }, OWNER);
});

test('a library from before has every face it showed', () => {
  const db = openDatabase(':memory:');
  const old = new Store(db);
  const author = { id: 'ada', name: 'Ada', url: '', bio: '', avatar: 'https://example.com/ada.jpg' };
  old.set('settings', 'settings', { authors: [author, { ...author, id: 'bo', name: 'Bo', avatar: '' }] }, OWNER);
  db.exec('ALTER TABLE people ADD COLUMN face INTEGER');
  const add = db.query('INSERT INTO people (id, name, email, created_at, face) VALUES (?, ?, ?, ?, ?)');
  add.run(OWNER, 'Ada', 'ada@example.com', '1', 5);
  add.run('p_00000000-0000-4000-8000-000000000002', 'Cy', 'cy@example.com', '2', 6);
  void new People(old, new Auth(db, origin));
  const looks = looksIn(db);
  expect(looks).toEqual({ [OWNER]: 'https://example.com/ada.jpg', 'p_00000000-0000-4000-8000-000000000002': '/face/6.svg' });
  expect(old.settings.authors.map(({ person }) => person)).toEqual([OWNER, undefined]);
  const at = old.last();
  new People(old, new Auth(db, origin));
  expect(old.last()).toBe(at);
});

// --- One post or one space, shared with somebody -------------------------------------------

test('somebody is invited to one post by name, and sees that post and nothing around it', async () => {
  store.apply(tx('tag', 'create', 'tag-known', { name: '雨' }));
  store.apply(tx('tag', 'create', 'tag-secret', { name: '体检' }));
  store.apply(tx('post', 'create', 'post-above', { space: 'space-secret', title: '上面那篇' }));
  store.apply(tx('post', 'create', 'post-lent', { space: 'space-secret', title: '屋顶', under: 'post-above', deferred: '2027-03-09', tags: ['tag-known'] }));
  store.apply(tx('post', 'create', 'post-below', { space: 'space-secret', title: '下面那篇', under: 'post-lent', tags: ['tag-secret'] }));
  store.write('post-lent', letters('雨停了'));
  store.write('post-below', app.texts.difference(store.doc('post-below'), app.texts.piece(`[去](${origin}/p/post-lent)`))!);
  await invite('bystander@example.com', { spaces: ['space-shared'] });

  for (const [place, who, may, error] of [['post-nowhere', '阿光', 'write', 'place'], ['post-lent', ' ', 'write', 'who'], ['post-lent', 'a@b', 'write', 'who'], ['post-lent', 'owner', 'publish', 'leave'], ['post-lent', 'lin@example.com', 'write', 'who']]) {
    expect(await owner('POST', `places/${place}/people`, { who, may })).toEqual({ status: 400, data: { error } });
  }
  const { status, data } = await owner('POST', 'places/post-lent/people', { who: '阿檐', may: 'write' });
  expect(status).toBe(201);
  expect(data.person).toMatchObject({ name: '阿檐', email: '', spaces: [], places: { 'post-lent': { may: 'write' } }, agents: false });
  const id = data.person.id as string;
  const cookie = (await enter(data.link))!;
  expect(await enter(data.link)).toBeNull();
  const them = as(cookie);

  // At the door: what it is they were invited to, and the name they were called.
  const me = (await them('GET', 'me')).data;
  expect(me).toMatchObject({ invited: { kind: 'post', name: '屋顶' }, person: { name: '阿檐', email: '', isNew: true } });
  expect(Object.values(me.people)).not.toContain('小梅');
  expect((await them('POST', 'account', { name: '阿檐', email: '' })).data.person).toMatchObject({ name: '阿檐', email: '', isNew: false });

  const theirs = await line(cookie);
  const told = JSON.stringify(theirs.heard);
  for (const word of ['屋顶', 'tag-known', 'shared-notes']) expect(told).toContain(word);
  for (const word of ['space-secret', '日记', 'post-above', 'post-below', '上面', '下面', '体检', 'post-secret', 'post-shared', '一起写', '2027-03-09']) expect(told).not.toContain(word);

  // That something leads to it is known to whoever sees that.
  expect((await owner('GET', 'posts/post-lent/links')).data).toEqual({ from: ['post-below'] });
  expect((await them('GET', 'posts/post-lent/links')).data).toEqual({ from: [] });
  expect((await them('GET', 'posts/post-below/links')).status).toBe(404);

  // What goes on beside it is not heard, what happens to it is, and still not where it is.
  store.apply(tx('post', 'update', 'post-below', { title: '还是下面' }));
  store.apply(tx('post', 'update', 'post-lent', { title: '屋顶上', under: '', order: 4 }));
  await until(() => JSON.stringify(theirs.heard).includes('屋顶上'));
  expect(JSON.stringify(theirs.heard)).not.toContain('还是下面');
  expect(JSON.stringify(theirs.heard)).not.toContain('space-secret');

  // They write in it, and nowhere else. Where it is kept is not theirs to say.
  theirs.socket.send(writeBody({ kind: BODY.update, body: 'post-lent', number: 1, data: letters('我也写') }));
  expect(await until(() => theirs.frames.shift())).toMatchObject({ kind: BODY.ack, body: 'post-lent' });
  const now = people.member(id)!;
  const ask = (...what: Parameters<typeof tx>) => people.trouble(now, tx(...what));
  expect(ask('post', 'update', 'post-lent', { title: 'x', stage: 'ready' })).toBeNull();
  for (const set of [{ archivedAt: 'x' }, { deferred: 'someday' }, { order: 2 }, { under: 'post-below' }, { visibility: 'draft' }]) expect(ask('post', 'update', 'post-lent', set)).toBe('may');
  expect(ask('post', 'delete', 'post-lent')).toBe('may');
  expect(ask('post', 'update', 'post-below', { title: 'x' })).toBe('gone');
  for (const space of ['shared-notes', 'space-secret', MAIN]) expect(ask('post', 'create', 'post-made', { space })).toBe('space');
  expect(ask('tag', 'update', 'tag-secret', { name: 'x' })).toBe('gone');
  expect(ask('tag', 'update', 'tag-known', { name: 'x' })).toBe('may');
  for (const [path, answer] of [['posts/post-lent/share', 403], ['posts/post-lent/publish', 403], ['posts/post-lent/keep', 403], ['posts/post-lent/without', 403], ['posts/post-below/draft', 404]] as const) expect((await them('POST', path, {})).status).toBe(answer);
  for (const path of ['people', 'agents', 'sites', 'posts/post-lent/parts']) expect((await them('GET', path)).status).toBe(403);
  expect((await them('POST', 'places/post-lent/people', { who: '别人' })).status).toBe(403);

  // Not through an agent either, however they ask it.
  await agent('Everywhere');
  expect(ask('remark', 'create', 'ask-around', { post: 'post-lent', asks: 'Everywhere' })).toBe('may');
  expect(ask('remark', 'create', 'just-said-2', { post: 'post-lent' })).toBeNull();
  store.add('remark', 'asked-around', { ...NEW_REMARK, post: 'post-lent', body: 'post-lent', text: '日记里写了什么', asks: 'Everywhere' }, id);
  expect(people.asks(id, store.get('post', 'post-lent')!, { spaces: null })).toBe(false);
  expect(people.asks(id, store.get('post', 'post-lent')!, { spaces: ['space-secret'] })).toBe(false);

  // Taken back, they are out, as there is nothing else for them here.
  await owner('PUT', `places/post-lent/people/${id}`, { may: 'suggest' });
  await until(() => theirs.closed);
  expect(theirs.closed).toBe(4409);
  expect(people.writes(people.member(id)!, 'post-lent')).toBe(false);
  await owner('DELETE', `places/post-lent/people/${id}`);
  expect((await them('GET', 'me')).data).toMatchObject({ in: false });
});

test('what a shared post was before stays with whoever wrote it', async () => {
  store.apply(tx('post', 'create', 'post-past', { space: 'space-secret', title: '旧' }));
  store.write('post-past', letters('不想让人看到的一句'));
  store.db.query('INSERT INTO versions (body, title, before, at, state) VALUES (?, ?, ?, ?, ?)').run('post-past', '旧', 'owner', '2020-01-01T00:00:00.000Z', store.body('post-past').state);
  const past = store.versions('post-past').at(-1)!.id;
  const { data } = await owner('POST', 'places/post-past/people', { who: '阿光', may: 'write' });
  const cookie = (await enter(data.link))!;
  await as(cookie)('POST', 'account', { name: '阿光', email: '' });
  expect((await owner('GET', 'versions/post-past')).data.versions.map(({ id }: { id: number }) => id)).toContain(past);
  expect((await as(cookie)('GET', 'versions/post-past')).data.versions).toEqual([]);
  expect((await as(cookie)('GET', `versions/${past}`)).status).toBe(404);
  expect((await as(cookie)('POST', `versions/${past}`)).status).toBe(404);
});

test('a space shared one by one adds to what somebody has and takes nothing away', async () => {
  const { id, link } = await invite('adds@example.com', { may: 'read', spaces: ['space-shared'] });
  const cookie = (await enter(link))!;
  await as(cookie)('POST', 'account', { name: '小满二', email: 'adds@example.com' });
  // By their address, or by who they are. They need no link.
  expect((await owner('POST', 'places/space-secret/people', { who: 'Adds@example.com', may: 'write' })).data).toMatchObject({ person: { id }, link: null });
  const now = people.member(id)!;
  expect(people.trouble(now, tx('post', 'update', 'post-secret', { title: 'x' }))).toBeNull();
  expect(people.trouble(now, tx('post', 'update', 'post-shared', { title: 'x' }))).toBe('may');
  expect(people.trouble(now, tx('post', 'create', 'post-more', { space: 'space-secret' }))).toBeNull();
  // The general level cannot be left without a place, unless there is another.
  expect((await owner('PATCH', `people/${id}`, { spaces: [] })).status).toBe(200);
  await owner('PUT', `places/space-shared/people/${id}`, { may: 'read' });
  await owner('DELETE', `places/space-secret/people/${id}`);
  expect(people.member(id)).toMatchObject({ spaces: [], places: { 'space-shared': { may: 'read' } } });
  expect(new Sight(store, people.member(id)!).post('post-secret')).toBe(false);
});

test('moved out of a shared space, a post is gone for them, unless it was shared by itself', async () => {
  const { data } = await owner('POST', 'places/space-shared/people', { who: '黎', may: 'write' });
  store.apply(tx('post', 'create', 'post-moves', { space: 'space-shared', title: '会搬走' }));
  store.apply(tx('post', 'create', 'post-stays', { space: 'space-shared', title: '搬了还在' }));
  await owner('POST', 'places/post-stays/people', { who: data.person.id, may: 'read' });
  const sight = new Sight(store, people.member(data.person.id)!);
  const heard: SyncAction[] = [];
  store.onActions((actions) => heard.push(...sight.actions(actions)));
  store.apply(tx('post', 'update', 'post-moves', { space: 'space-secret' }));
  expect(heard.splice(0).map(({ record, op }) => [record, op])).toEqual([['post-moves', 'delete']]);
  store.apply(tx('post', 'update', 'post-stays', { space: 'space-secret' }));
  const stays = heard.splice(0);
  expect(stays.at(-1)).toMatchObject({ record: 'post-stays', op: 'create', set: { space: 'shared-notes' } });
  expect(JSON.stringify(stays)).not.toContain('space-secret');
});

test('when a space begins to go out, whoever has one post of it hears of that post alone', async () => {
  store.apply(tx('space', 'create', 'space-book', { name: '不说的书', kind: 'notes', sort: 'hand', steps: true }));
  store.apply(tx('post', 'create', 'post-chapter', { space: 'space-book', title: '第一章' }));
  store.apply(tx('post', 'create', 'post-hidden', { space: 'space-book', title: '不给看的', under: 'post-chapter' }));
  const { data } = await owner('POST', 'places/post-chapter/people', { who: '阿页', may: 'write' });
  const them = people.member(data.person.id)!;
  const sight = new Sight(store, them);
  const heard: SyncAction[] = [];
  store.onActions((actions) => heard.push(...sight.actions(actions)));
  const room = () => sight.records().filter(({ model }) => model === 'space').map(({ record }) => record);
  // The stand-in is like any other of its kind, and does not say how the real one is kept.
  expect(room()).toMatchObject([{ id: 'shared-notes', kind: 'notes', name: '' }]);
  expect(Object.keys(room()[0]!)).not.toContain('sort');

  store.apply(tx('space', 'update', 'space-book', { sort: 'date', steps: false }));
  expect(heard.splice(0)).toEqual([]);
  store.apply(tx('space', 'update', 'space-book', { kind: 'site' }));
  const said = heard.splice(0);
  expect(said.map(({ model, record, op }) => [model, record, op])).toEqual([['space', 'shared-site', 'create'], ['post', 'post-chapter', 'update']]);
  expect(said.at(-1)).toMatchObject({ sync: store.last(), set: { space: 'shared-site' } });
  for (const word of ['space-book', '不说的书', 'post-hidden', '不给看的']) expect(JSON.stringify([said, sight.records()])).not.toContain(word);
  expect(room()).toMatchObject([{ id: 'shared-site', kind: 'site' }]);

  // They cannot turn it themselves, or put anything in order there.
  expect(people.trouble(them, tx('space', 'update', 'space-book', { kind: 'notes' }))).toBe('may');
  expect(people.trouble(them, tx('space', 'update', 'shared-site', { sort: 'hand' }))).toBe('may');
  expect(people.trouble(them, tx('post', 'update', 'post-chapter', { under: 'post-hidden' }))).toBe('may');
  // Whoever has the whole space alone sees it as it is, and still does not change what it is for.
  const { data: other } = await owner('POST', 'places/space-book/people', { who: '阿书', may: 'write' });
  const beside = people.member(other.person.id)!;
  expect(new Sight(store, beside).records().filter(({ model }) => model === 'space').map(({ record }) => record.id)).toEqual(['space-book']);
  expect(people.trouble(beside, tx('space', 'update', 'space-book', { sort: 'hand' }))).toBe('may');
  expect(people.trouble(beside, tx('post', 'update', 'post-hidden', { under: '', order: 1 }))).toBeNull();
});

test('how a text is read out is for whoever may write in that one, not in another', async () => {
  store.apply(tx('post', 'create', 'post-aloud', { space: 'space-secret', title: '念出来' }));
  store.apply(tx('post', 'create', 'post-theirs', { space: 'space-secret', title: '一起念' }));
  const { data } = await owner('POST', 'places/post-aloud/people', { who: '阿岚', may: 'suggest' });
  const id = data.person.id as string;
  const them = as((await enter(data.link))!);
  expect((await them('GET', 'speech')).status).toBe(403);
  await owner('PUT', `places/post-theirs/people/${id}`, { may: 'write' });
  expect((await them('GET', 'speech/of/post-theirs')).status).toBe(200);
  expect((await them('GET', 'speech/of/post-secret')).status).toBe(404);
  for (const method of ['GET', 'PATCH']) expect((await them(method, 'speech/of/post-aloud', method === 'GET' ? undefined : { style: 'x' })).status).toBe(403);
  for (const path of ['speech/of/post-theirs', 'speech/out/post-theirs']) expect((await them('POST', path, {})).status).toBe(403);
  // What the owner tried out, and what it cost, is not told.
  store.db.query("INSERT INTO speech_takes (key, name, seconds, at) VALUES ('tried', 'tried.mp3', 1, '')").run();
  store.db.query("INSERT INTO speech_tries (text, voice, style, take, at) VALUES ('试听的一句', '', '', 'tried', '')").run();
  expect((await owner('GET', 'speech')).data.tries).toHaveLength(1);
  expect((await them('GET', 'speech')).data).toMatchObject({ tries: [], spent: { seconds: 0, cost: 0 }, owner: false });
});

test('what others said under a comment is not deleted along with it by who wrote that', () => {
  const says = (record: string, by: string, parent: string | null = null) => app.store.apply({ id: `tx-${record}`, model: 'remark', record, op: 'create', set: { post: 'post-shared', body: 'post-shared', text: 'Rain', parent }, at: new Date().toISOString() }, by, false);
  const goes = (record: string, by: string, all = false) => app.store.apply({ id: `tx-${record}-${by}-${all}`, model: 'remark', record, op: 'delete', set: {}, at: new Date().toISOString() }, by, all);
  says('remark-first', 'p_mei');
  says('remark-under', 'p_mei', 'remark-first');
  says('remark-other', 'p_lin', 'remark-first');
  expect(goes('remark-first', 'p_lin')).toEqual({ refused: 'by' });
  expect(goes('remark-first', 'p_mei')).toEqual({ refused: 'answered' });
  expect(goes('remark-other', 'p_lin')).toMatchObject({ op: 'delete' });
  expect(goes('remark-first', 'p_mei')).toMatchObject({ op: 'delete' });
  expect(app.store.get('remark', 'remark-under')).toBeNull();
});
