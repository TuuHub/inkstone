import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as Y from 'yjs';

import { openDatabase, readConfig, start } from '../src/server/machine.ts';
import { People, Sight } from '../src/server/people.ts';
import { isFace, newFaces, PAIRS } from '../src/shared/face.ts';
import { isPerson, MAIN, NEW_REMARK, OWNER } from '../src/shared/model.ts';
import { RealSocket } from './fakes.ts';
import { BLOCKS, BODY, readBody, writeBody, type FromServer, type SyncAction, type Tx } from '../src/shared/protocol.ts';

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
  for (const path of ['versions/post-secret', 'export/post-secret']) {
    expect((await writer('GET', path)).status).toBe(404);
    expect((await reader('GET', path)).status).toBe(200);
  }
  for (const what of ['publish', 'draft', 'share', 'unpublish', 'adopt', 'keep', 'take-back', 'dismiss', 'without']) {
    expect((await editor('POST', `posts/post-secret/${what}`, {})).status).toBe(404);
    expect((await reader('POST', `posts/post-secret/${what}`, {})).status).toBe(what === 'without' ? 200 : 403);
  }
  expect((await writer('POST', 'posts/post-shared/share', { open: true })).status).toBe(403);
  expect((await editor('POST', 'posts/post-shared/share', { open: true })).status).toBe(200);
  expect((await reader('POST', 'ask', { question: '?' })).status).toBe(403);
  expect((await fetch(`${origin}/api/me`, { headers: { cookie: '' } }).then((answer) => answer.json()) as { people?: object }).people).toBeUndefined();
});

test('a change is looked at before it is written', () => {
  const member = (level: 'read' | 'suggest' | 'write' | 'publish', spaces: string[] | null = ['space-shared']) => ({ id: 'p_00000000-0000-4000-8000-000000000000', may: level, without: [], spaces });
  const ask = (level: Parameters<typeof member>[0], ...what: Parameters<typeof tx>) => people.trouble(member(level), tx(...what));
  expect(people.trouble({ id: OWNER, may: 'publish', without: [], spaces: null }, tx('settings', 'update', 'settings', { name: 'x' }))).toBeNull();
  expect(ask('write', 'post', 'update', 'post-shared', { title: 'x' })).toBeNull();
  expect(ask('suggest', 'post', 'update', 'post-shared', { title: 'x' })).toBe('may');
  expect(ask('publish', 'post', 'update', 'post-secret', { title: 'x' })).toBe('gone');
  // Neither taken out of their sight nor put where they cannot see.
  expect(ask('publish', 'post', 'update', 'post-shared', { space: 'space-secret' })).toBe('space');
  expect(ask('publish', 'post', 'create', 'post-new-1', {})).toBe('space');
  expect(ask('write', 'post', 'create', 'post-new-1', { space: 'space-shared' })).toBeNull();
  expect(ask('write', 'post', 'delete', 'post-shared')).toBe('may');
  expect(ask('publish', 'post', 'delete', 'post-shared')).toBeNull();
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
  const sight = new Sight(store, ['space-shared']);
  const told = JSON.stringify(sight.records());
  expect(told).toContain('post-shared');
  expect(told).toContain('about-post-shared');
  for (const word of ['post-secret', 'space-secret', '日记', 'post-site-1']) expect(told).not.toContain(word);
  store.write('post-secret', new Uint8Array([0, 0]));
  store.write('post-shared', new Uint8Array([0, 0]));
  expect(Object.keys(sight.revisions())).toEqual(['post-shared']);
  expect(sight.agents([{ name: 'A', spaces: ['space-secret'], listens: true }, { name: 'B', spaces: ['space-secret', 'space-shared'], listens: true }])).toEqual([{ name: 'B', spaces: ['space-shared'], listens: true }]);

  const heard: SyncAction[] = [];
  store.onActions((actions) => heard.push(...sight.actions(actions)));
  const last = () => heard.splice(0);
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

  // Deleted things they never knew of are not spoken of either.
  store.apply(tx('post', 'create', 'post-passing', { space: 'space-secret' }));
  store.apply(tx('post', 'delete', 'post-passing'));
  store.apply(tx('post', 'delete', 'post-theirs'));
  await until(() => JSON.stringify(theirs.heard.at(-1)).includes('"delete"'));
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
  const heard = await until(() => here(two)[0]);
  expect(heard).toMatchObject({ by: one.id, body: 'post-shared', caret: ['a', 'b'] });
  // A post they may not see is not a place to be, and a caret is two short strings.
  say(far, { body: 'post-shared' });
  say(two, { body: 'post-shared', caret: ['x'.repeat(500), 'y'] });
  expect(await until(() => here(one)[0])).toEqual({ type: 'here', line: expect.any(String) as never, by: two.id, body: 'post-shared' });
  // Whoever comes later is told of those who are there.
  const late = await come('late@example.com', ['space-shared']);
  await until(() => here(late).length === 2);
  one.socket.close();
  expect(await until(() => here(two)[1])).toEqual({ type: 'here', line: (heard as { line: string }).line, by: one.id, body: null });
  expect(here(far)).toEqual([]);
  for (const { socket } of [two, far, late]) socket.close();
});

test('an agent hears a person by name, with how far their word goes', async () => {
  const { data: { key } } = await owner('POST', 'agents', { name: 'Helper', may: 'publish' });
  const call = async (tool: string, args: object = {}) => {
    const response = await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) });
    return JSON.parse((await response.json() as any).result.content[0].text);
  };
  const { id, link } = await invite('asks@example.com', { may: 'write', spaces: ['space-shared'] });
  const cookie = (await enter(link))!;
  await as(cookie)('POST', 'account', { name: '小满', email: 'asks@example.com' });
  store.apply(tx('post', 'create', 'post-asks', { space: 'space-shared', title: '问' }));
  const said = { post: 'post-asks', body: 'post-asks', text: '帮我改短', asks: 'Helper' };
  const theirs = await line(cookie);
  theirs.send(tx('remark', 'create', 'asked-by-person', said));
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
  expect(isFace(person.face)).toBe(true);
  expect(faces[id]).toBe(person.face);
  // Nobody starts in the colours of somebody else, while there are colours left.
  const [last, ...taken] = newFaces(PAIRS);
  expect(newFaces(1, taken)[0]! % PAIRS).toBe(last! % PAIRS);
  const said = { name: '圆圆', email: 'face@example.com' };
  expect((await them('POST', 'account', { ...said, face: 7 })).data.person.face).toBe(7);
  // What is no face, or none given, leaves the one there is.
  for (const face of [undefined, -1, 1.5, '9', 2 ** 32]) expect((await them('POST', 'account', { ...said, face })).data.person.face).toBe(7);
  expect((await owner('GET', 'me')).data.faces[id]).toBe(7);
});
