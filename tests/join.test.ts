// The way in by a link: straight to writing where it is for that, and otherwise
// after the owner said yes. The link is the same whatever it is for.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import type { GuestDoor, Knock } from '#core/shared/protocol.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const port = 4798;
const origin = `http://localhost:${port}`;
const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(() => { void server.stop(true); });

const call = async (method: string, path: string, body?: object, as = '') => {
  const answer = await fetch(origin + path, { method, headers: { origin, ...(as ? { cookie: as } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: answer.status, cookie: (answer.headers.get('set-cookie') ?? '').split(';')[0]!, said: await answer.json().catch(() => ({})) as Record<string, unknown> };
};
const owner = (await call('POST', '/api/login/link', { code: new URL(app.auth.makeLink()).hash.slice(1) })).cookie;
let made = 0;
const post = (title: string): string => {
  const id = `post-${made += 1}`;
  app.store.apply({ id: `change-${made}`, model: 'post', record: id, op: 'create', set: { title, space: 'default', slug: id, lang: 'en' }, at: new Date().toISOString() }, 'owner');
  return id;
};
const linkOf = async (id: string, anew = false) => (await call('POST', `/api/posts/${id}/link`, { anew }, owner)).said.key as string;
const share = async (id: string, how: object, as = owner) => await call('POST', `/api/posts/${id}/share`, { open: true, ...how }, as);
const at = (key: string, way = '', body?: object, as = '') => call(body ? 'POST' : 'GET', `/api/note/${key}${way}`, body, as);
const waiting = (): Knock[] => app.knocks.waiting();
const may = async (id: string, as: string) => ((await call('GET', '/api/me', undefined, as)).said.places as Record<string, { may: string }>)[id]?.may;

test('one link, whatever it is for, until another one is asked for', async () => {
  const id = post('A walk');
  const key = await linkOf(id);
  expect(await linkOf(id)).toBe(key);
  expect(app.store.get('post', id)!.shared).toBeNull();
  for (const how of [{ remarks: false }, { remarks: true }, { write: true }, { open: false }, { write: true }, { code: true }]) {
    await share(id, how);
    expect((await call('POST', `/api/posts/${id}/link`, {}, owner)).said.key).toBe(key);
  }
  const code = app.store.get('post', id)!.shared!.code;
  const next = await linkOf(id, true);
  expect([next === key, app.store.get('post', id)!.shared!.key === next, app.store.get('post', id)!.shared!.code === code]).toEqual([false, true, false]);
  expect([(await at(key)).status, (await at(key, '/join', { name: 'Mia' })).status, (await fetch(`${origin}/n/${key}`)).status]).toEqual([404, 404, 404]);
});

test('whoever has a link to write gives a name and writes', async () => {
  const id = post('The harbour');
  const key = await linkOf(id);
  await share(id, { write: true });
  const door = await at(key);
  expect([door.status, door.said]).toMatchObject([403, { error: 'join', title: 'The harbour', isIn: false, me: null, asked: null }]);
  expect((await at(key, '/join', { name: ' ' })).said).toEqual({ error: 'name' });
  // The margin is for those who are in, too.
  expect((await at(key, '/remarks', { id: crypto.randomUUID(), name: 'Mia', text: 'Hi' })).status).toBe(404);
  const came = await at(key, '/join', { name: ' Mia ', avatar: '/face/7.svg' });
  expect([came.status, came.said, await may(id, came.cookie)]).toEqual([201, { to: { post: id } }, 'write']);
  const me = await call('GET', '/api/me', undefined, came.cookie);
  expect(me.said).toMatchObject({ in: true, owner: false, person: { name: 'Mia', avatar: '/face/7.svg', isNew: false } });
  // The same link leads them back in, and makes nobody new.
  const many = app.people.all().length;
  expect((await at(key, '', undefined, came.cookie)).said).toEqual({ to: { post: id } });
  expect((await at(key, '/join', {}, came.cookie)).said).toEqual({ to: { post: id } });
  expect(app.people.all()).toHaveLength(many);
  // Nobody has the owner's browser fetch a picture from wherever they like.
  const far = await at(key, '/join', { name: 'Far', avatar: 'https://elsewhere.example/me.png' });
  expect(((await call('GET', '/api/me', undefined, far.cookie)).said.person as { avatar: string }).avatar).toStartWith('/face/');
  // What the link is for next is about who comes next.
  await share(id, { remarks: false });
  expect(await may(id, came.cookie)).toBe('write');
  expect((await at(key, '/join', { name: 'Leo' })).status).toBe(403);
});

test('only the owner opens it to write, and a code is asked for first', async () => {
  const id = post('Ferry times');
  const key = await linkOf(id);
  const nora = app.auth.startSession(new Request(origin), (app.people.invite('nora@example.com', { may: 'publish' }) as { id: string }).id).split(';')[0]!;
  expect((await share(id, { write: true }, nora)).status).toBe(403);
  expect((await share(id, { remarks: true }, nora)).status).toBe(200);
  await share(id, { write: true, code: true });
  expect((await at(key)).said).toMatchObject({ error: 'code' });
  expect(JSON.stringify((await at(key)).said)).not.toContain('Ferry');
  expect((await at(key, '/join', { name: 'Mia' })).said).toEqual({ error: 'code' });
  const pass = (await at(key, '/open', { code: app.store.get('post', id)!.shared!.code })).cookie;
  expect((await at(key, '', undefined, pass)).said).toMatchObject({ error: 'join', title: 'Ferry times' });
  expect((await at(key, '/join', { name: 'Mia' }, pass)).status).toBe(201);
});

test('whoever asks waits, and goes in when the owner says yes', async () => {
  const id = post('Not for everybody');
  const key = await linkOf(id);
  const door = (await at(key)).said as unknown as GuestDoor;
  expect(door).toMatchObject({ error: 'ask', asked: null });
  // Not a word of what it is.
  expect(JSON.stringify(door)).not.toContain('Not for');
  expect(await (await fetch(`${origin}/n/${key}`)).text()).not.toContain('Not for');
  expect((await at(key, '/ask', { name: '' })).said).toEqual({ error: 'name' });

  const asked = await at(key, '/ask', { name: 'Leo' });
  expect([asked.status, asked.said]).toEqual([201, { asked: 'waits' }]);
  const leo = asked.cookie;
  // Asked twice is asked once, and nobody is in yet.
  await at(key, '/ask', { name: 'Leo' }, leo);
  expect(waiting().map(({ name, place }) => [name, place])).toEqual([['Leo', id]]);
  expect((await at(key, '/join', {}, leo)).status).toBe(403);
  expect((await at(key, '', undefined, leo)).said).toMatchObject({ error: 'ask', asked: 'waits', me: 'Leo' });

  // The answer is the owner's.
  expect((await call('POST', `/api/knocks/${waiting()[0]!.id}/yes`, { may: 'write' })).status).toBe(401);
  expect((await call('POST', `/api/knocks/${waiting()[0]!.id}/yes`, { may: 'publish' }, owner)).status).toBe(400);
  expect((await call('POST', `/api/knocks/${waiting()[0]!.id}/yes`, { may: 'suggest' }, owner)).status).toBe(200);
  expect(waiting()).toEqual([]);
  expect((await at(key, '', undefined, leo)).said).toMatchObject({ asked: 'yes' });
  // Nobody else goes in on it.
  expect((await at(key, '/join', { name: 'Leo' })).status).toBe(403);
  const came = await at(key, '/join', {}, leo);
  expect([came.said, await may(id, came.cookie)]).toEqual([{ to: { post: id } }, 'suggest']);
  // Once.
  expect((await at(key, '/join', {}, leo)).status).toBe(403);
});

test('a no stays one, and an open link needs no yes', async () => {
  const id = post('Doors');
  const key = await linkOf(id);
  const [ann, ben] = [(await at(key, '/ask', { name: 'Ann' })).cookie, (await at(key, '/ask', { name: 'Ben' })).cookie];
  const of = (name: string) => waiting().find((knock) => knock.name === name)!.id;
  expect((await call('POST', `/api/knocks/${of('Ann')}/no`, {}, owner)).status).toBe(200);
  expect((await at(key, '/ask', { name: 'Ann' }, ann)).said).toEqual({ asked: 'no' });
  expect(waiting().map(({ name }) => name)).toEqual(['Ben']);
  await share(id, { write: true });
  expect((await at(key, '/ask', { name: 'Cy' })).status).toBe(409);
  // By the name they waited under.
  const came = await at(key, '/join', {}, ben);
  expect([came.status, await may(id, came.cookie), waiting()]).toEqual([201, 'write', []]);
  expect((await at(key, '/join', { name: 'Ann' }, ann)).status).toBe(201);
});

test('from reading somebody asks to write, and somebody who is in asks as who they are', async () => {
  const [id, other] = [post('Rain'), post('Snow')];
  const [key, more] = [await linkOf(id), await linkOf(other)];
  await share(id, { remarks: true });
  const kim = (await at(key, '/ask', { name: 'Kim' })).cookie;
  expect((await at(key, '', undefined, kim)).said).toMatchObject({ asked: 'waits', me: 'Kim', note: { title: 'Rain' } });
  await call('POST', `/api/knocks/${waiting()[0]!.id}/yes`, {}, owner);
  expect((await at(key, '', undefined, kim)).said).toMatchObject({ asked: 'yes' });
  const { cookie } = await at(key, '/join', {}, kim);
  expect(await may(id, cookie)).toBe('write');
  // Somewhere else, with the session they have by now.
  expect((await at(more, '', undefined, cookie)).said).toMatchObject({ error: 'ask', isIn: true, me: 'Kim' });
  await at(more, '/ask', { name: 'Somebody else' }, cookie);
  expect(waiting().map(({ name }) => name)).toEqual(['Kim']);
  await call('POST', `/api/knocks/${waiting()[0]!.id}/yes`, {}, owner);
  expect([await may(other, cookie), (await at(more, '', undefined, cookie)).said]).toEqual(['write', { to: { post: other } }]);
});

test('those who are gone leave nothing behind, and nobody fills the door', async () => {
  const id = post('Crowds');
  const key = await linkOf(id);
  const guest = (await at(key, '/ask', { name: 'Zoe' })).cookie;
  await call('POST', `/api/knocks/${waiting()[0]!.id}/yes`, {}, owner);
  const zoe = app.people.all().find(({ name }) => name === 'Zoe')!;
  expect(zoe.waits).toBeGreaterThan(0);
  await call('DELETE', `/api/people/${zoe.id}`, undefined, owner);
  expect((await at(key, '/join', {}, guest)).status).toBe(403);
  let last = 0;
  for (let tries = 0; tries < 70 && last !== 429; tries += 1) last = (await at(key, '/ask', { name: `N${tries}` })).status;
  expect(last).toBe(429);
  expect(waiting().length).toBeLessThanOrEqual(50);
});
