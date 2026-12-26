// What takes the room, and what is done about it. Nothing that anybody could still want may go.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as Y from 'yjs';

import type { App } from '#core/server/app.ts';
import type { Use } from '#core/shared/usage.ts';
import { Place, write } from './fakes.ts';

const at = new Place();
beforeAll(() => at.start());
afterAll(() => at.stop());

const app = () => at.up!.app as App;
const ask = async (method: string, path: string, body?: unknown) => (await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie: at.cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
const look = async () => await (await ask('GET', 'storage/usage')).json() as Use;
let made = 0;
/** A file of so many bytes, unlike any other. */
const file = async (size = 1000, type = 'video/mp4') => {
  const bytes = new Uint8Array(size).fill(made += 1);
  const { url } = await (await fetch(`${at.origin}/api/media`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie, 'content-type': type }, body: bytes })).json() as { url: string };
  return url;
};
const nameOf = (url: string) => url.split('/').at(-1)!;
const there = (url: string) => existsSync(join(at.folder, 'media', nameOf(url)));
const post = (id: string, fields: object = {}, space = 'default') => app().store.add('post', id, { title: id, slug: id, space, ...fields });
/** Puts a figure at the end of a text. */
const show = (body: string, src: string, attrs: Record<string, unknown> = {}) => {
  const doc = app().store.doc(body);
  const before = Y.encodeStateVector(doc);
  const figure = new Y.XmlElement('figure');
  figure.setAttribute('src', src);
  for (const [name, value] of Object.entries(attrs)) figure.setAttribute(name, value as string);
  doc.getXmlFragment('default').push([figure]);
  app().store.write(body, Y.encodeStateAsUpdate(doc, before));
};
const drop = (body: string) => {
  const doc = app().store.doc(body);
  const before = Y.encodeStateVector(doc);
  doc.getXmlFragment('default').delete(0, 1);
  app().store.write(body, Y.encodeStateAsUpdate(doc, before));
};
/** As if all of them had been here for long. */
const age = () => app().store.db.query("UPDATE files SET at = '2020-01-01T00:00:00.000Z'").run();

test('each post, each space and what belongs to neither', async () => {
  app().store.add('space', 'space-notes', { name: 'Notes', kind: 'notes' });
  const [cover, film, shared, both, icon] = [await file(100, 'image/png'), await file(5000), await file(700), await file(30, 'image/png'), await file(9, 'image/png')];
  post('post-one', { shareImage: cover });
  post('post-two');
  post('post-three', {}, 'space-notes');
  show('post-one', film);
  show('post-one', shared);
  show('post-two:en', shared);
  // In a list, as a gallery has them.
  show('post-three', '', { pictures: [{ src: both }] });
  app().store.set('settings', 'settings', { logo: icon });
  const use = await look();
  expect(use.spaces.map(({ id, files, bytes }) => [id, files, bytes])).toEqual([['default', 3, 5800], ['space-notes', 1, 30]]);
  expect(use.spaces[0]!.posts).toEqual([
    { id: 'post-one', files: 3, bytes: 5800, kinds: { image: 100, video: 5700 }, past: 0 },
    { id: 'post-two', files: 1, bytes: 700, kinds: { video: 700 }, past: 0 },
  ]);
  expect([use.rest, use.unused, use.trash]).toEqual([{ files: 1, bytes: 9 }, { files: 0, bytes: 0 }, { files: 0, bytes: 0 }]);
});

test('only what nobody can want any more goes', async () => {
  const kept = {
    text: await file(), version: await file(), cover: await file(1000, 'image/png'), trash: await file(), thrownVersion: await file(), code: await file(), remark: await file(), face: await file(1000, 'image/png'), live: await file(), said: await file(), shown: await file(), tag: await file(1000, 'image/png'), tagBefore: await file(1000, 'image/png'),
  };
  const { store, files } = app();
  post('post-keeps', { shareImage: kept.cover });
  show('post-keeps', kept.version);
  store.putBy('post-keeps', 'owner');
  drop('post-keeps');
  show('post-keeps', kept.text);
  // A cover that was replaced can be had back from the history.
  store.apply({ id: 'tx-cover', model: 'post', record: 'post-keeps', op: 'update', set: { shareImage: '' }, at: new Date().toISOString() } as never);
  // And so can what stood behind the name of a tag.
  store.add('tag', 'tag-keeps', { name: 'Kept', slug: 'kept', image: kept.tagBefore });
  store.apply({ id: 'tx-tag', model: 'tag', record: 'tag-keeps', op: 'update', set: { image: kept.tag }, at: new Date().toISOString() } as never);
  // Some blocks are text, with addresses in it.
  const doc = store.doc('post-keeps');
  const before = Y.encodeStateVector(doc);
  write(doc, `cover: ${kept.code}`);
  store.write('post-keeps', Y.encodeStateAsUpdate(doc, before));
  store.add('remark', 'remark-one', { post: 'post-keeps', body: 'post-keeps', text: `see ${kept.remark}` });
  store.db.query('UPDATE people SET avatar = ?').run(kept.face);
  store.db.query("INSERT INTO people (id, name, email, created_at, avatar) VALUES ('p', 'P', 'p@example.com', '', ?)").run(kept.face);
  store.db.query("INSERT INTO published (post, space, release, slug, content, at) VALUES ('post-keeps', 'default', 'r', 'keeps', ?, '')").run(JSON.stringify({ html: `<video src="${kept.live}">` }));
  store.db.query("INSERT INTO speech_wholes (key, name, seconds, parts) VALUES ('k', ?, 1, '[]')").run(nameOf(kept.said));
  // Named by a widget whose page is not made yet, as after bringing files back.
  await files.keepOwn('text/html', new TextEncoder().encode(`<video src="${kept.shown}"></video>`));
  post('post-thrown');
  show('post-thrown', kept.thrownVersion);
  store.putBy('post-thrown', 'owner');
  drop('post-thrown');
  show('post-thrown', kept.trash);
  store.apply({ id: 'tx-throw', model: 'post', record: 'post-thrown', op: 'delete', set: {}, at: new Date().toISOString() } as never);
  const idle = [await file(2000), await file(2000, 'image/png')];

  // New ones may still be on their way into a text.
  expect((await look())).toMatchObject({ unused: { files: 2, bytes: 4000 }, trash: { files: 2 }, advice: { unused: { files: 0 } } });
  expect(await (await ask('DELETE', 'storage/unused')).json()).toEqual({ files: 0, bytes: 0 });
  age();
  // Sent once more, it is meant to be used.
  const again = new Uint8Array(2000).fill(made);
  await fetch(`${at.origin}/api/media`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie, 'content-type': 'image/png' }, body: again });
  expect((await look()).advice.unused).toEqual({ files: 1, bytes: 2000 });
  expect(await (await ask('DELETE', 'storage/unused')).json()).toEqual({ files: 1, bytes: 2000 });
  expect(idle.map(there)).toEqual([false, true]);
  expect(Object.entries(kept).filter(([, url]) => !there(url)).map(([name]) => name)).toEqual([]);
  expect((await fetch(`${at.origin}${new URL(idle[0]!, at.origin).pathname}`)).status).toBe(404);

  // Once the trash is empty, what was only in there is nobody's.
  store.forget('post-thrown');
  age();
  await ask('DELETE', 'storage/unused');
  expect([kept.trash, kept.thrownVersion, kept.text, kept.version].map(there)).toEqual([false, false, true, true]);
});

test('nobody but the owner takes files away', async () => {
  const { cookie } = await at.invite({ may: 'publish' });
  expect((await fetch(`${at.origin}/api/storage/unused`, { method: 'DELETE', headers: { origin: at.origin, cookie } })).status).toBe(403);
});

/** A picture no page needs in this size: smooth, with some grain. */
async function picture(w: number, h: number): Promise<Uint8Array<ArrayBuffer>> {
  // A bitmap, which is quickly written.
  const row = Math.ceil(w * 3 / 4) * 4;
  const bytes = new Uint8Array(54 + row * h);
  const view = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d]);
  for (const [place, value] of [[2, bytes.length], [10, 54], [14, 40], [18, w], [22, h], [34, row * h]] as const) view.setUint32(place, value, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  let grain = 1;
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) for (let part = 0; part < 3; part += 1) { grain = (grain * 16807) % 2147483647; bytes[54 + y * row + x * 3 + part] = (x * 255 / w + part * y * 60 / h) % 230 + grain % 24; }
  return await new Bun.Image(bytes).jpeg({ quality: 95 }).bytes() as Uint8Array<ArrayBuffer>;
}

test('a picture is made smaller where it lies, and nobody has to call it anything else', async () => {
  const jpeg = await picture(3000, 2000);
  expect(jpeg.length).toBeGreaterThan(800_000);
  const { files, store } = app();
  // From before pictures were made smaller as they came in.
  const kept = await files.keep(new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } }), undefined, true) as { url: string };
  const url = at.origin + kept.url;
  post('post-photo');
  show('post-photo', url);
  const rev = store.body('post-photo').rev;
  const [size] = [files.all().find(({ name }) => name === nameOf(url))!.size];
  expect((await look()).advice.pictures).toEqual({ files: 1, bytes: size });
  expect((await (await ask('POST', 'storage/lean')).json() as { leaning: object }).leaning).toEqual({ done: 0, of: 1, saved: 0 });
  // While it goes on nothing is taken away.
  expect((await ask('DELETE', 'storage/unused')).status).toBe(409);
  while (files.busy) await Bun.sleep(5);
  const got = await fetch(url);
  const less = await got.bytes();
  expect([got.headers.get('content-type'), got.headers.get('content-length')]).toEqual(['image/webp', String(less.length)]);
  expect(less.length).toBeLessThan(size * 0.8);
  expect(await new Bun.Image(less).metadata()).toMatchObject({ width: 2400, height: 1600, format: 'webp' });
  expect(files.storage().saved).toBe(size - less.length);
  expect(store.body('post-photo').rev).toBe(rev);
  expect((await look()).advice.pictures.files).toBe(0);
  expect(readdirSync(join(at.folder, 'media')).filter((name) => name.startsWith('.') && name !== '.small')).toEqual([]);
  // What is taken home says what it is.
  const out = Buffer.from(await (await ask('GET', 'export')).arrayBuffer()).toString('latin1');
  expect(out).toContain(`media/${nameOf(url).replace('.jpg', '.webp')}`);
  expect(out).not.toContain(nameOf(url));

  // A list from before it, as out of a backup, is put right by what lies there.
  store.db.query('UPDATE files SET size = ?, lean = NULL WHERE name = ?').run(size, nameOf(url));
  at.stop();
  await at.start();
  const back = await fetch(url);
  expect([back.headers.get('content-type'), (await back.bytes()).length]).toEqual(['image/webp', less.length]);
});

test('an agent sees what takes the room and can make pictures smaller', async () => {
  const { key, agent } = await (await ask('POST', 'agents', { name: 'Wren', may: 'write' })).json() as { key: string; agent: { id: string } };
  await ask('PATCH', `agents/${agent.id}`, { may: 'publish', without: [] });
  const use = async (input: object) => await (await fetch(`${at.origin}/v1/connect_storage`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(input) })).json() as Record<string, any>;
  const said = await use({});
  expect(said.takes.spaces.map(({ space }: { space: string }) => space)).toContain('Notes');
  expect(said.takes.largest_posts[0]).toMatchObject({ post: expect.any(String), title: expect.any(String), bytes: expect.any(Number) });
  expect('takes' in await use({ shrink: true })).toBe(false);
});
