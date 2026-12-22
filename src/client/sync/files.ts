// Pictures, films and sound on their way to the server. A picture stands in the text at once,
// named `local:…`, and is kept in this browser until the server has it; then
// every mention of that name becomes its real address.

import * as Y from 'yjs';

import { t } from '../../shared/words.ts';
import { api, Refused } from '../api.ts';
import type { Sync } from './sync.ts';

/** Once the server has it, `url` in place of the file: the name can come back, by an undo or from a text written meanwhile. */
interface Waiting { id: string; body: string; at: number; blob?: Blob; url?: string }

const LONG_EDGE = 2400;
const QUALITY = 0.86;
const LOCAL = 'local:';
const FORGET_AFTER_MS = 30 * 24 * 3600_000;
export const isLocal = (src: string) => src.startsWith(LOCAL);

const urls = new Map<string, string>();
const listeners = new Set<() => void>();
const troubles = new Map<string, string>();
/** Where those that arrived are now, by the text they were for. */
const arrived = new Map<string, Map<string, string>>();
const note = (body: string, id: string, url: string) => arrived.set(body, (arrived.get(body) ?? new Map<string, string>()).set(id, url));
/** How much of each is there already, from 0 to 1. */
const parts = new Map<string, number>();
const tell = () => { for (const listener of listeners) listener(); };

let database: Promise<IDBDatabase> | null = null;
const open = () => database ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('inkstone-files', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'id' });
  // A browser may take it away under a page. The next to ask opens it again.
  request.onsuccess = () => { request.result.onclose = () => { database = null; }; resolve(request.result); };
  request.onerror = () => { database = null; reject(request.error); };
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

/** Keeps a file here, shows it at once and sends it when it can. */
async function keep(blob: Blob, body: string): Promise<string> {
  const id = crypto.randomUUID();
  await store('readwrite', (files) => files.put({ id, body, blob, at: Date.now() } satisfies Waiting));
  urls.set(id, URL.createObjectURL(blob));
  window.setTimeout(() => void sendWaiting(), 0);
  return `${LOCAL}${id}`;
}

/** Takes a picture in and gives the attributes to show it by, right away. */
export async function takePicture(file: File, body: string): Promise<{ src: string; w: number; h: number }> {
  const { blob, w, h } = await shrink(file);
  return { src: await keep(blob, body), w, h };
}

/** The same for a film, with its first frame to show before it plays. */
export async function takeFilm(file: File, body: string): Promise<{ src: string; poster: string; w: number | null; h: number | null }> {
  const { w, h, still } = await lookAt(file);
  const poster = still ? await keep(still, body) : '';
  return { src: await keep(file, body), poster, w, h };
}
export const takeSound = async (file: File, body: string): Promise<{ src: string }> => ({ src: await keep(file, body) });

/** How large a film is and how it begins. A kind this browser cannot play may still play elsewhere. */
async function lookAt(file: File): Promise<{ w: number | null; h: number | null; still: Blob | null }> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = URL.createObjectURL(file);
  const until = (event: string) => new Promise<void>((resolve, reject) => {
    video.addEventListener(event, () => resolve(), { once: true });
    video.addEventListener('error', () => reject(new Error(event)), { once: true });
    window.setTimeout(() => reject(new Error('slow')), 8000);
  });
  try {
    await until('loadeddata');
    const { videoWidth: w, videoHeight: h } = video;
    if (!w || !h) return { w: null, h: null, still: null };
    // The very first frame is often black.
    video.currentTime = Math.min(0.1, (video.duration || 0) / 2);
    await until('seeked').catch(() => undefined);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return { w, h, still: await new Promise((resolve) => { canvas.toBlob(resolve, 'image/webp', QUALITY); }) };
  } catch {
    return { w: null, h: null, still: null };
  } finally {
    URL.revokeObjectURL(video.src);
    video.removeAttribute('src');
  }
}

export async function keepPicture(file: File): Promise<string> {
  return api.keepMedia((await shrink(file)).blob);
}

const NOT_HERE = t('A demo takes no files');
/** Said when a picture could not be sent at once. */
export const whyNotSent = (error: unknown): string => (error instanceof Refused && error.data.error === 'demo' ? NOT_HERE : t('Upload failed, try again'));

let sync: Sync | null = null;
let sending = false;

export function startFiles(with_: Sync): void {
  sync = with_;
  void store<Waiting[]>('readonly', (files) => files.getAll()).then((waiting) => {
    for (const { id, body, blob, url, at } of waiting) {
      if (blob) urls.set(id, URL.createObjectURL(blob));
      else if (url && at > Date.now() - FORGET_AFTER_MS) { note(body, id, url); urls.set(id, url); }
      else void store('readwrite', (files) => files.delete(id));
    }
    tell();
    void sendWaiting();
  });
  window.addEventListener('online', () => void sendWaiting());
}

/** Whether any file is still only here. */
export const filesWaiting = async (): Promise<boolean> => (await store<Waiting[]>('readonly', (files) => files.getAll())).some(({ blob }) => blob);

export async function sendWaiting(): Promise<void> {
  if (sending || !sync) return;
  sending = true;
  let again = false;
  try {
    for (const { id, body, blob, at } of await store<Waiting[]>('readonly', (files) => files.getAll())) {
      if (!blob) continue;
      try {
        troubles.delete(id);
        const url = await api.keepMedia(blob, (part) => { parts.set(id, part); tell(); });
        parts.delete(id);
        note(body, id, url);
        await store('readwrite', (files) => files.put({ id, body, url, at: at ?? Date.now() } satisfies Waiting));
        await settleFiles(body);
      } catch (error) {
        if (error instanceof Refused && [400, 403, 413, 415].includes(error.status)) troubles.set(id, error.status === 413 ? t('File too large') : error.data.error === 'demo' ? NOT_HERE : t('Unsupported format'));
        else again = true;
      }
      tell();
    }
  } finally {
    sending = false;
  }
  if (again) window.setTimeout(() => void sendWaiting(), 15_000);
}

/** Every mention of a file that has arrived, by its address. */
export async function settleFiles(body: string): Promise<void> {
  const known = arrived.get(body);
  if (!known || !sync) return;
  const text = sync.open(body);
  await text.ready;
  const now = (src: unknown) => (typeof src === 'string' && isLocal(src) ? known.get(src.slice(LOCAL.length)) : undefined);
  const visit = (parent: Y.XmlFragment | Y.XmlElement) => {
    for (const child of parent.toArray()) {
      if (!(child instanceof Y.XmlElement)) continue;
      for (const name of ['src', 'poster', 'cover', 'image']) { const to = now(child.getAttribute(name)); if (to) child.setAttribute(name, to); }
      const pictures = child.getAttribute('pictures') as unknown as { src: string }[] | undefined;
      if (Array.isArray(pictures) && pictures.some(({ src }) => now(src))) {
        child.setAttribute('pictures', pictures.map((picture) => ({ ...picture, src: now(picture.src) ?? picture.src })) as never);
      }
      visit(child);
    }
  };
  // Not one of the writer's own steps, so undo passes over it.
  text.doc.transact(() => visit(text.doc.getXmlFragment('default')), 'upload');
  text.release();
}
export const hasArrived = (body: string) => arrived.has(body);

/** Where to show a picture from: this browser while it waits, its address after. */
export const pictureUrl = (src: string): string | null => (isLocal(src) ? urls.get(src.slice(LOCAL.length)) ?? null : src);
export const pictureTrouble = (src: string): string | null => (isLocal(src) ? troubles.get(src.slice(LOCAL.length)) ?? null : null);
export const picturePart = (src: string): number | null => (isLocal(src) ? parts.get(src.slice(LOCAL.length)) ?? null : null);
export const subscribeFiles = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
