// Inkstone on a machine of your own, with Bun: the database and the files in a
// folder, the app's pages from the build, and one port for all of it.

import * as sqlite from 'bun:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';

import type { Part } from '../shared/crop.ts';
import { createApp, NO_PAGES, type App, type Line, type Pages } from './app.ts';
import type { Backups } from './backup.ts';
import { configFrom, type Config, type ConfigFile } from './config.ts';
import { prepare, type Database } from './db.ts';
import { MEDIA_LIMIT, WIDTHS, type Coming, type Ground } from './files.ts';
import { inFewer } from './lines.ts';
import { LOCK_BYTES, lockWith, type Lock } from './lock.ts';
import { keepListIn } from './outside.ts';
import { cutPng } from './png.ts';

/** Four bytes each while it is open. */
const MOST_PIXELS = 50_000_000;
/** Of a picture across a printed page, sharp enough for print. */
const PAGE_WIDTH = 1600;
/** Of a picture on a page, for the sharpest screens. */
const LONG_EDGE = 2400;
/** So long texts are read for their words, and how often. */
const [READ_MS, READ_EVERY_MS] = [15, 250];

export const DATA = process.env.DATA_DIR ?? 'data';

export function readConfig(env: Record<string, string | undefined> = process.env, folder = DATA): Config {
  const path = join(folder, 'config.json');
  return configFrom(existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as ConfigFile) : {}, env);
}

export function openDatabase(path = join(DATA, 'inkstone.db')): Database & { close(): void } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new sqlite.Database(path, { create: true, strict: true });
  // FULL: a page lets go of its own copy of a change once it hears that the
  // change is on the disk, so it has to be there even if the power goes next.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
  try {
    // All of what a new version changes, or none of it.
    db.transaction(() => { prepare(db as unknown as Database); }).immediate();
  } catch (error) {
    db.close();
    throw error;
  }
  return db as unknown as Database & { close(): void };
}

/** What opens the keys in the database is a file beside it. It is in no copy. */
function lockIn(folder: string): Lock {
  const path = join(folder, 'lock.key');
  return lockWith((make) => {
    if (existsSync(path)) return readFileSync(path);
    if (!make) return null;
    mkdirSync(folder, { recursive: true });
    writeFileSync(path, randomBytes(LOCK_BYTES), { mode: 0o600, flush: true });
    return readFileSync(path);
  });
}

/** Waits until it is on the disk itself, or as near as the system can tell. */
async function sure(path: string): Promise<void> {
  const file = await open(path, 'r');
  // Some file systems will not do it for a folder.
  try { await file.sync(); } catch { /* It is as sure as it gets. */ } finally { await file.close(); }
}

/** A WebP or PNG that moves would stand still once it is made smaller. */
function isMoving(picture: Uint8Array): boolean {
  const begin = Buffer.from(picture.subarray(0, 4096)).toString('latin1');
  return begin.startsWith('RIFF') ? begin.slice(12, 16) === 'VP8X' && (picture[20]! & 2) > 0 : begin.startsWith('\x89PNG') && begin.includes('acTL');
}

/** A folder for the files, and for those on their way through. */
export class Folder implements Ground {
  readonly kind = 'disk';

  constructor(private folder = join(DATA, 'media')) {
    mkdirSync(folder, { recursive: true });
  }

  /** What lies there already. Names that begin with a dot were left halfway. */
  list(): { name: string; size: number; at: string }[] {
    return readdirSync(this.folder).filter((name) => !name.startsWith('.')).map((name) => { const { size, mtime } = statSync(join(this.folder, name)); return { name, size, at: mtime.toISOString() }; });
  }

  async take(body: ReadableStream<Uint8Array>, limit: number): Promise<Coming | null> {
    // Straight to the disk: a film does not belong in memory whole.
    const path = join(this.folder, `.${crypto.randomUUID()}`);
    const drop = () => unlink(path).catch(() => undefined);
    const sum = createHash('sha256');
    const writer = Bun.file(path).writer();
    let size = 0;
    let whole = false;
    try {
      for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.byteLength;
        if (size > limit) break;
        sum.update(chunk);
        writer.write(chunk);
        await writer.flush();
      }
      whole = size > 0 && size <= limit;
    } finally {
      await writer.end();
      if (!whole) await drop();
    }
    return whole ? { hash: sum.digest('hex'), size, open: () => Bun.file(path), drop } : null;
  }

  async put(name: string, coming: Coming): Promise<void> {
    const path = (await coming.open() as Bun.BunFile).name!;
    // The page forgets the picture once this is said to be done.
    await sure(path);
    await rename(path, join(this.folder, name));
    await sure(this.folder);
  }

  async read(name: string, part?: [number, number]): Promise<Blob | null> {
    const file = Bun.file(join(this.folder, name));
    if (!(await file.exists())) return null;
    return part ? file.slice(part[0], part[1] + 1) : file;
  }

  async size(name: string): Promise<number | null> {
    const file = Bun.file(join(this.folder, name));
    return (await file.exists()) ? file.size : null;
  }

  remove(name: string): Promise<void> { return unlink(join(this.folder, name)); }

  async forget(name: string): Promise<void> {
    await Promise.all(WIDTHS.map((width) => unlink(join(this.folder, '.small', `${name}.${width}.webp`)).catch(() => undefined)));
  }

  /** As the app makes them on their way in. */
  async lean(picture: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
    if (isMoving(picture)) return null;
    try {
      return await new Bun.Image(picture, { maxPixels: MOST_PIXELS }).resize(LONG_EDGE, LONG_EDGE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).bytes() as Uint8Array<ArrayBuffer>;
    } catch (error) {
      if (!String((error as { code?: string }).code).startsWith('ERR_IMAGE_')) throw error;
      return null;
    }
  }

  /** One after another: each needs the room of a whole picture. */
  private smaller: Promise<unknown> = Promise.resolve();
  small(name: string, width: number, whole: () => Promise<Uint8Array<ArrayBuffer>>): Promise<Blob | null> {
    const folder = join(this.folder, '.small');
    const path = join(folder, `${name}.${width}.webp`);
    const kept = async () => { const file = Bun.file(path); return await file.exists() ? file : null; };
    const make = async () => {
      const known = await kept();
      if (known) return known;
      const picture = await whole();
      if (isMoving(picture)) return null;
      try {
        const out = await new Bun.Image(picture, { maxPixels: MOST_PIXELS }).resize(width, undefined, { withoutEnlargement: true }).webp({ quality: 82 }).bytes();
        mkdirSync(folder, { recursive: true });
        const coming = `${path}.${crypto.randomUUID()}`;
        await Bun.write(coming, out as Uint8Array<ArrayBuffer>);
        await rename(coming, path);
        return Bun.file(path);
      } catch (error) {
        if (!String((error as { code?: string }).code).startsWith('ERR_IMAGE_')) throw error;
        return null;
      }
    };
    return kept().then((known) => {
      if (known) return known;
      const next = this.smaller.then(make, make);
      this.smaller = next.catch(() => undefined);
      return next;
    });
  }

  async forWord(picture: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> {
    const begins = Buffer.from(picture.subarray(0, 32)).toString('latin1');
    // One that moves stays so, and one that is drawn line by line keeps every dot.
    if (begins.startsWith('GIF8') || begins.startsWith('\x89PNG')) return picture;
    // A WebP says whether one can see through it.
    const clear = begins.startsWith('RIFF') && ((begins.slice(12, 16) === 'VP8X' && (picture[20]! & 0x10) > 0) || (begins.slice(12, 16) === 'VP8L' && (picture[24]! & 0x10) > 0));
    try {
      const image = new Bun.Image(picture, { maxPixels: MOST_PIXELS }).resize(PAGE_WIDTH, undefined, { withoutEnlargement: true });
      return await (clear ? image.png() : image.jpeg({ quality: 86 })).bytes();
    } catch (error) {
      if (!String((error as { code?: string }).code).startsWith('ERR_IMAGE_')) throw error;
      return null;
    }
  }

  async cut(picture: Uint8Array<ArrayBuffer>, choose: (w: number, h: number) => Part) {
    try {
      const { format } = await new Bun.Image(picture, { maxPixels: MOST_PIXELS }).metadata();
      // Upright, as everybody sees it: a phone writes down which way it was held.
      const whole = await new Bun.Image(picture, { maxPixels: MOST_PIXELS }).png({ compressionLevel: 1 }).bytes();
      const view = new DataView(whole.buffer, whole.byteOffset);
      const part = choose(view.getUint32(16), view.getUint32(20));
      const cut = new Bun.Image(cutPng(whole, part));
      const out = await (format === 'jpeg' ? cut.jpeg({ quality: 90 }) : cut.webp(format === 'png' ? { lossless: true } : { quality: 90 })).bytes();
      return { picture: new Response(out as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': format === 'jpeg' ? 'image/jpeg' : 'image/webp' } }), w: part.w, h: part.h };
    } catch (error) {
      if (!String((error as { code?: string }).code).startsWith('ERR_IMAGE_')) throw error;
      return null;
    }
  }
}

/** The build, compressed once: not every server in front of this one does it. */
export function pagesFrom(dist: string): Pages {
  const zipped = new Map<string, Uint8Array<ArrayBuffer>>();
  const index = join(dist, 'index.html');
  return {
    index: () => Bun.file(index).text(),
    async file(path, request, headers) {
      const wanted = normalize(join(dist, decodeURIComponent(path)));
      const isFile = wanted.startsWith(`${dist}/`) && existsSync(wanted) && !path.endsWith('/');
      if (!isFile && /\.\w+$/u.test(path)) return new Response(null, { status: 404 });
      const file = Bun.file(isFile ? wanted : index);
      const zips = /\.(?:js|json|css|html|svg|webmanifest)$/u.test(file.name ?? '') && request.headers.get('accept-encoding')?.includes('gzip');
      const key = `${file.name}:${file.lastModified}`;
      if (zips && !zipped.has(key)) zipped.set(key, Bun.gzipSync(await file.arrayBuffer()));
      return new Response(zips ? zipped.get(key) : file, {
        headers: {
          ...(zips ? { 'Content-Encoding': 'gzip', 'Content-Type': file.type } : {}),
          Vary: 'Accept-Encoding',
          'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
          ...headers,
        },
      });
    },
  };
}

const listsIn = (folder: string) => ({
  read: (name: string) => {
    const path = join(folder, name);
    return existsSync(path) ? { text: readFileSync(path, 'utf8'), at: statSync(path).mtimeMs } : null;
  },
  write: (name: string, text: string) => { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, name), text); },
});

type Word = string | Uint8Array | { code: number; reason?: string };
/** Whoever is at the other end of a socket, and the library they are in. */
export interface Peer { to: Pick<App, 'lines' | 'leave' | 'hear' | 'together'>; session: string; line?: Line; out?: Outgoing }
interface Outgoing {
  /** What was said in this step, and nobody knows yet whether it holds. */
  said: Word[];
  /** Whether something in it cannot wait. */
  now: boolean;
  /** What holds, and waits for more to go with it. */
  held: Word[];
  /** When something that can wait last went out. */
  at: number;
  /** The last of it is that they are to go. */
  over: boolean;
}

// What comes in at one moment, from however many, goes to the disk in one step.
// What there is to say to anybody goes out after that, so nobody hears that
// something is on the disk before it is.

interface Heard { peer: Peer; message: string | Uint8Array }
/** What came in and was not looked at yet, by the library it is for. */
const heard = new Map<App['lines'], Heard[]>();
type Socket = Bun.ServerWebSocket<Peer>;
const waiting = new Set<Socket>();
/** Those for whom there is something that can wait. */
const later = new Set<Socket>();
/** So long it does. With a thousand who watch, each time that all of them are told takes as long as a hundred changes. */
const LATER_MS = 200;
let laterOn: ReturnType<typeof setTimeout> | undefined;
let soon = false;
const see = () => { if (!soon) { soon = true; setImmediate(go); } };
/** So long one step may take before others have their turn. */
const STEP_MS = 25;
/** What is longer than this is packed on its way. That is done for each line by itself, so not for what many are told. */
const PACKED = 64 * 1024;

/** What was said before, and the same in fewer messages. Most are told what the one before them was. */
let last: { all: Word[]; fewer: Word[] } = { all: [], fewer: [] };
/**
 * Those to hang up on, and with which words, if any. Bun says that a line is gone while it is being closed. What came by it is
 * heard then, and the others are told that they left, so nothing else may be halfway done.
 */
const going = new Map<Socket, { code: number; reason?: string } | null>();
function hangUp(): void {
  for (const [socket, end] of going) {
    going.delete(socket);
    if (end) socket.close(end.code, end.reason); else socket.terminate();
  }
}
function put(socket: Socket, all: Word[]): void {
  if (socket.readyState !== WebSocket.OPEN || going.has(socket)) return;
  if (all.length !== last.all.length || all.some((word, index) => word !== last.all[index])) last = { all, fewer: inFewer(all) };
  const said = last.fewer;
  const isLeftOut = socket.cork(() => said.some((word) => (typeof word === 'string' || word instanceof Uint8Array) && socket.send(word as string, word.length > PACKED) === 0));
  const end = said.at(-1);
  // Too much was waiting. The page has to start over, or it would never know.
  if (isLeftOut) going.set(socket, null);
  else if (typeof end === 'object' && 'code' in end) going.set(socket, end);
  if (going.size) see();
}
/** What was said holds. It goes out, but for what can wait where something of the kind went out just before. */
function tellAll(): void {
  const time = performance.now();
  for (const socket of waiting) {
    const out = socket.data.out!;
    const all = out.held.length ? out.held.concat(out.said) : out.said;
    const waits = !out.now && time < out.at + LATER_MS;
    if (!out.now) out.at = waits ? out.at : time;
    Object.assign(out, { said: [], now: false, held: waits ? all : [] });
    if (waits) later.add(socket); else { later.delete(socket); put(socket, all); }
  }
  waiting.clear();
  if (later.size) laterOn ??= setTimeout(tellLater, LATER_MS);
  last = { all: [], fewer: [] };
}
function tellLater(): void {
  clearTimeout(laterOn);
  laterOn = undefined;
  const time = performance.now();
  for (const socket of later) {
    const out = socket.data.out!;
    const all = out.held;
    Object.assign(out, { held: [], at: time });
    put(socket, all);
  }
  later.clear();
  last = { all: [], fewer: [] };
}
/** What was said does not hold. */
function takeBack(): void {
  for (const { data } of waiting) Object.assign(data.out!, { said: [], now: false, over: false });
  waiting.clear();
}

/** As many of these as there is time for in one step. */
function hearSome(all: Heard[]): void {
  // What was said before does not hang on what is done now.
  tellAll();
  const { to } = all[0]!.peer;
  const hear = ({ peer, message }: Heard) => { if (!peer.out!.over) peer.to.hear(peer.line!, message); };
  const until = performance.now() + STEP_MS;
  let done = 0;
  const isDone = to.together(() => { while (done < all.length && (!done || performance.now() < until)) hear(all[done++]!); });
  const some = all.splice(0, Math.max(done, 1));
  if (!isDone) {
    takeBack();
    // One by one, so that only what cannot be put by is left out.
    for (const one of some) hear(one);
  }
  tellAll();
}
function go(): void {
  soon = false;
  for (const [library, all] of heard) {
    if (all.length) hearSome(all);
    if (all.length) see(); else heard.delete(library);
  }
  tellAll();
  hangUp();
}

export const sockets: Bun.WebSocketHandler<Peer> = {
  maxPayloadLength: 64 * 1024 * 1024,
  // In seconds. For as long the others see somebody whose line went dead without a word.
  idleTimeout: 30,
  perMessageDeflate: true,
  open(socket) {
    const { data } = socket;
    const out: Outgoing = { said: [], now: false, held: [], at: 0, over: false };
    data.out = out;
    const say = (word: Word, canWait = false) => {
      if (out.over) return;
      if (out.said.push(word) === 1) waiting.add(socket);
      out.now ||= !canWait;
      see();
    };
    data.line = { session: data.session, id: crypto.randomUUID(), ready: false, many: false, here: null, awake: 0, send: say, close: (code, reason) => { say({ code, reason }); out.over = true; } };
    data.to.lines.add(data.line);
  },
  close({ data }) {
    // What it said before it went still counts.
    const all = heard.get(data.to.lines);
    while (all?.length) hearSome(all);
    data.to.leave(data.line!);
  },
  message({ data }, message) {
    const all = heard.get(data.to.lines);
    if (all) all.push({ peer: data, message }); else heard.set(data.to.lines, [{ peer: data, message }]);
    see();
  },
};

interface With { folder?: string; db?: Database; dist?: string | null; times?: { every: number; late: number }; reach?: Parameters<typeof createApp>[1]['reach']; ground?: Folder; port?: number; backups?: Backups }
/** `dist`: the folder of the app's own pages. Without them there is only what programs ask for. */
export function start(config: Config, { folder = DATA, db = openDatabase(join(folder, 'inkstone.db')), dist = join(import.meta.dir, '../../../../dist'), times, reach, ground = new Folder(join(folder, 'media')), port = config.port, backups }: With = {}): { app: App; server: Bun.Server<Peer> } {
  keepListIn(listsIn(folder));
  const app = createApp(config, { db, ground, pages: dist === null ? NO_PAGES : pagesFrom(dist), times, reach, backups, lock: lockIn(folder), room: 64 * 1024 * 1024, zip: (whole) => Bun.gzipSync(whole) });
  app.files.learn(ground.list());
  const server = Bun.serve<Peer>({
    port,
    maxRequestBodySize: MEDIA_LIMIT,
    fetch: (request, running) => app.fetch(request, {
      upgrade: (session) => (running.upgrade(request, { data: { to: app, session } }) ? undefined : null),
      wait: () => running.timeout(request, 0),
    }),
    websocket: sockets,
  });
  try {
    app.resume();
  } catch (error) {
    // Whoever starts another in its place needs the port.
    app.close();
    void server.stop(true);
    throw error;
  }
  const clock = setInterval(() => void app.keepTime().catch((error: unknown) => console.error('schedule', error)), 1000);
  // Texts are read for their words while nobody waits for them, and those that were written in every now and then.
  const reader = setInterval(() => app.words.readOn(READ_MS), READ_EVERY_MS);
  const again = setInterval(() => app.words.again(), 60_000);
  app.words.again();
  for (const timer of [clock, reader, again]) timer.unref();
  const stop = server.stop.bind(server);
  server.stop = (now) => { for (const timer of [clock, reader, again]) clearInterval(timer); tellAll(); tellLater(); hangUp(); return stop(now); };
  return { app, server };
}
