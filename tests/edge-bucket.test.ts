// Files at the edge: small ones, ones that go through the bucket, ones that break off, parts of them, and
// all of them at once.

import { afterEach, expect, test } from 'bun:test';

import { first, quiet, shut } from './edge-person.ts';
import type { Edge } from './edge.ts';

afterEach(shut);

const bytes = (size: number, seed = 1) => { const made = new Uint8Array(size); for (let at = 0; at < size; at += 1) made[at] = (at * 31 + seed + (at >> 8)) & 255; return made; };
/** As a browser sends a file: with its length. */
const film = { 'content-type': 'video/mp4' };
const left = (world: Edge) => [...world.bucket.objects.keys()].filter((key) => key.startsWith('coming/'));

for (const [name, size] of [['a small', 1000], ['a large', 20 * 1024 * 1024]] as const) {
  test(`${name} file goes up, comes back whole and in part, and leaves nothing on the way`, async () => {
    const { world, me } = await first();
    const sent = bytes(size);
    const kept = await me.ask('POST', '/api/media', sent, film);
    expect(kept.status).toBe(201);
    const url = new URL(kept.data.url).pathname;
    await world.sleep();
    const whole = await me.ask('GET', url);
    expect([whole.status, Bun.hash(whole.bytes)]).toEqual([200, Bun.hash(sent)]);
    for (const [range, from, to] of [['bytes=0-99', 0, 100], ['bytes=-10', size - 10, size], [`bytes=${size - 5}-`, size - 5, size]] as const) {
      const part = await me.ask('GET', url, undefined, { range });
      expect([range, part.status, part.headers.get('content-range'), Bun.hash(part.bytes)]).toEqual([range, 206, `bytes ${from}-${to - 1}/${size}`, Bun.hash(sent.slice(from, to))]);
    }
    expect((await me.ask('GET', url, undefined, { range: `bytes=${size}-` })).status).toBe(416);
    expect((await me.ask('HEAD', url)).status).toBe(200);
    expect(left(world)).toEqual([]);
    quiet(world);
  });
}

test('a large file that does not say how long it is goes into the bucket in parts', async () => {
  const { world, me } = await first();
  const sent = bytes(20 * 1024 * 1024, 3);
  let at = 0;
  const body = new ReadableStream<Uint8Array>({ pull(to) { if (at < sent.length) to.enqueue(sent.slice(at, at += 700_001)); else to.close(); } });
  const answer = await me.ask('POST', '/api/media', body, film);
  expect([answer.status, world.bucket.count('complete'), world.bucket.open, left(world)]).toEqual([201, 1, 0, []]);
  expect(Bun.hash((await me.ask('GET', new URL(answer.data.url).pathname)).bytes)).toBe(Bun.hash(sent));
  quiet(world);
});

test('one that is shorter than it said leaves nothing', async () => {
  const { world, me } = await first();
  const part = bytes(9 * 1024 * 1024);
  const answer = await world.request('/api/media', { method: 'POST', headers: { cookie: me.cookie, origin: world.origin, 'content-type': 'video/mp4', 'content-length': String(part.length * 2) }, body: new ReadableStream({ start(to) { to.enqueue(part); to.close(); } }) });
  expect(answer.status).toBeGreaterThanOrEqual(400);
  expect([left(world), world.bucket.objects.size]).toEqual([[], 0]);
});

test('one whose line breaks off leaves nothing', async () => {
  const { world, me } = await first();
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({ pull(to) { if (sent < 3) { sent += 1; to.enqueue(bytes(4 * 1024 * 1024)); } else to.error(new Error('the line broke')); } });
  const answer = await world.request('/api/media', { method: 'POST', headers: { cookie: me.cookie, origin: world.origin, 'content-type': 'video/mp4', 'content-length': String(40 * 1024 * 1024) }, body });
  expect(answer.status).toBeGreaterThanOrEqual(400);
  expect([left(world), world.bucket.objects.size]).toEqual([[], 0]);
});

for (const at of ['put', 'get', 'delete'] as const) {
  test(`a bucket that fails at ${at} while a large file comes leaves nothing for ever`, async () => {
    const { world, me } = await first();
    let failed = false;
    world.fault = (call) => (!failed && call.kind === 'r2' && call.op === at ? (failed = true, new Error(`${at}: internal error`)) : false);
    const answer = await me.ask('POST', '/api/media', bytes(9 * 1024 * 1024), film);
    expect(failed).toBe(true);
    world.fault = null;
    // The page tries again, a sleeper wakes, and a day passes: by then nothing half done is left.
    await me.ask('POST', '/api/media', bytes(9 * 1024 * 1024, 2), film);
    await world.sleep();
    await world.advance(25 * 3_600_000);
    await me.ask('GET', '/api/me');
    expect([answer.status >= 400 || at === 'delete', left(world)]).toEqual([true, []]);
  });
}

test('a deploy while a large file is on its way leaves nothing for ever', async () => {
  const { world, me } = await first();
  world.fault = (call) => (call.kind === 'r2' && call.op === 'get' ? 'die' : false);
  await me.ask('POST', '/api/media', bytes(9 * 1024 * 1024), film);
  world.fault = null;
  await world.advance(25 * 3_600_000);
  await me.ask('POST', '/api/media', bytes(9 * 1024 * 1024, 2), film);
  await world.advance(25 * 3_600_000);
  expect(left(world)).toEqual([]);
});

// Each file is one of the 1,000 calls to Cloudflare's own services that the Free plan allows an event.
for (const count of [60, 950]) {
  test(`an export with ${count} files holds them all`, async () => {
    const { world, me } = await first();
    const names: string[] = [];
    for (let at = 0; at < count; at += 1) {
      const kept = await me.ask('POST', '/api/media', new TextEncoder().encode(`png number ${at}`), { 'content-type': 'image/png' });
      names.push(new URL(kept.data.url).pathname);
    }
    const tool = await me.agent();
    const made = await tool('create_post', { title: 'All of them', markdown: names.map((name) => `![](${world.origin}${name})`).join('\n\n') });
    expect(made.error).toBeNull();
    const out = await me.ask('GET', '/api/export');
    expect(out.status).toBe(200);
    // A text, what all of it is, and the files. Their names stand in the text as well, so they are counted.
    const held = (zip: Uint8Array) => Buffer.from(zip).readUInt16LE(zip.length - 12);
    expect(held(out.bytes)).toBe(count + 2);
    // One that is gone from the bucket is left out, and the rest is there.
    world.bucket.objects.delete(names[0]!.slice('/media/'.length));
    expect(held((await me.ask('GET', '/api/export')).bytes)).toBe(count + 1);
    quiet(world);
  }, 60_000);
}
