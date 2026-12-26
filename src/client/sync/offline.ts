// Offline mode: this device keeps the whole app and every picture, also those
// nobody has looked at here yet. Texts are kept everywhere, with it or without,
// and so is what was written: turning it off lets go of nothing but copies.

import * as React from 'react';
import * as Y from 'yjs';

import { atWidth, isUnsplash } from '#core/shared/pictures.ts';
import { whenLoaded } from './renew.ts';
import type { Sync } from './sync.ts';

/** `public/sw.js` answers from it too. */
const SHELF = 'offline';
const KEPT = 'offline';
/** The worker would put it with what was only looked at, a second time. */
const PAST_WORKER = 'x-offline';
const APP_FILES = '/files.json';
const RESTS_MS = 3000;
const AT_ONCE = 6;
/** What Unsplash is asked for. It is as wide as a cover ever stands here. */
const LONG_EDGE = 1600;
/** Room that is left to what is written here: pictures must never take it. */
const SPARE_BYTES = 300 * 1024 * 1024;

/**
 * `keeping`: on its way, `done` of `of`. `waits`: the rest comes once there is a line. `full`: there is no room for the
 * rest. `lost`: pictures that are not to be had.
 */
export interface Offline { on: boolean; state: 'keeping' | 'ready' | 'waits' | 'full'; done: number; of: number; bytes: number; lost: number }
const OFF: Offline = { on: false, state: 'waits', done: 0, of: 0, bytes: 0, lost: 0 };

function recall(): Offline {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Partial<Offline> | null;
    // It ended in the middle.
    return kept ? { ...OFF, ...kept, on: true, state: kept.state === 'keeping' ? 'waits' : kept.state ?? 'waits' } : OFF;
  } catch { return OFF; }
}
let now = recall();
const listeners = new Set<() => void>();
function show(news: Partial<Offline>): void {
  if (Object.entries(news).every(([name, value]) => now[name as keyof Offline] === value)) return;
  now = { ...now, ...news };
  if (now.on) localStorage.setItem(KEPT, JSON.stringify(now)); else localStorage.removeItem(KEPT);
  for (const listener of listeners) listener();
}
// Turned on or off in another tab.
if (typeof window !== 'undefined') window.addEventListener?.('storage', ({ key }) => {
  if (key !== KEPT) return;
  now = recall();
  for (const listener of listeners) listener();
});
export const offline = (): Offline => now;
export const useOfflineMode = (): Offline => React.useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, offline);

/** Browsers only let a page that came over HTTPS keep itself. */
export const canKeep = (): boolean => 'serviceWorker' in navigator && 'caches' in window;
/** Safari clears a site nobody opened for a week, unless it is on the home screen or in the Dock. */
export const clearsSoon = (): boolean => 'GestureEvent' in window && !window.matchMedia('(display-mode: standalone)').matches;

// --- What there is to keep ------------------------------------------------------------------

const OURS = /\/media\/[\w-]+\.(?:webp|png|jpe?g|gif|avif|svg)(?![\w./])/gu;
const FACES = /\/face\/\d+\.svg/gu;
const SHOWN = ['src', 'poster', 'cover', 'image', 'avatar'];
const NOT_SEEN = new Set(['audio', 'video', 'widget', 'embed', 'file']);

/** The name a picture is kept by. One of Unsplash is the same at every size. The same rule stands in `public/sw.js`. */
export function nameOf(address: string): string {
  if (!isUnsplash(address)) return address;
  const { origin, pathname, searchParams } = new URL(address);
  return `${origin}${pathname}${searchParams.has('rect') ? `?rect=${searchParams.get('rect')}` : ''}`;
}

/** The pictures something speaks of: ours by their address wherever it stands, those of others where a picture is meant. */
export function picturesOf(said: unknown, found = new Set<string>()): Set<string> {
  const whole = JSON.stringify(said) ?? '';
  for (const pattern of [OURS, FACES]) for (const [address] of whole.matchAll(pattern)) found.add(address);
  const take = (value: unknown) => { if (typeof value === 'string' && /^https:\/\//u.test(value) && !/\/(?:media|face)\//u.test(value)) found.add(value); };
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') for (const [name, inner] of Object.entries(value)) {
      if (SHOWN.includes(name) || name === 'shareImage' || name === 'logo') take(inner);
      if (inner && typeof inner === 'object') visit(inner);
    }
  };
  visit(said);
  return found;
}

/** What a block that is written as a line of text shows: `[!card picture=https://…]`, by the fields that are for pictures. */
export function picturesInLine(line: string, fields: string[], found: Set<string>): void {
  picturesOf(line, found);
  if (!line.includes('[!')) return;
  for (const [, field, address] of line.matchAll(/([a-z][a-z0-9-]*)="?(https:\/\/[^\s"\]]+)/gu)) if (fields.includes(field!)) found.add(address!);
}

function picturesInText(doc: Y.Doc, fields: string[]): string[] {
  const found = new Set<string>();
  const visit = (parent: Y.XmlFragment | Y.XmlElement) => {
    for (const child of parent.toArray()) {
      if (child instanceof Y.XmlText) picturesInLine((child.toDelta() as { insert: unknown }[]).map(({ insert }) => (typeof insert === 'string' ? insert : '')).join(''), fields, found);
      if (!(child instanceof Y.XmlElement)) continue;
      const { src, ...rest } = child.getAttributes() as Record<string, unknown>;
      picturesOf(NOT_SEEN.has(child.nodeName) ? rest : { src, ...rest }, found);
      if (typeof rest.html === 'string') for (const [, address] of rest.html.matchAll(/<img\b[^>]*?\ssrc="(https:[^"]+)"/giu)) found.add(address!.replaceAll('&amp;', '&'));
      visit(child);
    }
  };
  visit(doc.getXmlFragment('default'));
  return [...found];
}

const NOTE = 'pictures';
/** `fields`: which ones of the library's own blocks were for pictures then. */
type Read = Record<string, { rev: number | null; fields: string; pictures: string[] }>;
let read: Read | null = null;

/** Every picture of the library. A text is only read again once it has changed. */
async function allPictures(sync: Sync): Promise<string[]> {
  const before = read ?? await sync.noted<Read>(NOTE) ?? {};
  const next: Read = {};
  let news = false;
  const fields = [...new Set(sync.blocks.flatMap((block) => block.fields.filter(({ type }) => type === 'picture').map(({ key }) => key)))].sort();
  const by = fields.join();
  for (const [body, rev] of sync.copies()) {
    const known = before[body];
    if (known && rev !== null && known.rev === rev && known.fields === by) { next[body] = known; continue; }
    next[body] = { rev, fields: by, pictures: await sync.glance(body, (doc) => picturesInText(doc, fields)) };
    news = true;
  }
  read = next;
  if (news || Object.keys(before).length !== Object.keys(next).length) await sync.note(NOTE, next);
  const all = picturesOf([sync.posts, sync.tags, sync.spaces, sync.settings, sync.you?.faces ?? null]);
  for (const { pictures } of Object.values(next)) for (const address of pictures) all.add(address);
  return [...all];
}

/** Everything of the app that is in the build, and what the page asks for beside it. */
async function wholeApp(): Promise<string[]> {
  const answer = await fetch(APP_FILES, { cache: 'no-cache' });
  if (!answer.ok || !answer.headers.get('content-type')?.includes('json')) throw new Error('files');
  // As it opens the next time: the page that is kept, which may be one version behind.
  const page = await caches.match('/', { cacheName: 'app' });
  return [...await answer.json() as string[], ...(page ? (await page.text()).match(/\/assets\/[\w.-]+\.(?:js|css|woff2)/gu) ?? [] : [])];
}

// --- Keeping it -----------------------------------------------------------------------------

class Gone extends Error {}
class Full extends Error {}

async function fetchOne(shelf: Cache, name: string, address: string): Promise<void> {
  const own = address.startsWith('/');
  // Looked at here before.
  const here = own ? await caches.match(address, { ignoreVary: true }) : undefined;
  if (here) return shelf.put(name, here);
  const answer = await fetch(atWidth(address, LONG_EDGE), own ? { headers: { [PAST_WORKER]: '1' } } : { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(async (error: unknown) => {
    // Another site may not let a page read its pictures, which looks no different from no line at all. Our own server tells the two apart.
    if (own || !await fetch(APP_FILES, { method: 'HEAD', cache: 'no-store' }).then(({ ok }) => ok, () => false)) throw error;
    throw new Gone();
  });
  if (answer.status >= 500 || answer.status === 429) throw new Error(String(answer.status));
  if (!answer.ok) throw new Gone();
  await shelf.put(name, answer).catch((error: unknown) => { throw error instanceof DOMException && error.name === 'QuotaExceededError' ? new Full() : error; });
}

/** Not every browser says. */
const measured = async (): Promise<StorageEstimate> => await (navigator.storage as StorageManager | undefined)?.estimate?.() ?? {};
const room = async (): Promise<boolean> => {
  const { usage = 0, quota = Infinity } = await measured();
  return quota - usage > Math.min(SPARE_BYTES, quota / 5);
};

let sync: Sync | null = null;
/** Not to be had. They are asked for again the next time the app opens. */
const gone = new Set<string>();
let running = false;
let again = false;
let timer = 0;

/** All there is to keep that is not kept yet. Safe to call at any time. */
async function keepAll(of: Sync): Promise<void> {
  // Texts first, by the line they come over anyway. Until they are here nobody knows of their pictures.
  const texts = of.lacks;
  if (texts === null) { if (now.state !== 'ready') show({ state: 'waits' }); return; }
  if (texts > 0) { show({ state: 'keeping', done: 0, of: 0 }); soon(500); return; }
  const wanted = new Map([...await wholeApp(), ...await allPictures(of)].map((address) => [nameOf(address), address]));
  const shelf = await caches.open(SHELF);
  const { origin } = window.location;
  const namesOn = async (one: Cache) => new Set((await one.keys()).map(({ url }) => (url.startsWith(`${origin}/`) ? url.slice(origin.length) : url)));
  const kept = await namesOn(shelf);
  // The code of the app is with every browser already.
  const app = await namesOn(await caches.open('app'));
  const missing = [...wanted].filter(([name]) => !kept.has(name) && !app.has(name) && !gone.has(name));
  let full = false;
  if (missing.length) {
    let done = wanted.size - missing.length;
    show({ state: 'keeping', done, of: wanted.size });
    let at = 0;
    const work = async () => {
      while (at < missing.length && now.on && !full) {
        const [name, address] = missing[at++]!;
        if (at % 20 === 1 && !await room()) { full = true; return; }
        try { await fetchOne(shelf, name, address); } catch (error) {
          if (error instanceof Full) { full = true; return; }
          if (!(error instanceof Gone)) { at = missing.length; throw error; }
          gone.add(name);
        }
        show({ done: ++done });
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  }
  if (!now.on) return;
  for (const name of kept) if (!wanted.has(name)) await shelf.delete(name);
  show({ state: full ? 'full' : 'ready', lost: [...wanted.keys()].filter((name) => gone.has(name)).length, bytes: (await measured()).usage ?? 0 });
}

function soon(wait = RESTS_MS): void {
  if (!now.on) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void run(), wait);
}
async function run(): Promise<void> {
  if (!sync || !now.on) return;
  if (running) { again = true; return; }
  running = true;
  try {
    await navigator.serviceWorker.ready;
    await keepAll(sync);
  } catch {
    // Everything that did arrive stays. The rest comes with the next line, or a while from now.
    if (now.on) { show({ state: 'waits' }); soon(30_000); }
  } finally {
    running = false;
    if (!now.on) await caches.delete(SHELF);
    else if (again) soon();
    again = false;
  }
}

export function startOffline(with_: Sync): void {
  sync = with_;
  if (!import.meta.env.PROD || !canKeep()) return;
  // A line that is there again, and what else has pictures: covers, faces, the marks of sites.
  const seen = () => [with_.lacks, with_.posts, with_.spaces, with_.settings, with_.blocks, with_.you];
  let was = seen();
  sync.subscribe(() => {
    const now = seen();
    if (now[0] !== null && now.some((one, at) => one !== was[at])) soon();
    was = now;
  });
  sync.onTurn(() => soon());
  whenLoaded(() => soon());
}

/** Turned on with a press, which is when some browsers let a page ask not to be cleared. */
export function setOffline(on: boolean): void {
  if (on) {
    void navigator.storage?.persist?.().catch(() => undefined);
    show({ ...OFF, on: true, state: 'keeping' });
    soon(0);
  } else {
    window.clearTimeout(timer);
    show(OFF);
    if (!running) void caches.delete(SHELF);
  }
}

/** Whoever signs out leaves no pictures behind either. The app itself is nobody's. */
export async function forgetOffline(): Promise<void> {
  setOffline(false);
  read = null;
  gone.clear();
  if ('caches' in window) await Promise.all([SHELF, 'media', 'pieces'].map((name) => caches.delete(name)));
}
