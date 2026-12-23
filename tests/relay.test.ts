import { afterAll, expect, test } from 'bun:test';

import { Relay } from '../demo/relay.ts';
import { configFrom, type Config } from '../src/server/config.ts';
import { Photos } from '../src/server/photos.ts';

const asked: string[] = [];
let status = 200;
const photo = { id: 'one', width: 6000, height: 4000, color: '#26404d', alt_description: 'waves', description: null, likes: 12, urls: { raw: 'https://images.unsplash.com/photo-1?ixid=M3w', full: 'x' }, links: { html: 'x', download_location: 'https://api.unsplash.com/photos/one/download?ixid=M3w' }, user: { name: 'Ada', bio: 'x', links: { html: 'https://unsplash.com/@ada' } } };
const unsplash = Bun.serve({ port: 0, fetch(request) {
  const { pathname, search } = new URL(request.url);
  asked.push(`${pathname}${search}`);
  if (request.headers.get('authorization') !== 'Client-ID photo-key') return new Response(null, { status: 401 });
  if (status !== 200) return new Response('Rate Limit Exceeded', { status });
  return Response.json(pathname.endsWith('/download') ? { url: 'x' } : pathname.startsWith('/search') ? { total: 9, total_pages: 2, results: [photo] } : [photo]);
} });
let ahead = 0;
const relay = (key = 'photo-key') => new Relay(key, unsplash.url.origin, () => Date.now() + ahead);
const one = relay();
const server = Bun.serve({ port: 0, fetch: (request) => one.answer(request, request.headers.get('x-from') ?? 'one') });
const ask = (path: string, from = 'one', method = 'GET') => fetch(`${server.url.origin}/unsplash${path}`, { method, headers: { 'x-from': from } });
afterAll(() => { void unsplash.stop(true); void server.stop(true); });

test('without a key, pictures come through the one place that has one', async () => {
  expect(configFrom({}, {}).unsplash).toEqual({ key: '', address: 'https://inkstone.tuuhub.com/unsplash' });
  expect(configFrom({}, { UNSPLASH_ACCESS_KEY: 'k' }).unsplash).toEqual({ key: 'k', address: 'https://api.unsplash.com' });
  expect(configFrom({}, { UNSPLASH_ADDRESS: 'off' }).unsplash).toBeNull();

  const photos = new Photos({ unsplash: { key: '', address: `${server.url.origin}/unsplash` } } as Config);
  const answer = await photos.search('Sea');
  expect(answer).toMatchObject({ ok: true, more: true, photos: [{ alt: 'waves', by: { name: 'Ada' } }] });
  expect(asked).toEqual(['/search/photos?query=sea&page=1&per_page=24']);
  photos.use(answer.ok ? answer.photos[0]!.src : '');
  for (let wait = 0; asked.length < 2 && wait < 100; wait += 1) await Bun.sleep(10);
  expect(asked[1]).toBe('/photos/one/download?ixid=M3w');
});

test('it passes on what is shown and nothing else', async () => {
  asked.length = 0;
  const said = await (await ask('/photos?page=1&client_id=mine&order_by=x')).json() as object[];
  expect(Object.keys(said[0]!)).toEqual(['width', 'height', 'color', 'alt_description', 'description', 'urls', 'links', 'user']);
  expect(JSON.stringify(said)).not.toContain('photo-key');
  expect(asked).toEqual(['/photos?page=1&per_page=24']);
  for (const path of ['/me', '/users/ada', '/photos/one', '/photos/..%2Fme/download', '/search/photos', '/search/users?query=a']) expect([path, (await ask(path)).status]).toEqual([path, 404]);
  expect((await ask('/photos', 'one', 'POST')).status).toBe(405);
  expect(asked).toHaveLength(1);
});

test('the same is asked once, and nobody takes it all', async () => {
  asked.length = 0;
  await Promise.all(Array.from({ length: 5 }, (_, at) => ask('/search/photos?query=hills', `many-${at}`)));
  expect(asked).toHaveLength(1);
  const seen = [];
  for (let at = 0; at < 101; at += 1) seen.push((await ask(`/search/photos?query=word${at}`, 'greedy')).status);
  expect([seen.filter((status) => status === 200).length, seen.at(-1)]).toEqual([100, 429]);
  // What is known costs nothing, and others are as free as before.
  expect((await ask('/search/photos?query=word1', 'greedy')).status).toBe(200);
  expect((await ask('/search/photos?query=other', 'modest')).status).toBe(200);
  ahead += 61 * 60_000;
  expect((await ask('/search/photos?query=later', 'greedy')).status).toBe(200);
});

test('once Unsplash has had enough it is left alone, and the demo shows its own', async () => {
  status = 403;
  asked.length = 0;
  expect((await ask('/search/photos?query=full')).status).toBe(429);
  expect((await ask('/search/photos?query=again')).status).toBe(429);
  expect(asked).toHaveLength(1);
  status = 200;
  const own = { src: '/media/own.jpg', w: 1, h: 1, color: '', alt: '', by: { name: 'Bo', url: '' }, words: 'rain' };
  const photos = new Photos({ unsplash: one.reachedBy('visitor'), ready: { read: () => null, photos: [own] } });
  expect(await photos.search('rain')).toMatchObject({ ok: true, photos: [{ src: '/media/own.jpg' }] });
  ahead += 6 * 60_000;
  expect(await photos.search('rain')).toMatchObject({ ok: true, photos: [{ by: { name: 'Ada' } }] });
  // Nothing is asked before somebody looks for something.
  expect(await photos.search('')).toMatchObject({ ok: true, photos: [{ src: '/media/own.jpg' }] });

  const wrong = await relay('wrong').answer(new Request('http://here/unsplash/photos'), 'one');
  expect([wrong.status, await wrong.json()]).toEqual([401, { error: 'key' }]);
});
