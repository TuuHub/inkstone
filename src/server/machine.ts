// Inkstone on a machine of your own, with Bun: the database and the files in a
// folder, the app's pages from the build, and one port for all of it.

import * as sqlite from 'bun:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { join, normalize } from 'node:path';

import { createApp, type App, type Line, type Pages } from './app.ts';
import { configFrom, type Config, type ConfigFile } from './config.ts';
import { prepare, type Database } from './db.ts';
import { MEDIA_LIMIT, type Coming, type Ground } from './files.ts';
import { keepListIn } from './outside.ts';

export const DATA = process.env.DATA_DIR ?? 'data';

export function readConfig(env: Record<string, string | undefined> = process.env, folder = DATA): Config {
  const path = join(folder, 'config.json');
  return configFrom(existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as ConfigFile) : {}, env);
}

export function openDatabase(path?: string): Database & { close(): void } {
  if (!path) mkdirSync(DATA, { recursive: true });
  const db = new sqlite.Database(path ?? join(DATA, 'inkstone.db'), { create: true, strict: true }) as unknown as Database & { close(): void };
  // FULL: a page lets go of its own copy of a change once it hears that the
  // change is on the disk, so it has to be there even if the power goes next.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
  return prepare(db);
}

/** Waits until it is on the disk itself, or as near as the system can tell. */
async function sure(path: string): Promise<void> {
  const file = await open(path, 'r');
  // Some file systems will not do it for a folder.
  try { await file.sync(); } catch { /* It is as sure as it gets. */ } finally { await file.close(); }
}

/** A folder for the files, and for those on their way through. */
export class Folder implements Ground {
  readonly kind = 'disk';

  constructor(private folder = join(DATA, 'media')) {
    mkdirSync(folder, { recursive: true });
  }

  /** What lies there already. Names that begin with a dot were left halfway. */
  list(): { name: string; size: number }[] {
    return readdirSync(this.folder).filter((name) => !name.startsWith('.')).map((name) => ({ name, size: statSync(join(this.folder, name)).size }));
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
      const zips = /\.(?:js|css|html|svg|webmanifest)$/u.test(file.name ?? '') && request.headers.get('accept-encoding')?.includes('gzip');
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

const lists = {
  read: (name: string) => {
    const path = join(DATA, name);
    return existsSync(path) ? { text: readFileSync(path, 'utf8'), at: statSync(path).mtimeMs } : null;
  },
  write: (name: string, text: string) => { mkdirSync(DATA, { recursive: true }); writeFileSync(join(DATA, name), text); },
};

/** Whoever is at the other end of a socket, and the library they are in. */
export interface Peer { to: Pick<App, 'lines' | 'leave' | 'hear'>; session: string; line?: Line }

export const sockets: Bun.WebSocketHandler<Peer> = {
  maxPayloadLength: 64 * 1024 * 1024,
  idleTimeout: 60,
  perMessageDeflate: true,
  open(socket) {
    const line: Line = {
      session: socket.data.session,
      id: crypto.randomUUID(),
      ready: false,
      here: null,
      // 0: too much was waiting, and this was left out. The page has to start over, or it would never know.
      send: (message) => { if (socket.send(message as string) === 0) socket.terminate(); },
      close: (code, reason) => socket.close(code, reason),
    };
    socket.data.line = line;
    socket.data.to.lines.add(line);
  },
  close({ data }) { data.to.leave(data.line!); },
  message({ data }, message) { data.to.hear(data.line!, message); },
};

export function start(config: Config, { db = openDatabase(), dist = join(import.meta.dir, '../../dist'), times, reach, ground = new Folder(), port = config.port }: { db?: Database; dist?: string; times?: { every: number; late: number }; reach?: Parameters<typeof createApp>[1]['reach']; ground?: Folder; port?: number } = {}): { app: App; server: Bun.Server<Peer> } {
  keepListIn(lists);
  const app = createApp(config, { db, ground, pages: pagesFrom(dist), times, reach });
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
  app.resume();
  return { app, server };
}
