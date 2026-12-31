import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { nameOf, picturesInLine, picturesOf } from '../src/client/sync/offline.ts';

const found = (said: unknown) => [...picturesOf(said)].sort();

test('finds our pictures wherever a text or a record speaks of them, and leaves out film and sound', () => {
  const hash = 'a'.repeat(32);
  expect(found([{ pictures: [{ src: `/media/${hash}.webp` }] }, { made: `<img src="/media/b.jpg">`, bio: 'https://here.example/media/c.png' }, { src: '/media/d.mp4', sound: '/media/e.mp3' }, { avatar: '/face/12.svg' }]))
    .toEqual(['/face/12.svg', `/media/${hash}.webp`, '/media/b.jpg', '/media/c.png']);
});

test('takes the address of another site only where a picture is meant', () => {
  expect(found({ shareImage: 'https://pics.example/a.jpg', url: 'https://site.example/', link: 'https://site.example/b.jpg', src: 'http://old.example/c.jpg' })).toEqual(['https://pics.example/a.jpg']);
});

test('finds the picture of a block that is written as a line, and not where it only leads', () => {
  const found = new Set<string>();
  picturesInLine('[!card title=Test picture=https://pics.example/photo link=https://site.example/] and /media/a.png', ['picture'], found);
  picturesInLine('[!card picture="https://pics.example/b?x=1"]', ['picture'], found);
  picturesInLine('say picture=https://pics.example/no', ['picture'], found);
  expect([...found].sort()).toEqual(['/media/a.png', 'https://pics.example/b?x=1', 'https://pics.example/photo']);
});

test('a photo of Unsplash is kept once for all its sizes, but not for all its cuts', () => {
  const at = 'https://images.unsplash.com/photo-1';
  expect(nameOf(`${at}?w=400&q=75&ixid=x`)).toBe(nameOf(`${at}?w=1600`));
  expect(nameOf(`${at}?w=400&rect=1,2,3,4`)).toBe(`${at}?rect=1,2,3,4`);
  expect(nameOf('https://pics.example/a.jpg?v=2')).toBe('https://pics.example/a.jpg?v=2');
});

/** A worker in front of made-up caches. */
function worker({ offline = {} as Record<string, string>, fetch = (() => Promise.reject(new TypeError('no line'))) as (request: unknown) => Promise<Response> } = {}) {
  const shelves = new Map<string, Map<string, Response>>([['offline', new Map(Object.entries(offline).map(([at, body]) => [at, new Response(body)]))], ['app', new Map()], ['media', new Map()]]);
  const key = (request: string | { url: string }) => { const at = typeof request === 'string' ? request : request.url; return at.startsWith('https://here.example/') ? at.slice('https://here.example'.length) : at; };
  const open = (name: string) => {
    const shelf = shelves.get(name)!;
    return {
      match: async (request: string) => shelf.get(key(request))?.clone(), put: async (request: string, response: Response) => void shelf.set(key(request), response),
      add: async (request: string) => { const answer = await fetch(request); if (!answer.ok) throw new TypeError('bad'); shelf.set(request, answer); },
      keys: async () => [...shelf.keys()].map((at) => ({ url: `https://here.example${at}` })), delete: async (request: { url: string }) => shelf.delete(key(request)),
    };
  };
  const caches = { open: async (name: string) => open(name), match: async (request: string, { cacheName }: { cacheName?: string } = {}) => { for (const name of cacheName ? [cacheName] : shelves.keys()) { const hit = await open(name).match(request); if (hit) return hit; } return undefined; } };
  const heard: Record<string, (event: unknown) => void> = {};
  const self = { addEventListener: (name: string, run: (event: unknown) => void) => { heard[name] = run; }, location: { origin: 'https://here.example' }, skipWaiting() {}, clients: {} };
  new Function('self', 'caches', 'fetch', readFileSync(join(import.meta.dir, '../public/sw.js'), 'utf8'))(self, caches, fetch);
  return {
    shelves,
    async ask(url: string, more: object = {}): Promise<Response | null> {
      let answer: Promise<Response> | null = null;
      const waits: Promise<unknown>[] = [];
      heard.fetch!({ request: { url, method: 'GET', headers: new Headers(), mode: 'cors', destination: '', ...more }, respondWith: (given: Promise<Response>) => { answer = given; }, waitUntil: (given: Promise<unknown>) => waits.push(given) });
      const given = answer && await answer;
      for (let at = 0; at < waits.length; at += 1) await waits[at];
      return given;
    },
  };
}

test('the worker shows what offline mode kept, and asks the network where there is one', async () => {
  const photo = nameOf('https://images.unsplash.com/photo-1?w=900');
  const away = worker({ offline: { '/media/a.jpg': 'ours', [photo]: 'theirs' } });
  expect(await (await away.ask('https://here.example/media/a.jpg'))!.text()).toBe('ours');
  expect(await (await away.ask('https://images.unsplash.com/photo-1?w=48&q=75', { destination: 'image' }))!.text()).toBe('theirs');
  await expect(away.ask('https://pics.example/other.jpg', { destination: 'image' })).rejects.toThrow('no line');
  // Not a picture: none of its business.
  expect(await away.ask('https://api.example/data')).toBeNull();
  const near = worker({ offline: { [photo]: 'theirs' }, fetch: async () => new Response('from there') });
  expect(await (await near.ask('https://images.unsplash.com/photo-1?w=48', { destination: 'image' }))!.text()).toBe('from there');
});

test('without a line the list of the Chinese letters that were needed is still there', async () => {
  let line = true;
  const { ask } = worker({ fetch: async () => { if (!line) throw new Error('no line'); return new Response('@font-face'); } });
  const LIST = 'https://here.example/faces/face-han.css';
  expect(await (await ask(LIST))!.text()).toBe('@font-face');
  line = false;
  expect(await (await ask(LIST))!.text()).toBe('@font-face');
});

test('without a line a small picture is the whole one, where that is here', async () => {
  const kept = worker({ offline: { '/media/a.jpg': 'whole' } });
  expect(await (await kept.ask('https://here.example/media/a.jpg?w=480'))!.text()).toBe('whole');
  const seen = worker();
  seen.shelves.get('media')!.set('/media/b.jpg', new Response('seen'));
  expect(await (await seen.ask('https://here.example/media/b.jpg?w=480'))!.text()).toBe('seen');
  await expect(seen.ask('https://here.example/media/c.jpg?w=480')).rejects.toThrow('no line');
});

test('a new page is kept once all its code is, and until then the one before it stays', async () => {
  let line = 1;
  const page = '<div id="root"></div><script src="/assets/new-1.js"></script><link rel="later" href="/assets/new-2.js">';
  const fetch = async (request: unknown) => {
    const at = typeof request === 'string' ? request : (request as { url: string }).url;
    if (at.endsWith('new-2.js') && line === 1) throw new TypeError('gone');
    return new Response(at.endsWith('/') ? page : at, { headers: { 'content-type': at.endsWith('/') ? 'text/html' : 'text/javascript' } });
  };
  const it = worker({ fetch });
  const app = it.shelves.get('app')!;
  app.set('/', new Response('<div id="root"></div>/assets/old.js')).set('/assets/old.js', new Response('old'));
  expect(await (await it.ask('https://here.example/', { mode: 'navigate' }))!.text()).toBe(page);
  expect([await app.get('/')!.clone().text(), app.has('/assets/old.js')]).toEqual(['<div id="root"></div>/assets/old.js', true]);
  line = 2;
  await it.ask('https://here.example/', { mode: 'navigate' });
  expect([await app.get('/')!.clone().text(), app.has('/assets/new-1.js'), app.has('/assets/new-2.js'), app.has('/assets/old.js')]).toEqual([page, true, true, false]);
});

test('a picture outside Unsplash keeps its query even when the host ends in the same letters', async () => {
  const url = 'https://notunsplash.com/photo?w=48';
  const away = worker({ offline: { [nameOf(url)]: 'small' } });
  expect(await (await away.ask(url, { destination: 'image' }))!.text()).toBe('small');
});
