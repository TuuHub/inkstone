// Somebody who is not here hears of what waits for them: once, when it is time, and in their own words.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import * as sqlite from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createApp, NO_PAGES, type App } from '#core/server/app.ts';
import { OWNER } from '#core/server/auth.ts';
import type { Database } from '#core/server/db.ts';
import { copyDatabase } from '#core/server/drive.ts';
import type { Line } from '#core/server/lines.ts';
import { carryOver } from '#core/server/live.ts';
import { Folder, openDatabase, readConfig } from '#core/server/machine.ts';
import { from64, Push, seal, to64 } from '#core/server/push.ts';
import { barkAt, morning } from '#core/server/reminders.ts';
import { dayOf } from '#core/shared/model.ts';
import { BLOCKS } from '#core/shared/protocol.ts';

type Any = Record<string, any>;
const ORIGIN = 'https://write.example.com';
const until = async (is: () => boolean) => { for (let n = 0; n < 200 && !is(); n += 1) await Bun.sleep(5); expect(is()).toBeTrue(); };

describe('what goes to a browser', () => {
  test('is sealed as RFC 8291 has it', async () => {
    const open = from64('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const [x, y] = [to64(open.slice(1, 33)), to64(open.slice(33))];
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const own = {
      publicKey: await crypto.subtle.importKey('raw', open, curve, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, curve, false, ['deriveBits']),
    };
    const sealed = await seal('When I grow up, I want to be a watermelon', {
      p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg',
    }, own, from64('DGv6ra1nlYgDCS1FRnbzlw'));
    expect(to64(sealed)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  });

  test('is signed with one key, which stays the same', async () => {
    const db = openDatabase(':memory:');
    const push = new Push(db, ORIGIN, async () => ({ status: 201, text: '' }));
    const [, token, key] = /^vapid t=(.+), k=(.+)$/u.exec(await push.pass('https://push.example.com/one/two'))!;
    expect(key).toBe(await new Push(db, ORIGIN, async () => ({ status: 201, text: '' })).key());
    const [head, said, signed] = token!.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(said, 'base64url').toString())).toMatchObject({ aud: 'https://push.example.com', sub: ORIGIN });
    const open = await crypto.subtle.importKey('raw', from64(key!), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, open, from64(signed), new TextEncoder().encode(`${head}.${said}`))).toBeTrue();
  });
});

test('nine in the morning is where they are, also on the days the clocks change', () => {
  expect(new Date(morning('2026-05-10', 'Asia/Shanghai')).toISOString()).toBe('2026-05-10T01:00:00.000Z');
  expect(new Date(morning('2026-03-08', 'America/New_York')).toISOString()).toBe('2026-03-08T13:00:00.000Z');
  expect(new Date(morning('2026-11-01', 'America/New_York')).toISOString()).toBe('2026-11-01T14:00:00.000Z');
  expect(new Date(morning('2026-05-10', 'Pacific/Kiritimati')).toISOString()).toBe('2026-05-09T19:00:00.000Z');
});

test('an address of Bark is taken as the app shows it, and that of a server of one\'s own', () => {
  const key = 'aB3dE5gH7jK9mN2pQ4rS6t';
  expect(barkAt(`https://api.day.app/${key}/`)).toEqual({ url: 'https://api.day.app/push', key });
  expect(barkAt(`https://api.day.app/${key}/Title/Body?group=x`)).toEqual({ url: 'https://api.day.app/push', key });
  expect(barkAt(`http://10.0.0.2:8080/bark/${key}`)).toEqual({ url: 'http://10.0.0.2:8080/bark/push', key });
  for (const bad of ['https://api.day.app/', 'https://api.day.app/push', 'bark', `ftp://api.day.app/${key}`]) expect(barkAt(bad)).toBeNull();
});

// --- With a library ---------------------------------------------------------------

const folder = mkdtempSync(join(tmpdir(), 'inkstone-remind-'));
process.on('exit', () => rmSync(folder, { recursive: true, force: true }));

let app: App;
let db: Database;
let heard: Any[];
let answer: (told: Any) => Response;
let ear: Bun.Server<unknown>;
let cookie: string;
let pushed: { url: string; headers: Record<string, string>; body: Uint8Array }[];
let says: number;
const HERE = { zone: 'Asia/Shanghai', tongue: 'zh' };

beforeEach(() => {
  [heard, pushed, says, answer] = [[], [], 201, () => new Response('')];
  ear = Bun.serve({ port: 0, async fetch(request) { const told = await request.json() as Any; heard.push(told); return answer(told); } });
  db = openDatabase(':memory:');
  app = createApp(readConfig({ ORIGIN }, folder), {
    db, ground: new Folder(join(folder, 'media')), pages: NO_PAGES,
    calls: { waits: [10], push: async (url, headers, body) => { pushed.push({ url, headers, body: body as Uint8Array }); return { status: says, text: '' }; } },
  });
  cookie = app.auth.startSession(new Request(ORIGIN), OWNER).split(';')[0]!;
  app.auth.addAgent('Quill', 'suggest');
});
afterEach(() => { app.close(); void ear.stop(true); });

let made = 0;
const apply = (model: string, id: string, set: Any, op: 'create' | 'update' = 'update', by: string = OWNER, at = new Date().toISOString()) =>
  app.store.apply({ id: `change-${made += 1}`, model, record: id, op, set, at } as never, by);
const draft = (id: string, set: Any = {}) => apply('post', id, { title: '春天', slug: id, lang: 'zh', ...set }, 'create');
/** Written long enough ago to be told of. */
const comment = (id: string, post: string, text: string, by = 'Quill', seconds = 90, more: Any = {}) =>
  apply('remark', id, { post, body: post, text, ...more }, 'create', by, new Date(Date.now() - seconds * 1000).toISOString());
const hook = (path = '') => app.reminders.addHook(OWNER, `http://localhost:${ear.port}/${path}`, HERE) as { id: string; secret: string };
const data = () => heard.map((told) => told.data as unknown);
/** As the clock would, at a time of its own. */
const look = async (at = Date.now() + 6_000) => { app.reminders.run(at); await until(() => !app.reminders.busy); };
const ask = (method: string, path: string, body?: Any, as = cookie) => app.fetch(new Request(`${ORIGIN}/api/${path}`, { method, body: JSON.stringify(body), headers: { origin: ORIGIN, cookie: as } }), { upgrade: () => null, wait: () => undefined }) as Promise<Response>;

test('a comment is told of once, and several beside one post together', async () => {
  hook();
  draft('post-one');
  comment('remark-one', 'post-one', '这一段再短些');
  await look();
  expect(data()).toEqual([{ kind: 'comment', title: '《春天》', body: 'Quill 的新批注', url: `${ORIGIN}/p/post-one#comment-remark-one` }]);
  await look();
  comment('remark-two', 'post-one', '还有', 'Quill', 70);
  comment('remark-three', 'post-one', '这里', 'Quill', 0);
  await look();
  await look();
  expect(data()).toHaveLength(2);
  expect(data()[1]).toMatchObject({ body: 'Quill 的 2 条新批注' });
});

test('one that was just written waits a minute, and is not told of when it was seen to', async () => {
  hook();
  draft('post-one');
  comment('remark-one', 'post-one', '一', 'Quill', 0);
  comment('remark-two', 'post-one', '二', 'Quill', 0);
  await look();
  expect(heard).toHaveLength(0);
  expect(app.next).toBeGreaterThan(Date.now() + 50_000);
  for (const id of ['remark-one', 'remark-two']) apply('remark', id, { closed: 'done' });
  await look(Date.now() + 90_000);
  expect(heard).toHaveLength(0);
});

test('a draft on its day, at nine and not before, and again after another day', async () => {
  hook();
  const day = (n: number) => dayOf(new Date(Date.now() + n * 24 * 60 * 60_000));
  draft('post-one', { deferred: day(3) });
  await look();
  const nine = morning(day(3), HERE.zone);
  expect(app.next).toBe(nine);
  await look(nine - 1);
  expect(heard).toHaveLength(0);
  await look(nine);
  expect(data()).toEqual([{ kind: 'due', title: '《春天》', body: '今日到期', url: `${ORIGIN}/p/post-one` }]);
  await look(nine + 6_000);
  apply('post', 'post-one', { deferred: day(5) });
  // Nobody kept the time on that day.
  await look(morning(day(6), HERE.zone));
  expect(data()).toHaveLength(2);
  expect(data()[1]).toMatchObject({ body: '已到期' });
});

test('whoever has it before them is not called, and neither for that later', async () => {
  hook();
  draft('post-one');
  const line: Line = { id: 'line', session: app.auth.sessionOf(new Request(ORIGIN, { headers: { cookie } }))!, ready: false, many: false, here: null, awake: 0, send: () => undefined, close: () => undefined };
  app.lines.add(line);
  app.hear(line, JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS }));
  app.hear(line, JSON.stringify({ type: 'awake', is: true, zone: 'Europe/Paris', tongue: 'en' }));
  comment('remark-one', 'post-one', '一');
  await look();
  app.hear(line, JSON.stringify({ type: 'awake', is: false, zone: 'Europe/Paris', tongue: 'en' }));
  await look();
  expect(heard).toHaveLength(0);
  comment('remark-two', 'post-one', '二');
  await look();
  // And in the language they have it in by now.
  expect(data()).toMatchObject([{ body: 'New comment from Quill' }]);
});

test('an agent that asks for a yes, and only the owner hears of that', async () => {
  hook();
  draft('post-one');
  apply('post', 'post-one', {});
  app.store.set('post', 'post-one', { asked: { by: 'Quill', at: new Date().toISOString() } });
  app.wants.put(app.auth.agents()[0]!, 'delete_post', { post: 'post-one' }, () => ({ post: 'post-one' }));
  app.wants.put(app.auth.agents()[0]!, 'set_settings', { name: 'Rain' }, () => ({ post: null }));
  await look();
  expect(data()).toEqual([
    { kind: 'agent', title: '《春天》', body: 'Quill 请求发布', url: `${ORIGIN}/p/post-one` },
    { kind: 'agent', title: '《春天》', body: 'Quill 请求批准', url: `${ORIGIN}/waiting` },
    { kind: 'agent', title: 'Quill', body: '请求批准', url: `${ORIGIN}/waiting` },
  ]);
});

test('what they turned off is not sent, and not sent after all when it is turned on', async () => {
  hook();
  app.reminders.run(Date.now() + 6_000);
  expect((await ask('PATCH', 'account/prefs', { remind: ['due'] })).status).toBe(200);
  draft('post-one');
  comment('remark-one', 'post-one', '一');
  await look();
  await ask('PATCH', 'account/prefs', { remind: ['due', 'comments'] });
  comment('remark-two', 'post-one', '二');
  await look();
  expect(data()).toMatchObject([{ body: 'Quill 的新批注' }]);
});

test('what waited before there was anywhere to send it to stays unsaid', async () => {
  draft('post-one');
  comment('remark-one', 'post-one', '一');
  hook();
  await look();
  expect(heard).toHaveLength(0);
});

test('Bark gets a title and who it was, never the words, and says no in its own way', async () => {
  const key = 'aB3dE5gH7jK9mN2pQ4rS6t';
  answer = () => Response.json({ code: 200 });
  expect(app.reminders.addBark(OWNER, `http://localhost:${ear.port}/${key}/`, HERE)).toMatchObject({ id: expect.any(String) });
  expect(app.reminders.addBark(OWNER, `http://localhost:${ear.port}/${key}`, HERE)).toBe('there');
  draft('post-one');
  comment('remark-one', 'post-one', '不能说的话');
  await look();
  expect(heard).toEqual([{ device_key: key, title: '《春天》', body: 'Quill 的新批注', url: `${ORIGIN}/p/post-one#comment-remark-one`, group: 'Inkstone', icon: `${ORIGIN}/icon-180.png` }]);
  answer = () => Response.json({ code: 400, message: 'failed to get device token' }, { status: 400 });
  comment('remark-two', 'post-one', '二');
  await look();
  // Tried once more, and then given up.
  expect(heard).toHaveLength(3);
  expect(app.reminders.all(OWNER, null)).toMatchObject([{ kind: 'bark', name: 'Bark', trouble: 'Error 400' }]);
});

describe('a browser', () => {
  const [auth, curve] = [crypto.getRandomValues(new Uint8Array(16)), { name: 'ECDH', namedCurve: 'P-256' }];
  let pair: CryptoKeyPair;
  const subscribe = async (as = cookie, endpoint = 'https://push.example.com/one') => {
    pair = await crypto.subtle.generateKey(curve, true, ['deriveBits']) as CryptoKeyPair;
    return ask('POST', 'reminders', { kind: 'push', endpoint, p256dh: to64(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer), auth: to64(auth), ...HERE }, as);
  };
  /** As the browser would, from the other side. */
  const unsealed = async (body: Uint8Array) => {
    const all = new Uint8Array(body);
    const [salt, theirs, sealed] = [all.slice(0, 16), all.slice(21, 86), all.slice(86)];
    const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer);
    const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, curve, false, []) }, pair.privateKey, 256);
    const drawn = async (secret: BufferSource, from: Uint8Array<ArrayBuffer>, info: Uint8Array, length: number) => crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: from, info: new Uint8Array(info) }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), length * 8);
    const secret = await drawn(shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), ours, theirs]), 32);
    const key = await crypto.subtle.importKey('raw', await drawn(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await drawn(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12) }, key, sealed));
    expect(plain.at(-1)).toBe(2);
    return JSON.parse(new TextDecoder().decode(plain.slice(0, -1))) as Any;
  };

  test('a private share asks the owner once and opens For you', async () => {
    await subscribe();
    draft('post-one');
    const { key } = await (await ask('POST', 'posts/post-one/link', {})).json() as { key: string };
    expect((await ask('PATCH', 'account/prefs', { remind: ['comments'] })).status).toBe(200);
    const request = (name: string) => ask('POST', `note/${key}/ask`, { name }, '');
    expect((await request('Leo')).status).toBe(201);
    await look();
    expect(pushed).toHaveLength(1);
    expect((await unsealed(pushed[0]!.body)).notification).toMatchObject({ title: '《春天》', body: 'Leo 申请加入', navigate: `${ORIGIN}/waiting` });
    await request('Ann');
    app.knocks.no(app.knocks.waiting().find(({ name }) => name === 'Ann')!.id);
    await look();
    expect(pushed).toHaveLength(1);
    expect((await ask('PATCH', 'account/prefs', { remindJoin: false })).status).toBe(200);
    expect((await request('Mia')).status).toBe(201);
    await look();
    expect(pushed).toHaveLength(1);
  });

  test('only the owner gets requests to join a space, even when others can write there', async () => {
    app.auth.setPerson(OWNER, 'Ada', 'one@example.com', undefined);
    apply('space', 'space-far', { name: 'Far', kind: 'notes', order: 1 }, 'create');
    const { id } = app.people.invite('two@example.com', { may: 'write', spaces: ['space-far'] }) as { id: string };
    const theirs = app.auth.startSession(new Request(ORIGIN), id).split(';')[0]!;
    expect((await subscribe(theirs, 'https://push.example.com/two')).status).toBe(201);
    await subscribe();
    app.knocks.ask('space-far', 'guest', 'Leo', null);
    await look();
    expect(pushed.map(({ url }) => url)).toEqual(['https://push.example.com/one']);
    expect((await unsealed(pushed[0]!.body)).notification).toMatchObject({ title: 'Far', body: 'Leo 申请加入' });
  });

  test('gets the words, which nobody on the way can read', async () => {
    expect((await subscribe()).status).toBe(201);
    draft('post-one');
    comment('remark-one', 'post-one', '这一段\n再短些');
    await look();
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({ url: 'https://push.example.com/one', headers: { 'Content-Encoding': 'aes128gcm', TTL: '86400' } });
    expect(pushed[0]!.headers.Topic).toMatch(/^[\w-]{1,32}$/u);
    expect(await unsealed(pushed[0]!.body)).toEqual({ web_push: 8030, notification: { title: '《春天》', body: 'Quill：这一段 再短些', navigate: `${ORIGIN}/p/post-one#comment-remark-one`, tag: expect.any(String) } });
  });

  test('is there once, says which it is, and is forgotten when it wants no more', async () => {
    await subscribe();
    await subscribe(cookie, 'https://push.example.com/two');
    const { ways, key } = await (await ask('GET', 'reminders')).json() as Any;
    expect(ways).toMatchObject([{ kind: 'push', here: true, trouble: null }]);
    expect(from64(key)).toHaveLength(65);
    says = 410;
    expect(await (await ask('POST', `reminders/${ways[0].id}/test`)).json()).toEqual({ trouble: 'Error 410' });
    expect(app.reminders.all(OWNER, null)).toEqual([]);
  });

  test('can be turned on again when all ten places are taken', async () => {
    const others = Array.from({ length: 9 }, (_, i) => hook(String(i)).id);
    expect((await subscribe()).status).toBe(201);
    const again = await subscribe(cookie, 'https://push.example.com/two');
    expect(again.status).toBe(201);
    const { id } = await again.json() as { id: string };
    expect(app.reminders.all(OWNER, null).map((way) => way.id)).toEqual([...others, id]);
    await ask('POST', `reminders/${id}/test`);
    expect(pushed.map(({ url }) => url)).toEqual(['https://push.example.com/two']);
  });

  test('hears nothing more once somebody has signed out there', async () => {
    await subscribe();
    draft('post-one');
    await ask('POST', 'logout');
    comment('remark-one', 'post-one', '一');
    await look();
    expect(pushed).toHaveLength(0);
    expect(db.query('SELECT * FROM ways').all()).toEqual([]);
  });

  test('has to be a browser', async () => {
    for (const endpoint of ['http://push.example.com/one', 'no']) expect((await subscribe(cookie, endpoint)).status).toBe(400);
    expect((await ask('POST', 'reminders', { kind: 'push', endpoint: 'https://push.example.com', p256dh: 'AAAA', auth: to64(auth), ...HERE })).status).toBe(400);
  });
});

test('each has their own, and hears of nothing they may not see', async () => {
  app.auth.setPerson(OWNER, '阿雨', 'one@example.com', undefined);
  apply('space', 'space-far', { name: 'Far', kind: 'notes', order: 1 }, 'create');
  const { id } = app.people.invite('two@example.com', { may: 'write', spaces: ['default'] }) as { id: string };
  const theirs = app.auth.startSession(new Request(ORIGIN), id).split(';')[0]!;
  const mine = hook();
  // What only this server can reach is not theirs to point at.
  expect((await ask('POST', 'reminders', { kind: 'hook', address: `http://localhost:${ear.port}/theirs`, ...HERE }, theirs)).status).toBe(400);
  expect((await ask('POST', 'reminders', { kind: 'bark', address: `http://localhost:${ear.port}/aB3dE5gH7jK9mN2pQ4rS6t`, ...HERE }, theirs)).status).toBe(400);
  expect((await (await ask('GET', 'reminders', undefined, theirs)).json() as Any).ways).toEqual([]);
  expect((await ask('DELETE', `reminders/${mine.id}`, undefined, theirs)).status).toBe(404);
  expect((await ask('POST', `reminders/${mine.id}/test`, undefined, theirs)).status).toBe(404);
  expect((await ask('GET', 'reminders', undefined, 'none=1')).status).toBe(401);
  // One of theirs, put there by hand as it has to lead here.
  app.reminders.remove(OWNER, mine.id);
  app.reminders.addHook(id, `http://localhost:${ear.port}/theirs`, HERE);
  db.exec('UPDATE ways SET owned = 1');
  draft('post-far', { space: 'space-far' });
  draft('post-near');
  comment('remark-far', 'post-far', '一');
  comment('remark-near', 'post-near', '二', OWNER);
  await look();
  expect(data()).toMatchObject([{ body: '阿雨 的新批注', url: `${ORIGIN}/p/post-near#comment-remark-near` }]);
  app.people.remove(id);
  expect(db.query('SELECT * FROM ways').all()).toEqual([]);
});

test('addresses and keys are in no copy, and stay here when the library goes back to one', async () => {
  const [at, copy] = [join(folder, 'here.db'), join(folder, 'copy.db')];
  const here = openDatabase(at);
  here.exec("INSERT INTO ways (id, person, kind, name, url, secret) VALUES ('way', 'owner', 'bark', 'Bark', 'https://api.day.app/push', 'hush'); INSERT INTO push_key (key) VALUES ('hush'); INSERT INTO reminded (person, zone, tongue, known) VALUES ('owner', 'UTC', 'en', '[\"a\"]')");
  const link = here.query('SELECT key FROM link_key').get();
  copyDatabase(here, copy);
  const seen = () => { const one = new sqlite.Database(copy, { readonly: true }); try { return [one.query('SELECT secret FROM ways').all(), one.query('SELECT key FROM push_key').all(), one.query('SELECT key FROM link_key').all(), one.query('SELECT known FROM reminded').all()]; } finally { one.close(); } };
  expect(seen()).toEqual([[], [], [], [{ known: '["a"]' }]]);
  here.close();
  carryOver(at, copy);
  // What waits in the old copy is no news.
  expect(seen()).toEqual([[{ secret: 'hush' }], [{ key: 'hush' }], [link], [{ known: null }]]);
});
