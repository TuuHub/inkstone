// Pictures on their way to the server. A picture stands in the text at once,
// named `local:…`, and is kept in this browser until the server has it; then
// every mention of that name becomes its real address.

import * as Y from 'yjs';

import { api, Refused } from '../api.ts';
import type { Sync } from './sync.ts';

interface Waiting { id: string; body: string; blob: Blob }

const LONG_EDGE = 2400;
const QUALITY = 0.86;
const LOCAL = 'local:';
export const isLocal = (src: string) => src.startsWith(LOCAL);

const urls = new Map<string, string>();
const listeners = new Set<() => void>();
const troubles = new Map<string, string>();
const tell = () => { for (const listener of listeners) listener(); };

let database: Promise<IDBDatabase> | null = null;
const open = () => database ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('inkstone-files', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'id' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function store<T>(mode: IDBTransactionMode, work: (files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = work(db.transaction('files', mode).objectStore('files'));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** What the browser can show, no larger than a page needs. */
async function shrink(file: File): Promise<{ blob: Blob; w: number; h: number }> {
  const bitmap = await createImageBitmap(file).catch(async () => {
    // An SVG has no pixels until it is drawn.
    const image = new Image();
    image.src = URL.createObjectURL(file);
    await image.decode();
    return image;
  });
  const [width, height] = bitmap instanceof HTMLImageElement ? [bitmap.naturalWidth, bitmap.naturalHeight] : [bitmap.width, bitmap.height];
  const scale = Math.min(1, LONG_EDGE / Math.max(width, height));
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') return { blob: file, w: width, h: height };
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/webp', QUALITY); });
  // Safari may answer with a PNG; a small original is often better than either.
  const known = /^image\/(?:webp|png|jpeg|avif)$/u.test(file.type);
  return blob && (!known || scale < 1 || blob.size < file.size) ? { blob, w, h } : { blob: file, w: width, h: height };
}

/** Takes a picture in and gives the attributes to show it by, right away. */
export async function takePicture(file: File, body: string): Promise<{ src: string; w: number; h: number }> {
  const { blob, w, h } = await shrink(file);
  const id = crypto.randomUUID();
  await store('readwrite', (files) => files.put({ id, body, blob } satisfies Waiting));
  urls.set(id, URL.createObjectURL(blob));
  window.setTimeout(() => void sendWaiting(), 0);
  return { src: `${LOCAL}${id}`, w, h };
}

export async function keepPicture(file: File): Promise<string> {
  return api.keepMedia((await shrink(file)).blob);
}

let sync: Sync | null = null;
let sending = false;

export function startFiles(with_: Sync): void {
  sync = with_;
  void store<Waiting[]>('readonly', (files) => files.getAll()).then((waiting) => {
    for (const { id, blob } of waiting) urls.set(id, URL.createObjectURL(blob));
    tell();
    void sendWaiting();
  });
  window.addEventListener('online', () => void sendWaiting());
}

export async function sendWaiting(): Promise<void> {
  if (sending || !sync) return;
  sending = true;
  let again = false;
  try {
    for (const { id, body, blob } of await store<Waiting[]>('readonly', (files) => files.getAll())) {
      try {
        troubles.delete(id);
        const url = await api.keepMedia(blob);
        await rename(body, `${LOCAL}${id}`, url);
        await store('readwrite', (files) => files.delete(id));
      } catch (error) {
        if (error instanceof Refused && error.status !== 401 && error.status < 500) troubles.set(id, error.status === 413 ? '图片太大，传不上去' : '服务器不收这种图片');
        else again = true;
      }
      tell();
    }
  } finally {
    sending = false;
  }
  if (again) window.setTimeout(() => void sendWaiting(), 15_000);
}

async function rename(body: string, from: string, to: string): Promise<void> {
  const text = sync!.open(body);
  await text.ready;
  const visit = (parent: Y.XmlFragment | Y.XmlElement) => {
    for (const child of parent.toArray()) {
      if (!(child instanceof Y.XmlElement)) continue;
      if (child.getAttribute('src') === from) child.setAttribute('src', to);
      visit(child);
    }
  };
  // Not one of the writer's own steps, so undo passes over it.
  text.doc.transact(() => visit(text.doc.getXmlFragment('default')), 'upload');
  text.release();
}

/** Where to show a picture from: this browser while it waits, its address after. */
export const pictureUrl = (src: string): string | null => (isLocal(src) ? urls.get(src.slice(LOCAL.length)) ?? null : src);
export const pictureTrouble = (src: string): string | null => (isLocal(src) ? troubles.get(src.slice(LOCAL.length)) ?? null : null);
export const subscribeFiles = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
