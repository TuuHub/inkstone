// Files at the edge: what goes into the bound bucket and comes out of it, what is
// left behind when something stops halfway, and that the way past the object
// answers as the object does.

import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';

import { FakeR2 } from './r2.ts';
import edge, { Inkstone } from '#core/server/edge.ts';
import { zip } from '#core/server/export.ts';

const HOME = 'https://ink.example.workers.dev';
const MB = 1024 * 1024;
const DAY = 24 * 60 * 60_000;

function library(r2 = new FakeR2()) {
  const db = new Database(':memory:', { strict: true });
  const stored = new Map<string, unknown>();
  const sql = { exec: (text: string, ...given: any[]) => {
    if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
    const rows = db.query(text).all(...given) as Record<string, unknown>[];
    return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
  } };
  const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined, get: async (key: string) => stored.get(key), put: async (key: string, value: unknown) => { stored.set(key, value); } }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
  const env = { MEDIA: r2, ASSETS: { fetch: async () => new Response('<html></html>') }, LINK_KEY: 'rain on the roof', ORIGIN: HOME, INKSTONE: { idFromName: () => 'one', get: (): unknown => object } };
  const object = new Inkstone(state as never, env as never);
  const app = (object as any).app;
  const rows = () => db.query<{ name: string }, []>('SELECT name FROM files ORDER BY name').all().map(({ name }) => name);
  return { r2, db, object, env, app, files: app.files, rows, stored };
}

/** As a browser or a server sends one, with or without saying how long it is. */
function sent(bytes: Uint8Array, type = 'video/mp4', said = true): Request {
  let at = 0;
  const body = new ReadableStream<Uint8Array>({ pull(to) { if (at >= bytes.length) return to.close(); to.enqueue(bytes.slice(at, at += 700_001)); } });
  return new Request(`${HOME}/api/media`, { method: 'POST', body, headers: { 'content-type': type, ...(said ? { 'content-length': String(bytes.length) } : {}) }, duplex: 'half' } as RequestInit);
}
const filled = (length: number, seed: number) => Uint8Array.from({ length }, (_, at) => (at * 31 + seed + (at >> 13)) % 251);
const nameOf = (bytes: Uint8Array, ending = 'mp4') => `${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.${ending}`;
const stays = (r2: FakeR2) => [...r2.objects.keys()].sort();

test('a large file that does not say how long it is goes in, in parts', async () => {
  const at = library();
  for (const length of [8 * MB, 8 * MB + 1, 49 * MB]) {
    const bytes = filled(length, length % 97);
    expect(await at.files.keep(sent(bytes, 'video/mp4', false))).toMatchObject({ url: `/media/${nameOf(bytes)}`, size: length });
    expect(Buffer.from(at.r2.objects.get(nameOf(bytes))!.bytes).equals(bytes)).toBe(true);
  }
  expect([stays(at.r2).length, at.r2.open]).toEqual([3, 0]);
  expect(await at.files.keep(sent(filled(20 * MB, 1), 'video/mp4', false), 17 * MB)).toEqual({ error: 'size', status: 413 });
  expect([stays(at.r2).length, at.r2.open]).toEqual([3, 0]);
}, 30_000);

test('one that breaks off on the way leaves nothing', async () => {
  const at = library();
  let sends = 0;
  const body = new ReadableStream<Uint8Array>({ pull(to) { if (++sends > 3) throw new Error('the line is cut'); to.enqueue(new Uint8Array(6 * MB)); } });
  await expect(at.files.keep(new Request(HOME, { method: 'POST', body, headers: { 'content-type': 'video/mp4' }, duplex: 'half' } as RequestInit))).rejects.toThrow('cut');
  expect([stays(at.r2), at.r2.open, at.rows()]).toEqual([[], 0, []]);
});

test('a temporary file that cannot be removed does not fail the upload', async () => {
  const r2 = new FakeR2();
  r2.delete = async () => { throw new Error('not now'); };
  const said = console.error;
  console.error = () => undefined;
  try { expect(await library(r2).files.keep(sent(filled(9 * MB, 2)))).toMatchObject({ size: 9 * MB }); } finally { console.error = said; }
});

test('once a day what was left on its way in goes, and nothing else is touched or taken for its own', async () => {
  const at = library();
  at.r2.page = 2;
  // It may be that of another Inkstone with the same bucket.
  const other = nameOf(filled(10, 3));
  for (const [key, age] of [['coming/old-one', 2 * DAY], ['coming/old-two', 2 * DAY], ['coming/new', 60_000], [other, 9 * DAY], ['not-ours.txt', 9 * DAY]] as const) {
    at.r2.objects.set(key, { bytes: filled(10, 3), uploaded: new Date(Date.now() - age) });
  }
  for (let n = 0; n < 3; n += 1) await at.object.fetch(new Request(`${HOME}/health`));
  await Bun.sleep(50);
  expect(stays(at.r2)).toEqual([other, 'coming/new', 'not-ours.txt'].sort());
  expect(at.rows()).toEqual([]);
  expect(at.r2.asked.filter((what) => what === 'list').length).toBe(2);
  // Woken again the same day, it does not look once more.
  at.r2.asked = [];
  const again = new Inkstone((at.object as any).state, at.env as never);
  await again.fetch(new Request(`${HOME}/health`));
  await Bun.sleep(20);
  expect(at.r2.asked).not.toContain('list');
});

test('a bucket that cannot be looked through fails nothing', async () => {
  const at = library();
  at.r2.list = async () => { throw new Error('no'); };
  const said = console.error;
  console.error = () => undefined;
  try {
    expect((await at.object.fetch(new Request(`${HOME}/health`))).status).toBe(200);
    await Bun.sleep(20);
  } finally { console.error = said; }
});

/** A removal that takes its time. */
function slow(r2: FakeR2) {
  const plain = r2.delete.bind(r2);
  r2.delete = async (keys) => { await Bun.sleep(30); await plain(keys); };
}

test('a file that is being taken away is not written down again by one who looks for it', async () => {
  const at = library();
  const { url } = await at.files.keep(sent(filled(100, 4)));
  const name = url.split('/').at(-1)!;
  slow(at.r2);
  const gone = at.files.drop([name]);
  const found = await at.files.open(name);
  await gone;
  expect([found, at.rows(), stays(at.r2)]).toEqual([null, [], []]);
});

test('it can come in again while two clearings are under way, and is then there', async () => {
  const at = library();
  const bytes = filled(100, 5);
  await at.files.keep(sent(bytes));
  slow(at.r2);
  const first = at.files.drop([nameOf(bytes)]);
  const second = at.files.drop([]);
  await at.files.keep(sent(bytes));
  await Promise.all([first, second]);
  expect([at.rows(), stays(at.r2)]).toEqual([[nameOf(bytes)], [nameOf(bytes)]]);
});

test('widget scripts are not packed at the edge, where Cloudflare does that', async () => {
  const at = library();
  const address = (await at.files.keepOwn('text/javascript', new TextEncoder().encode('console.log(1)'))).replace('/media/', '/widget/');
  for (const accept of ['gzip', 'identity']) {
    const answer = await at.object.fetch(new Request(`${HOME}${address}`, { headers: { 'accept-encoding': accept } }));
    expect([answer.status, answer.headers.get('content-encoding'), await answer.text()]).toEqual([200, null, 'console.log(1)']);
  }
});

test('a small file is read once for an export', async () => {
  let reads = 0;
  const file = (bytes: Uint8Array) => ({ stream: async () => { reads += 1; return new Response(bytes as Uint8Array<ArrayBuffer>).body!; } });
  const whole = async (bytes: Uint8Array) => new Uint8Array(await new Response(zip([{ path: 'a', bytes: file(bytes), at: '2026-01-01' }])).arrayBuffer());
  for (const [length, times] of [[0, 1], [5 * MB, 1], [9 * MB, 2]] as const) {
    reads = 0;
    const bytes = filled(length, 6);
    const out = await whole(bytes);
    expect([reads, Buffer.from(out.subarray(31, 31 + length)).equals(bytes)]).toEqual([times, true]);
  }
});

// --- Past the object ----------------------------------------------------------------

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });

/** All that a reader is told. */
async function said(answer: Response) {
  return { status: answer.status, headers: [...answer.headers].sort(), bytes: Buffer.from(await answer.arrayBuffer()).toString('base64') };
}

const PAST_EXACT = '9'.repeat(40);
const RANGES = ['bytes=0-', 'bytes=0-0', 'bytes=5-9', 'bytes=999-', 'bytes=1000-', 'bytes=-1', 'bytes=-0', 'bytes=-5000', 'bytes=9-5', 'bytes=0-5000', 'bytes=-', 'bytes=0-1,3-4', 'items=0-1', `bytes=${PAST_EXACT}-`, `bytes=0-${PAST_EXACT}`, `bytes=-${PAST_EXACT}`, `bytes=${'9'.repeat(400)}-`, ' bytes=1-2'];

test('the way past the object answers as the object does, and as for a file in a bucket elsewhere', async () => {
  const at = library();
  const names: string[] = [];
  for (const [type, seed] of [['video/mp4', 7], ['video/quicktime', 8], ['application/pdf', 9], ['audio/mpeg', 10]] as const) {
    names.push((await at.files.keep(sent(filled(1000, seed), type))).url.split('/').at(-1));
  }
  names.push((await at.files.keepOwn('text/javascript', filled(1000, 11))).split('/').at(-1));
  // The same bytes under other names, in a bucket that is not bound.
  at.db.query("INSERT INTO buckets (id, address, region, prefix, key, secret, public, used) VALUES ('b', 'https://s3.example/b', 'auto', '', 'k', 's', '', 0)").run();
  const outside = new Map<string, Uint8Array>();
  globalThis.fetch = (async (input: string | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const bytes = outside.get(new URL(request.url).pathname.split('/').at(-1)!);
    if (!bytes) return new Response(null, { status: 404 });
    const [, from, to] = /bytes=(\d+)-(\d+)/u.exec(request.headers.get('range') ?? '') ?? [];
    return new Response(request.method === 'HEAD' ? null : bytes.slice(Number(from ?? 0), to ? Number(to) + 1 : bytes.length) as Uint8Array<ArrayBuffer>, { status: from ? 206 : 200, headers: { 'content-length': String(bytes.length) } });
  }) as typeof fetch;
  const far = names.map((name, nth) => {
    const other = `${String(nth).repeat(32)}.${name.split('.')[1]}`;
    outside.set(other, at.r2.objects.get(name)!.bytes);
    at.db.query("INSERT INTO files (name, size, place, at) VALUES (?, 1000, 'b', ?)").run(other, new Date().toISOString());
    return other;
  });
  const ask = (name: string, method: string, range: string | null, way: 'past' | 'object') => {
    const request = new Request(`${HOME}/media/${name}?name=Paper`, { method, headers: range === null ? {} : { range } });
    return way === 'past' ? edge.fetch(request, at.env as never) : at.object.fetch(request);
  };
  let compared = 0;
  for (const [nth, name] of names.entries()) {
    for (const method of ['GET', 'HEAD']) {
      for (const range of [null, ...RANGES]) {
        const past = await said(await ask(name, method, range, 'past'));
        expect([name, method, range, past]).toEqual([name, method, range, await said(await ask(name, method, range, 'object'))]);
        expect([name, method, range, past]).toEqual([name, method, range, await said(await ask(far[nth]!, method, range, 'past'))]);
        compared += 1;
      }
    }
  }
  expect(compared).toBe(names.length * 2 * (RANGES.length + 1));
  for (const name of ['0'.repeat(32) + '.zzz', 'f'.repeat(32) + '.mp4', 'no.mp4']) {
    for (const method of ['GET', 'HEAD', 'POST']) expect(await said(await ask(name, method, null, 'past'))).toEqual(await said(await ask(name, method, null, 'object')));
  }
});

test('one that goes between the two looks at a part of it, past the object, is not found, as at the object', async () => {
  const at = library();
  const name = (await at.files.keep(sent(filled(100, 12)))).url.split('/').at(-1)!;
  const head = at.r2.head.bind(at.r2);
  at.r2.head = async (key) => { const found = await head(key); at.r2.head = head; at.r2.objects.delete(key); at.db.query('DELETE FROM files').run(); return found; };
  const answer = await edge.fetch(new Request(`${HOME}/media/${name}`, { headers: { range: 'bytes=0-9' } }), at.env as never);
  expect([answer.status, answer.headers.get('cache-control')]).toEqual([404, 'no-store']);
});
