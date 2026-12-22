// The addresses the server answers, and who opens which.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { owner, publishes, reads, runs, writes } from '../src/server/doors/door.ts';
import { Place } from './fakes.ts';

const at = new Place();
const ask = (path: string, method = 'GET', body?: unknown, cookie = at.cookie) =>
  fetch(at.origin + path, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start(); });
afterAll(() => at.stop());

/** Answered before anybody is signed in, or for a site and a guest, who have a key to one thing. */
const OPEN = /^\/api\/(?:me$|login\/|note\/|site\/)/u;

test('every address of the app says who may, and lets nobody else in', async () => {
  const rights = new Set<unknown>([owner, runs, publishes, writes, reads]);
  const routes = at.up!.app.routes as { method: string; path: string; handler: unknown }[];
  const behind = Map.groupBy(routes.filter(({ method, path }) => method !== 'ALL' && path.startsWith('/api/') && !OPEN.test(path)), ({ method, path }) => `${method} ${path}`);
  expect(behind.size).toBeGreaterThan(50);
  expect([...behind].filter(([, handlers]) => !rights.has(handlers[0]!.handler)).map(([what]) => what)).toEqual([]);

  const needs = (what: string) => behind.get(what)?.[0]?.handler;
  expect(needs('POST /api/people')).toBe(owner);
  expect(needs('POST /api/agents')).toBe(owner);
  expect(needs('PUT /api/storage')).toBe(runs);
  expect(needs('POST /api/posts/:id/publish')).toBe(publishes);
  expect(needs('POST /api/media')).toBe(writes);

  // The same from outside, for somebody who may only read.
  const { cookie } = await at.invite({ may: 'read' });
  for (const [what, handlers] of behind) {
    const [method, path] = what.split(' ') as [string, string];
    const address = path.replace(/:version\{[^}]*\}+/u, '1').replace(/:\w+(?:\{.*\})?/gu, 'x');
    expect([what, (await ask(address, method, method === 'GET' ? undefined : {}, '')).status]).toEqual([what, 401]);
    if (handlers[0]!.handler !== reads) expect([what, (await ask(address, method, method === 'GET' ? undefined : {}, cookie)).status]).toEqual([what, 403]);
  }
});

test('an address that is not there, and one that is asked in a way it does not know', async () => {
  expect((await ask('/api/nothing')).status).toBe(404);
  expect((await ask('/api/nothing', 'POST', {})).status).toBe(404);
  const wrong = await ask('/api/storage', 'PATCH', {});
  expect([wrong.status, wrong.headers.get('allow')]).toEqual([405, 'GET, HEAD, PUT, DELETE']);
  expect((await ask('/read/no-such-post')).status).toBe(404);
  expect((await ask('/p/abc')).status).toBe(200);
  // Nobody who wants a picture is helped by the app's page.
  for (const path of ['/media', '/media/none.png', '/media/a/b.png', '/widget', '/draft', '/n']) expect([path, (await ask(path)).status]).toEqual([path, 404]);
});

test('what cannot be read is taken as nothing said', async () => {
  for (const body of ['', 'not json', 'null', '7']) {
    const answer = await fetch(`${at.origin}/api/agents`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie }, body });
    expect([body, answer.status]).toEqual([body, 400]);
  }
});

test('HEAD says of a file what GET does, and how long it is', async () => {
  const film = crypto.getRandomValues(new Uint8Array(5000));
  const kept = await fetch(`${at.origin}/api/media`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie, 'content-type': 'video/mp4' }, body: film });
  const { url } = await kept.json() as { url: string };
  const [head, get] = [await fetch(url, { method: 'HEAD' }), await fetch(url)];
  expect(head.status).toBe(200);
  expect(head.headers.get('content-length')).toBe('5000');
  expect(head.headers.get('content-type')).toBe(get.headers.get('content-type'));
  expect((await get.arrayBuffer()).byteLength).toBe(5000);
});
