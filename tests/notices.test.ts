// Others hear that a post is out once readers have it, and not of what nobody was to list.

import { afterAll, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MAIN } from '#core/shared/model.ts';
import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { Notices, type Told } from '#core/server/notices.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const origin = 'http://localhost:4785';
const db = openDatabase(':memory:');
const { app, server } = start(readConfig({ PORT: '4785', ORIGIN: origin, SITE_TOKEN: 'secret' }, folder), { db, dist: folder, ground: new Folder(join(folder, 'media')) });
const { store, texts, releases } = app;
const heard: { headers: Headers; body: string; told: Told }[] = [];
let answer = 200;
const ear = Bun.serve({ port: 0, async fetch(request) { const body = await request.text(); heard.push({ headers: request.headers, body, told: JSON.parse(body) as Told }); return new Response('', { status: answer }); } });
const address = `http://localhost:${ear.port}/hook`;
afterAll(() => { void ear.stop(true); void server.stop(true); });

let made = 0;
const apply = (id: string, set: Record<string, unknown>, op: 'create' | 'update' = 'update') => store.apply({ id: `change-${made += 1}`, model: 'post', record: id, op, set, at: new Date().toISOString() }, 'owner');
const say = (id: string, words: string) => store.write(id, texts.difference(store.doc(id), texts.piece(words))!, 'owner');
const until = async (is: () => boolean) => { for (let n = 0; n < 100 && !is(); n += 1) await Bun.sleep(50); expect(is()).toBeTrue(); };
const state = (release: string) => store.get('release', release)!.state;
const out = async (id: string) => { const went = await releases.publish(id, 'owner') as { release: string }; await until(() => state(went.release) === 'live'); };
const types = () => heard.map(({ told: { type } }) => type);

const other = new Notices(db, store, (post) => post, () => 'Rain', [20, 20]);
const { id, secret } = other.add(MAIN, address, true)!;

test('a new post, a change and the end of it, each once and signed', async () => {
  apply('post-rain', { title: 'Rain', slug: 'rain', lang: 'en', excerpt: 'Wet' }, 'create');
  say('post-rain', 'It rains.');
  await out('post-rain');
  await until(() => heard.length === 1);
  const { headers, body, told } = heard[0]!;
  expect(told).toMatchObject({ type: 'post.published', data: { post: { id: 'post-rain', title: 'Rain', excerpt: 'Wet', url: `${origin}/read/rain`, tags: [], fields: {} } } });
  const signed = createHmac('sha256', Buffer.from(secret!.slice(6), 'base64')).update(`${headers.get('webhook-id')}.${headers.get('webhook-timestamp')}.${body}`).digest('base64');
  expect(headers.get('webhook-signature')).toBe(`v1,${signed}`);
  say('post-rain', 'It still rains.');
  await out('post-rain');
  await until(() => heard.length === 2);
  releases.unpublish('post-rain', 'owner');
  await until(() => heard.length === 3);
  expect(types()).toEqual(['post.published', 'post.updated', 'post.unpublished']);
  expect(heard[2]!.told.data.post).toEqual({ id: 'post-rain', slug: 'rain', title: 'Rain', url: `${origin}/read/rain` });
});

test('an unlisted one is nobody\'s news, until it is listed', async () => {
  heard.length = 0;
  apply('post-quiet', { title: 'Quiet', slug: 'quiet', lang: 'en', visibility: 'unlisted' }, 'create');
  say('post-quiet', 'Hush.');
  await out('post-quiet');
  await Bun.sleep(150);
  expect(heard).toHaveLength(0);
  apply('post-quiet', { visibility: 'public' });
  await out('post-quiet');
  await until(() => heard.length === 1);
  apply('post-quiet', { visibility: 'unlisted' });
  await out('post-quiet');
  await until(() => heard.length === 2);
  expect(types()).toEqual(['post.published', 'post.unpublished']);
});

test('one that took the place of another before it got there is still new', async () => {
  heard.length = 0;
  apply('post-fast', { title: 'Fast', slug: 'fast', lang: 'en' }, 'create');
  say('post-fast', 'One.');
  const [first, second] = [await releases.publish('post-fast', 'owner'), await releases.publish('post-fast', 'owner')] as { release: string }[];
  await until(() => state(second!.release) === 'live');
  await until(() => heard.length === 1);
  if (state(first!.release) === 'replaced') expect(types()).toEqual(['post.published']);
});

test('it is tried again, survives a stop, and is given up in the end', async () => {
  heard.length = 0;
  answer = 500;
  const release = store.list('release').find(({ post, state: how, kind }) => post === 'post-fast' && how === 'live' && kind === 'publish')!;
  other.reached(release);
  await until(() => heard.length === 3 && !other.busy);
  expect(new Set(heard.map(({ headers }) => headers.get('webhook-id'))).size).toBe(1);
  expect(other.all(MAIN)[0]).toMatchObject({ trouble: 'It answered 500', address: `localhost:${ear.port}/…` });
  // What was put down before a stop goes out after it.
  answer = 204;
  db.query('INSERT INTO notices (id, listener, said) VALUES (?, ?, ?)').run('msg_kept', id, heard[0]!.body);
  new Notices(db, store, (post) => post, () => 'Rain').resume();
  await until(() => heard.length === 4 && other.all(MAIN)[0]!.trouble === null);
  expect(heard[3]!.headers.get('webhook-id')).toBe('msg_kept');
});

test('one that is taken away while it waits to be tried again hears no more', async () => {
  let calls = 0;
  const deaf = Bun.serve({ port: 0, fetch: () => { calls += 1; return new Response('', { status: 500 }); } });
  const patient = new Notices(db, store, (post) => post, () => 'Rain', [60_000]);
  const own = patient.add(MAIN, `http://localhost:${deaf.port}/hook`, true)!.id;
  const count = () => (db.query('SELECT count(*) AS n FROM notices WHERE listener = ?').get(own) as { n: number }).n;
  const release = store.list('release').find(({ post, state: how, kind }) => post === 'post-fast' && how === 'live' && kind === 'publish')!;
  patient.reached(release);
  patient.reached(release);
  await until(() => calls === 1);
  expect(count()).toBeGreaterThanOrEqual(2);
  expect(patient.remove(MAIN, own)).toBe(true);
  await until(() => !patient.busy && !other.busy);
  expect([calls, count()]).toEqual([1, 0]);
  void deaf.stop(true);
});

test('a chat is given a line in its own words, and only for what is new', async () => {
  const real = globalThis.fetch;
  const sent: [string, any][] = [];
  const chats = ['https://hooks.slack.com/services/T/B/x', 'https://discord.com/api/webhooks/1/x', 'https://open.feishu.cn/open-apis/bot/v2/hook/x'];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (!chats.includes(String(url))) return real(url, init);
    sent.push([String(url), JSON.parse(init.body as string)]);
    return String(url).includes('feishu') ? Response.json({ code: 19024, msg: 'Key Words Not Found' }) : new Response('ok');
  }) as typeof fetch;
  try {
    const ids = chats.map((url) => { const one = other.add(MAIN, url, true)!; expect(one.secret).toBeNull(); return one.id; });
    expect(other.add(MAIN, chats[0]!)).toBeNull();
    apply('post-loud', { title: '@everyone <b> & co', slug: 'loud', lang: 'en' }, 'create');
    say('post-loud', 'Hey.');
    await out('post-loud');
    await until(() => sent.length >= 3);
    expect(sent.find(([url]) => url.includes('slack'))![1]).toEqual({ text: `@everyone &lt;b&gt; &amp; co\n${origin}/read/loud` });
    expect(sent.find(([url]) => url.includes('discord'))![1]).toEqual({ content: `@everyone <b> & co\n${origin}/read/loud`, allowed_mentions: { parse: [] } });
    expect(sent.find(([url]) => url.includes('feishu'))![1]).toMatchObject({ msg_type: 'text' });
    await until(() => other.all(MAIN).find(({ name }) => name === '飞书')!.trouble === 'It answered 19024 Key Words Not Found');
    for (const one of ids) other.remove(MAIN, one);
    const count = sent.length;
    say('post-loud', 'Hey you.');
    await out('post-loud');
    expect(sent).toHaveLength(count);
  } finally { globalThis.fetch = real; }
});

test('only somebody who runs the place sets one, and an agent that may', async () => {
  expect((await fetch(`${origin}/api/sites/${MAIN}/notices`, { method: 'POST', body: '{"url":"https://example.com"}' })).status).toBe(401);
  // One that somebody else added does not get into the owner's network.
  heard.length = 0;
  const theirs = other.add(MAIN, `${address}/theirs`)!;
  expect(await other.test(MAIN, theirs.id)).toBe('It did not answer');
  expect(heard).toHaveLength(0);
  other.remove(MAIN, theirs.id);
  expect(other.add(MAIN, 'file:///etc/passwd')).toBeNull();
  expect(await other.test('space-other', id)).toBeUndefined();
  heard.length = 0;
  expect(await other.test(MAIN, id)).toBeNull();
  expect(types()).toEqual(['test']);
  const { key } = app.auth.addAgent('Quill', 'publish')!;
  const call = async (args: object) => (await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'connect_site', arguments: args } }) })).json() as any).result;
  expect((await call({ notify: 'http://127.0.0.1:9/x' })).isError).toBeTrue();
  expect(JSON.parse((await call({ stop_notifying: id })).content[0].text).notifies).toEqual([]);
});
