// Where files lie. Against a small bucket made here, or against a real one:
// S3_TEST='{"endpoint":"…","bucket":"…","key":"…","secret":"…"}' bun test tests/storage.test.ts

import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-files-'));
process.env.DATA_DIR ??= folder;
const { Files } = await import('#core/server/files.ts');
const { Folder, openDatabase } = await import('#core/server/machine.ts');
const { NEW } = await import('#core/shared/model.ts');
const { moveIn } = await import('#core/server/home.ts');
const { packedIn } = await import('#core/server/packed.ts');
const { Store } = await import('#core/server/store.ts');
const { Texts } = await import('#core/server/text.ts');
const { bucketFrom, regionOf } = await import('#core/server/s3.ts');

interface Kept { body: Uint8Array; type: string }
const kept = new Map<string, Kept>();
let down = false;
const REGION = 'eu-test-1';
const error = (status: number, code: string, more = '') => new Response(`<Error><Code>${code}</Code>${more}</Error>`, { status });
const bucket = Bun.serve({ port: 0, async fetch(request) {
  const { pathname } = new URL(request.url);
  const [, name, ...rest] = pathname.split('/');
  const key = rest.join('/');
  if (down) return error(503, 'SlowDown');
  if (name === 'open') return kept.has(key) ? new Response(kept.get(key)!.body as never) : new Response(null, { status: 404 });
  const by = request.headers.get('authorization')?.match(/Credential=([^/]+)\/\d+\/([^/]+)\/s3\/aws4_request/u);
  if (by?.[1] !== 'inkkey') return error(403, 'InvalidAccessKeyId');
  if (by[2] !== REGION) return error(400, 'AuthorizationHeaderMalformed', `<Region>${REGION}</Region>`);
  if (name !== 'ink-files') return error(404, 'NoSuchBucket');
  if (request.method === 'PUT') {
    if (!request.headers.get('content-length')) return error(411, 'MissingContentLength');
    const body = await request.bytes();
    if (createHash('sha256').update(body).digest('hex') !== request.headers.get('x-amz-content-sha256')) return error(400, 'XAmzContentSHA256Mismatch');
    kept.set(key, { body, type: request.headers.get('content-type')! });
    return new Response();
  }
  if (request.method === 'DELETE') { kept.delete(key); return new Response(null, { status: 204 }); }
  const file = kept.get(key);
  if (!file) return error(404, 'NoSuchKey');
  const part = request.headers.get('range')?.match(/^bytes=(\d+)-(\d+)$/u);
  return new Response(file.body.slice(part ? Number(part[1]) : 0, part ? Number(part[2]) + 1 : undefined) as never, { status: part ? 206 : 200 });
} });
afterAll(() => { void bucket.stop(true); });

const real = process.env.S3_TEST ? JSON.parse(process.env.S3_TEST) as Record<string, string> : null;
const good = real ?? { endpoint: `http://127.0.0.1:${bucket.port}`, bucket: 'ink-files', key: 'inkkey', secret: 'inksecret123' };
const origin = 'https://write.example.com';
let rooms = 0;

function room(fixed: Parameters<typeof bucketFrom>[0] | null = null, counted = false) {
  const place = join(folder, `room-${rooms += 1}`);
  const db = Object.assign(openDatabase(':memory:'), { counted });
  const files = new Files(db, new Folder(place), fixed && bucketFrom(fixed) as never, origin);
  const keep = (body: BodyInit, type: string, limit?: number) => files.keep(new Response(body, { headers: { 'Content-Type': type } }), limit);
  const read = async (url: string, range?: string) => files.serve(url.split('/').at(-1)!, new Request(origin, { headers: range ? { Range: range } : {} }));
  return { place, db, files, keep, read, there: () => readdirSync(place) };
}
const address = (answer: object) => { if (!('url' in answer)) throw new Error(JSON.stringify(answer)); return String(answer.url); };
/** Not the same twice, as a real bucket remembers. */
const bytes = (size: number) => { const all = new Uint8Array(size); for (let at = 0; at < size; at += 65536) crypto.getRandomValues(all.subarray(at, Math.min(size, at + 65536))); return all; };

test('a bucket is read out of what people have at hand', () => {
  const from = (endpoint: string, more: object = {}) => bucketFrom({ endpoint, bucket: 'ink', key: 'k', secret: 's', ...more }) as { address: string; region: string };
  const short = (endpoint: string, more?: object) => { const { address: at, region } = from(endpoint, more); return [at, region]; };
  expect(short('https://abc.r2.cloudflarestorage.com')).toEqual(['https://abc.r2.cloudflarestorage.com/ink', 'auto']);
  expect(short('abc.r2.cloudflarestorage.com/ink', { bucket: '' })).toEqual(['https://abc.r2.cloudflarestorage.com/ink', 'auto']);
  expect(short('https://s3.eu-west-2.amazonaws.com')).toEqual(['https://s3.eu-west-2.amazonaws.com/ink', 'eu-west-2']);
  expect(short('https://ink.s3.us-west-004.backblazeb2.com')).toEqual(['https://ink.s3.us-west-004.backblazeb2.com', 'us-west-004']);
  expect(short('https://oss-cn-hangzhou.aliyuncs.com')).toEqual(['https://ink.oss-cn-hangzhou.aliyuncs.com', 'cn-hangzhou']);
  expect(short('https://cos.ap-shanghai.myqcloud.com')).toEqual(['https://ink.cos.ap-shanghai.myqcloud.com', 'ap-shanghai']);
  expect(short('http://minio:9000', { region: 'home' })).toEqual(['http://minio:9000/ink', 'home']);
  expect(regionOf('s3.amazonaws.com')).toBe('us-east-1');
  expect(bucketFrom({ endpoint: 'https://a.example', bucket: 'ink', key: 'k', secret: 's', prefix: '/blog/files/' })).toMatchObject({ prefix: 'blog/files/' });
  expect([{ endpoint: '' }, { bucket: '' }, { bucket: 'other', endpoint: 'https://a.example/ink' }, { prefix: '../up' }, { key: '' }, { secret: ' ' }, { public: 'a b' }]
    .map((wrong) => bucketFrom({ endpoint: 'https://a.example', bucket: 'ink', key: 'k', secret: 's', ...wrong }))).toEqual(['endpoint', 'bucket', 'endpoint', 'prefix', 'key', 'secret', 'public']);
});

test('papers are taken away under their own name, and never as another kind', async () => {
  const { files, keep } = room();
  const url = address(await keep('%PDF-1.7', 'application/pdf'));
  expect(url).toEndWith('.pdf');
  const called = async (at: string) => (await files.serve(at.split('/').at(-1)!.split('?')[0]!, new Request(`${origin}${at}`))).headers.get('content-disposition');
  const as = async (name: string) => { const said = await called(`${url}?name=${encodeURIComponent(name)}`); return decodeURIComponent(said!.replace("attachment; filename*=UTF-8''", '')); };
  expect(await as('雨 季 (1).pdf')).toBe('雨 季 (1).pdf');
  expect(await as('setup.exe')).toBe('setup.pdf');
  expect(await as('../a\r\nX: "b".pdf')).toBe('..aX: "b".pdf');
  expect(await called(url)).toBe("attachment; filename*=UTF-8''file.pdf");
  // Pictures are still looked at where they are, and a page is still no file.
  expect(await called(address(await keep('123', 'image/png')))).toBeNull();
  expect(await keep('<script>', 'text/html')).toMatchObject({ status: 415 });
});

test('without a bucket files lie in the folder, and those from before are known', async () => {
  const { files, keep, read, there, place } = room();
  const url = address(await keep('0123456789', 'video/mp4'));
  expect(url).toMatch(/^\/media\/[a-f0-9]{32}\.mp4$/u);
  expect(address(await keep('0123456789', 'video/mp4'))).toBe(url);
  expect(there()).toEqual([url.slice(7)]);
  const part = await read(url, 'bytes=2-4');
  expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, 'bytes 2-4/10', '234']);
  expect(await keep('0123456789', 'video/mp4', 9)).toMatchObject({ status: 413 });
  expect(await keep('', 'image/png')).toMatchObject({ status: 413 });
  expect(there()).toHaveLength(1);
  const old = `${'a'.repeat(32)}.png`;
  writeFileSync(join(place, old), 'old');
  files.learn(new Folder(place).list());
  expect(files.storage()).toMatchObject({ bucket: null, files: 2, bytes: 13, elsewhere: 0 });
  expect(await (await read(old)).text()).toBe('old');
});

test('a bucket is tried first, then takes what comes, whole and in parts', async () => {
  const { files, keep, read, there } = room();
  expect(await files.connect({ ...good, prefix: 'one' })).toBeNull();
  const storage = files.storage();
  expect(storage.bucket).toMatchObject({ prefix: 'one/', key: good.key, fixed: false });
  expect(JSON.stringify(storage)).not.toContain(good.secret);
  // More than one buffer of any server on the way.
  const film = bytes(9_000_001);
  const url = address(await keep(film, 'video/mp4'));
  expect(there()).toEqual([]);
  const whole = await read(url);
  expect([whole.status, whole.headers.get('content-type'), whole.headers.get('content-length')]).toEqual([200, 'video/mp4', '9000001']);
  expect(Bun.hash(await whole.bytes())).toBe(Bun.hash(film));
  const end = await read(url, 'bytes=-5');
  expect([end.status, end.headers.get('content-range'), [...await end.bytes()]]).toEqual([206, 'bytes 8999996-9000000/9000001', [...film.slice(-5)]]);
  expect((await read(url, 'bytes=9000001-')).status).toBe(416);
  expect((await read(`${'0'.repeat(32)}.png`)).status).toBe(404);
  expect(await new Response(await (await files.open(url.slice(7)))!.stream()).bytes()).toHaveLength(9_000_001);
});

test('what comes out of a bucket goes on with its length, so that a cache on the way can cut it', async () => {
  const { files, keep, there, place } = room();
  expect(await files.connect({ ...good, prefix: 'length' })).toBeNull();
  const [film, picture] = [bytes(9_000_001), bytes(70_000)];
  const [long, short] = [address(await keep(film, 'video/mp4')), address(await keep(picture, 'video/mp4'))];
  const server = Bun.serve({ port: 0, fetch: (request) => files.serve(new URL(request.url).pathname.split('/').at(-1)!, request) });
  try {
    const ask = async (url: string, range?: string) => {
      const answer = await fetch(new URL(url, server.url), { headers: range ? { Range: range } : {} });
      return { status: answer.status, length: answer.headers.get('content-length'), hash: Bun.hash(await answer.bytes()) };
    };
    // Twice at once: one copy does for both.
    const both = await Promise.all([ask(long), ask(long)]);
    for (const one of both) expect(one).toEqual({ status: 200, length: '9000001', hash: Bun.hash(film) });
    expect(there()).toHaveLength(1);
    expect(await ask(short)).toEqual({ status: 200, length: '70000', hash: Bun.hash(picture) });
    expect(await ask(long, 'bytes=0-1')).toEqual({ status: 206, length: '2', hash: Bun.hash(film.slice(0, 2)) });
    expect(await ask(long, 'bytes=1-')).toMatchObject({ status: 206, hash: Bun.hash(film.slice(1)) });
    expect(there()).toHaveLength(1);
    // Left behind by a server that stopped, a day ago and just now.
    const ground = new Folder(place);
    utimesSync(join(place, there()[0]!), new Date(0), new Date(0));
    writeFileSync(join(place, `.${crypto.randomUUID()}`), 'new');
    ground.sweep();
    expect(there()).toHaveLength(1);
    expect(ground.list()).toEqual([]);
  } finally {
    await server.stop(true);
  }
});

test('what a bucket does not like is said by name', async () => {
  const { files } = room();
  expect(await files.connect({ ...good, bucket: 'no-such-bucket-here' })).toMatchObject(real ? {} : { field: 'bucket' });
  expect(await files.connect({ ...good, key: 'wrongkey' })).toMatchObject(real ? {} : { field: 'key' });
  expect(await files.connect({ ...good, secret: '' })).toEqual({ field: 'secret' });
  expect(await files.connect({ ...good, endpoint: 'http://127.0.0.1:9' })).toEqual({ trouble: 'unreachable' });
  expect(await files.connect({ ...good, public: 'http://127.0.0.1:9' })).toEqual({ trouble: 'public' });
  expect(files.storage().bucket).toBeNull();
});

test('files move in and out again, and an address in a text stays what it was', async () => {
  const { files, keep, read, there, db } = room();
  const pages = await Promise.all([1, 2, 3].map(async (n) => address(await keep(bytes(1000 * n), 'image/png'))));
  await files.connect({ ...good, prefix: 'two' });
  expect(files.storage()).toMatchObject({ files: 3, elsewhere: 3 });
  const moved = () => new Promise<void>((resolve) => { if (!files.move(resolve)) resolve(); });
  await moved();
  expect(files.storage()).toMatchObject({ elsewhere: 0, moving: null, failed: 0 });
  expect(there()).toEqual([]);
  for (const page of pages) expect((await read(page)).status).toBe(200);

  // A change to the one there is needs no secret, another place does.
  expect(await files.connect({ ...good, secret: '', prefix: 'two' })).toBeNull();
  expect(await files.connect({ ...good, secret: '', endpoint: 'https://elsewhere.example' })).toEqual({ field: 'secret' });

  files.leave();
  expect(files.storage()).toMatchObject({ bucket: null, elsewhere: 3 });
  expect((await read(pages[0]!)).status).toBe(200);
  await moved();
  expect(there()).toHaveLength(3);
  expect((await read(pages[2]!)).headers.get('content-length')).toBe('3000');
  // Nothing of ours is left there, so its keys are not kept.
  expect(db.query('SELECT * FROM buckets').all()).toEqual([]);
});

test('what comes back out of a bucket is given no more room than there is', async () => {
  const { files, keep } = room();
  await files.connect({ ...good, prefix: 'much' });
  for (const n of [1, 2, 3]) address(await keep(bytes(1000 * n), 'image/png'));
  files.leave();
  Object.assign((files as unknown as { ground: object }).ground, { most: 3500 });
  // All of them together are not held against what may lie here.
  expect(files.storage()).toMatchObject({ bytes: 6000, elsewhere: 3 });
  expect(files.storage().most).toBeUndefined();
  await new Promise<void>((resolve) => { files.move(resolve); });
  const { failed, elsewhere, bytes: all } = files.storage();
  expect([failed > 0 && failed < 3, elsewhere, all]).toEqual([true, failed, 6000]);
  expect(files.all().filter(({ place }) => place === 'here').reduce((sum, { size }) => sum + size, 0)).toBeLessThanOrEqual(3500);
});

test('what comes back out of a bucket and what is put there meanwhile are not both given the last of the room', async () => {
  const { files, keep } = room();
  await files.connect({ ...good, prefix: 'late' });
  address(await keep(bytes(3000), 'image/png'));
  files.leave();
  const { ground } = files as unknown as { ground: { most?: number; take: (...given: unknown[]) => Promise<unknown> } };
  ground.most = 3500;
  const take = ground.take.bind(ground);
  let first = true;
  ground.take = async (...given) => {
    const coming = await take(...given);
    if (first) { first = false; address(await keep(bytes(2000), 'image/png')); }
    return coming;
  };
  await new Promise<void>((resolve) => { files.move(resolve); });
  expect(files.storage()).toMatchObject({ failed: 1, elsewhere: 1, bytes: 5000 });
  expect(files.all().filter(({ place }) => place === 'here').map(({ size }) => size)).toEqual([2000]);
});

test('what lies here is added up once, however many files come back or are sent once more', async () => {
  const { db, files, keep } = room(null, true);
  await files.connect({ ...good, prefix: 'many' });
  const all = [1, 2, 3, 4, 5].map((n) => bytes(100 * n));
  for (const one of all) address(await keep(one, 'image/png'));
  files.leave();
  Object.assign((files as unknown as { ground: object }).ground, { most: 10_000 });
  const query = db.query.bind(db);
  let sums = 0;
  (db as { query: unknown }).query = (sql: string) => { if (sql.includes('SUM(size)')) sums += 1; return query(sql); };
  await new Promise<void>((resolve) => { files.move(resolve); });
  for (const one of all) address(await keep(one, 'image/png'));
  address(await keep(bytes(50), 'image/png'));
  expect(sums).toBeLessThanOrEqual(1);
  expect(packedIn(db).get<number>('lying')!.it).toBe(1550);
});

test('one looks at what takes the room, and goes back to a bucket from before', async () => {
  const { files, keep, there } = room();
  for (const [size, type] of [[10, 'image/png'], [20, 'image/avif'], [300, 'video/mp4'], [40, 'audio/mpeg']] as const) address(await keep(bytes(size), type));
  expect(files.storage()).toMatchObject({ files: 4, bytes: 370, kinds: { image: 30, video: 300, audio: 40, other: 0 }, buckets: [], bucket: null });
  for (const prefix of ['none', 'first', 'second']) {
    await files.connect({ ...good, prefix });
    if (prefix !== 'none') address(await keep(bytes(20), 'image/png'));
  }
  const known = () => files.storage().buckets;
  expect(known().map(({ prefix, used }) => [prefix, used])).toEqual([['none/', false], ['first/', false], ['second/', true]]);
  expect(JSON.stringify(known())).not.toContain(good.secret);
  expect(await files.use(known()[1]!.id)).toBeNull();
  // One that has nothing in it is not remembered longer than it is used, nor the key to it.
  expect(known().map(({ prefix, used }) => [prefix, used])).toEqual([['first/', true], ['second/', false]]);
  address(await keep(bytes(20), 'image/png'));
  expect(there()).toHaveLength(4);
  files.leave();
  expect(known().map(({ used }) => used)).toEqual([false, false]);
  expect(await files.use('nowhere')).toBeUndefined();
  // One that does not answer any more is not put to use.
  if (real) return;
  down = true;
  expect(await files.use(known()[0]!.id)).not.toBeNull();
  down = false;
  expect(files.storage().bucket).toBeNull();
});

test('a bucket of the server itself is one of those to choose from', async () => {
  const { files, keep } = room({ region: REGION, ...good, prefix: 'set' });
  expect(files.storage()).toMatchObject({ bucket: { prefix: 'set/', fixed: true }, buckets: [{ prefix: 'set/', used: true }] });
  await files.connect({ ...good, prefix: 'mine' });
  address(await keep(bytes(1), 'image/png'));
  const { buckets } = files.storage();
  expect(buckets.map(({ prefix, used }) => [prefix, used])).toEqual([['set/', false], ['mine/', true]]);
  expect(await files.use(buckets[0]!.id)).toBeNull();
  expect(files.storage()).toMatchObject({ bucket: { prefix: 'set/', fixed: true }, buckets: [{ used: true }, { used: false }] });
});

test('a database older than its files finds them again', async () => {
  const one = room();
  await one.files.connect({ ...good, prefix: 'three' });
  const url = address(await one.keep(bytes(20), 'image/webp'));
  const two = room({ ...good, prefix: 'three', region: one.files.storage().bucket!.region });
  expect(two.files.storage()).toMatchObject({ files: 0, bucket: { fixed: true } });
  expect((await two.read(url)).status).toBe(200);
  expect(two.files.storage().files).toBe(1);
});

test.skipIf(Boolean(real))('readers get files from the bucket itself, once they lie there and it is open', async () => {
  const { files, keep } = room();
  const here = `${origin}${address(await keep(bytes(10), 'image/png'))}`;
  expect(await files.connect({ ...good, prefix: 'four', public: `http://127.0.0.1:${bucket.port}/open/` })).toBeNull();
  const there = `${origin}${address(await keep(bytes(10), 'image/png'))}`;
  const post = files.outside({ html: `<img src="${here}"><img src="${there}">`, shareImage: there });
  const open = `http://127.0.0.1:${bucket.port}/open/four/${there.split('/').at(-1)}`;
  expect(post).toEqual({ html: `<img src="${here}"><img src="${open}">`, shareImage: open });
  expect((await fetch(open)).status).toBe(200);
});

test.skipIf(Boolean(real))('while the bucket is away nothing is lost or taken for gone', async () => {
  const { files, keep, read, there } = room();
  const old = address(await keep(bytes(30), 'image/png'));
  await files.connect({ ...good, prefix: 'five' });
  const url = address(await keep(bytes(40), 'image/png'));
  down = true;
  try {
    expect((await read(url)).status).toBe(502);
    await expect(keep(bytes(50), 'image/png')).rejects.toThrow();
    await new Promise<void>((resolve) => { files.move(resolve); });
    expect(files.storage()).toMatchObject({ failed: 1, elsewhere: 1 });
    expect((await read(old)).status).toBe(200);
  } finally {
    down = false;
  }
  expect((await read(url)).status).toBe(200);
  expect(there()).toEqual([old.slice(7)]);
});


test('at another address every file is named by the new one, and nothing else changes', async () => {
  const { db, keep } = room();
  const store = new Store(db);
  const texts = new Texts([]);
  const url = address(await keep(bytes(10), 'image/png'));
  const [old, now] = [`http://localhost:4680${url}`, `${origin}${url}`];
  const strange = `https://other.example/media/${'b'.repeat(32)}.png`;
  store.set('settings', 'settings', { logo: old }, 'owner');
  store.add('post', 'a-walk', { ...NEW.post, title: 'A walk', slug: 'walk', shareImage: old } as never);
  const markdown = (at: string) => `![one](${at})\n\n[to it](${at}) and **on**\n\n![two](${strange})`;
  const doc = new Y.Doc();
  store.write('a-walk', texts.difference(doc, texts.piece(markdown(old)))!);
  const { rev } = store.body('a-walk');
  store.set('post', 'a-walk', { live: { bodies: { 'a-walk': rev } } as never });
  const frame = (at: string) => `<iframe src="${at}/widget/${'c'.repeat(32)}.jsx"></iframe><img src="${at}${url}">`;
  moveIn(store, 'http://localhost:4680');
  db.query("INSERT INTO published (post, space, release, slug, content, at) VALUES ('a-walk', 'default', 'r1', 'walk', ?, '')").run(JSON.stringify(frame('http://localhost:4680')));
  moveIn(store, origin);
  expect(JSON.parse(db.query<{ content: string }, []>('SELECT content FROM published').get()!.content)).toBe(frame(origin));
  expect(store.settings.logo).toBe(now);
  expect(store.get('post', 'a-walk')!.shareImage).toBe(now);
  expect(texts.toMarkdown(texts.read(store.doc('a-walk'))).trim()).toBe(markdown(now));
  // Readers have what is there, so there is nothing new to send out.
  expect(store.get('post', 'a-walk')!.live!.bodies['a-walk']).toBe(store.body('a-walk').rev);
  const last = store.last();
  moveIn(store, origin);
  expect(store.last()).toBe(last);
  moveIn(store, 'https://new.example');
  expect(store.settings.logo).toBe(`https://new.example${url}`);
});

test('a picture has a few points of itself to stand in for it, once a browser has made them', async () => {
  const { files, keep } = room();
  const { url } = await keep('a picture', 'image/jpeg') as { url: string };
  const name = url.split('/').at(-1)!;
  const small = new Uint8Array([...Buffer.from('RIFF\x10\0\0\0WEBP', 'latin1'), 1, 2, 3]);
  expect(files.preview(name).status).toBe(204);
  expect(files.keepPreview(name, Buffer.from('<svg onload="alert(1)"/>'))).toBe(false);
  expect(files.keepPreview(name, new Uint8Array([...small, ...new Uint8Array(5000)]))).toBe(false);
  expect(files.keepPreview(name, small)).toBe(true);
  // The first one stays: an address never changes what it means.
  files.keepPreview(name, new Uint8Array([...small, 4]));
  const answer = files.preview(name);
  expect(answer.headers.get('content-type')).toBe('image/webp');
  expect(answer.headers.get('cache-control')).toContain('immutable');
  expect(new Uint8Array(await answer.arrayBuffer())).toEqual(small);
  // And none for what is not here.
  const other = `${'a'.repeat(32)}.png`;
  files.keepPreview(other, small);
  expect(files.preview(other).status).toBe(204);
});

test('a picture is kept without where it was taken, whoever sends it', async () => {
  const { keep, read } = room();
  const picture = Buffer.from(`GIF89a${'\x01\0\x01\0\0\0\0'}!\xfe\x06SECRET\0;`, 'latin1').toString('latin1');
  const url = address(await keep(Uint8Array.from(picture, (letter) => letter.charCodeAt(0)), 'image/gif'));
  expect(await (await read(url)).text()).toBe('GIF89a\x01\0\x01\0\0\0\0;');
});
