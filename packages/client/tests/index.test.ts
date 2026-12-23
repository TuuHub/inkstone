import { afterAll, beforeEach, expect, test } from 'bun:test';

import { inkstone, InkstoneError } from '../src/index.ts';

type Said = { status: number; body?: unknown; text?: string };
let next: Said[] = [];
let heard: { path: string; key: string | null; once: string | null; body: unknown }[] = [];
beforeEach(() => { next = []; heard = []; });
const server = Bun.serve({ port: 0, async fetch(request) {
  heard.push({ path: new URL(request.url).pathname, key: request.headers.get('authorization'), once: request.headers.get('idempotency-key'), body: await request.json() });
  const { status, body, text } = next.shift() ?? { status: 200, body: {} };
  return text === undefined ? Response.json(body, { status }) : new Response(text, { status });
} });
afterAll(() => void server.stop(true));
const ink = inkstone({ url: `http://localhost:${server.port}/ink`, key: 'ink_k' });
const wrong = (asked: Promise<unknown>) => asked.then(() => { throw new Error('It was done'); }, (error: unknown) => error as InkstoneError);

test('an operation is a function, and what it answers is what it gives', async () => {
  next = [{ status: 200, body: { total: 1, posts: [{ title: 'Rain' }] } }, { status: 200, body: { spaces: [] } }];
  const { posts } = await ink.list_posts({ status: 'draft' });
  expect(posts[0]!.title).toBe('Rain');
  await ink.list_spaces();
  expect(heard.map(({ path, key, body }) => [path, key, body])).toEqual([['/ink/v1/list_posts', 'Bearer ink_k', { status: 'draft' }], ['/ink/v1/list_spaces', 'Bearer ink_k', {}]]);
});

test('it can be handed around like any other value', async () => {
  expect(await Promise.resolve(ink)).toBe(ink);
  expect(String((ink as unknown as Record<symbol, unknown>)[Symbol.iterator])).toBe('undefined');
  expect(heard).toEqual([]);
});

test('what was not done is thrown, with a word for the script and a sentence for people', async () => {
  next = [{ status: 404, body: { error: 'missing', message: 'There is no post "x".' } }, { status: 202, body: { done: false, waits_for_the_owner: true, message: 'The owner has been asked.' } }, { status: 500, text: '<h1>Oh</h1>' }];
  const missing = await wrong(ink.read_post({ post: 'x' }));
  expect(missing).toBeInstanceOf(InkstoneError);
  expect([missing.code, missing.status, missing.message]).toEqual(['missing', 404, 'There is no post "x".']);
  const waits = await wrong(ink.set_settings({ name: 'Mine' }));
  expect([waits.code, waits.status, waits.message]).toEqual(['waits', 202, 'The owner has been asked.']);
  // Whatever stands in front of it has words of its own.
  const other = await wrong(ink.list_tags());
  expect([other.code, other.status]).toEqual(['unreachable', 500]);
  expect(other.message).toEndWith('/ink answered 500');
});

test('it asks again when nobody was there, as the same request', async () => {
  next = [{ status: 502, text: 'Bad gateway' }, { status: 200, body: { id: '1' } }, { status: 200, body: { id: '2' } }, { status: 200, body: { id: '3' } }];
  expect((await ink.create_post({ title: 'Rain' })).id).toBe('1');
  await ink.create_post({ title: 'Rain' });
  await ink.create_post({ title: 'Rain' }, { once: 'rain-2026-12-23' });
  const [first, again, second, named] = heard.map(({ once }) => once);
  expect(again).toBe(first!);
  expect(second).not.toBe(first!);
  expect(named).toBe('rain-2026-12-23');
});

test('whoever stops waiting is not kept', async () => {
  next = Array.from({ length: 4 }, () => ({ status: 503, text: '' }));
  const began = performance.now();
  expect((await wrong(ink.list_posts({}, { signal: AbortSignal.timeout(50) }))).name).toBe('TimeoutError');
  expect(performance.now() - began).toBeLessThan(400);
  expect(heard).toHaveLength(1);
  // Also before anybody is asked.
  expect((await wrong(ink.list_posts({}, { signal: AbortSignal.abort() }))).name).toBe('AbortError');
  expect(heard).toHaveLength(1);
});

test('what does not fit is found before it is sent', () => {
  // Read by the type check only.
  const never = async () => {
    // @ts-expect-error A stage has four names.
    await ink.set_post({ post: 'rain', stage: 'redy' });
    // @ts-expect-error A post has to be named.
    await ink.publish_post({});
    // @ts-expect-error There is no such operation.
    await ink.fly();
    const { issues, title, ...post } = await ink.create_post({ title: 'Rain' });
    const level: 'stop' | 'warn' | undefined = issues[0]?.level;
    // @ts-expect-error A post has no such field.
    return [level, title, post.titel];
  };
  expect(never).toBeFunction();
});
