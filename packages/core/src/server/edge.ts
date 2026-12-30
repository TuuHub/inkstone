// Inkstone at the edge, on Cloudflare: one object holds the database and the
// sockets, a bucket holds the files, and
// the app's own pages lie with the network. Everything else is the same code
// as on a machine.

import { createHash } from 'node:crypto';

import { createApp, type App, type Line, type Pages } from './app.ts';
import { Auth, LINK_MINUTES } from './auth.ts';
import { changing, note, noted } from './bookmarks.ts';
import { configFrom, LEAST_KEY, WrongSetting, type Config, type ConfigFile } from './config.ts';
import { isSpent, prepare, TooNew, type Database } from './db.ts';
import { answerWith, typeOf, type Coming, type Ground } from './files.ts';
import { AWAKE_MS as WATCHED_MS } from './reminders.ts';
import { PING, PONG } from '../shared/protocol.ts';

// --- The parts of the platform that are used here ------------------------------------

interface Fetcher { fetch(request: Request | string): Promise<Response> }
interface R2Body { size: number; body: ReadableStream<Uint8Array> }
interface Part { partNumber: number; etag: string }
interface Upload {
  uploadPart(number: number, body: Uint8Array): Promise<Part>;
  complete(parts: Part[]): Promise<unknown>;
  abort(): Promise<void>;
}
interface R2 {
  createMultipartUpload(key: string): Promise<Upload>;
  list(options: { prefix: string; cursor?: string }): Promise<{ objects: { key: string; uploaded: Date }[]; truncated: boolean; cursor?: string }>;
  head(key: string): Promise<{ size: number } | null>;
  get(key: string, options?: { range: { offset: number; length: number } }): Promise<R2Body | null>;
  put(key: string, body: ReadableStream | Uint8Array, options?: { httpMetadata: { contentType: string; cacheControl?: string } }): Promise<unknown>;
  delete(key: string | string[]): Promise<void>;
}
interface Cursor { toArray(): Record<string, unknown>[]; rowsWritten: number }
interface State {
  storage: {
    sql: { exec(sql: string, ...given: unknown[]): Cursor };
    transactionSync<Result>(work: () => Result): Result;
    getAlarm(): Promise<number | null>;
    setAlarm(at: number): Promise<void>;
    getCurrentBookmark?(): Promise<string>;
    onNextSessionRestoreBookmark?(bookmark: string): Promise<string>;
    get(key: string): Promise<unknown>;
    put(key: string, value: unknown): Promise<void>;
  };
  blockConcurrencyWhile(work: () => Promise<void>): unknown;
  abort?(reason: string): void;
  acceptWebSocket(socket: EdgeSocket): void;
  setWebSocketAutoResponse?(pair: unknown): void;
  getWebSocketAutoResponseTimestamp?(socket: EdgeSocket): Date | null;
  getWebSockets(): EdgeSocket[];
}
interface EdgeSocket { send(message: string | Uint8Array): void; close(code: number, reason?: string): void; serializeAttachment(value: unknown): void; deserializeAttachment(): unknown }
declare const WebSocketRequestResponsePair: (new (request: string, response: string) => unknown) | undefined;
declare const WebSocketPair: new () => { 0: EdgeSocket; 1: EdgeSocket };
declare const FixedLengthStream: new (length: number) => TransformStream<Uint8Array, Uint8Array>;

interface Env extends Record<string, unknown> {
  INKSTONE: { idFromName(name: string): unknown; get(id: unknown): Fetcher };
  MEDIA: R2;
  ASSETS: Fetcher;
  /** What `config.json` holds on a machine. */
  CONFIG?: ConfigFile | string;
  /** How many gigabytes of files are taken in, or `off`. */
  MEDIA_GB?: unknown;
  /** The address at which the bucket itself is open to readers. */
  MEDIA_URL?: unknown;
}

// --- The database ----------------------------------------------------------------------

/** A row in the storage of an object holds no more. */
const ROW = 8 * 1024 * 1024;

function database(storage: State['storage']): Database {
  const plain = (row: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(row)) if (value instanceof ArrayBuffer) row[name] = new Uint8Array(value);
    return row;
  };
  return {
    most: ROW,
    counted: true,
    query: <Row, Given extends unknown[]>(text: string) => {
      const ask = (given: Given) => storage.sql.exec(text, ...given);
      return {
        all: (...given: Given) => ask(given).toArray().map(plain) as Row[],
        get: (...given: Given) => { const [row] = ask(given).toArray(); return row ? plain(row) as Row : null; },
        run: (...given: Given) => { const done = ask(given); done.toArray(); return { changes: done.rowsWritten }; },
      };
    },
    transaction: (work) => () => storage.transactionSync(work),
    exec: (text) => { storage.sql.exec(text); },
  };
}

// --- The files ---------------------------------------------------------------------------

/** So much may be held whole. Anything larger goes through the bucket. */
const SMALL = 8 * 1024 * 1024;
const PASSING = 'coming/';
/** What is older than this there was left by one that stopped. No request holds its own so long. */
const DAY_MS = 24 * 60 * 60_000;

/** What R2 keeps for nothing: https://developers.cloudflare.com/r2/pricing/ */
const FREE_GB = 10;
/** In all that is kept there. Whoever pays for more says how much. */
function roomIn(said: unknown): number | undefined {
  const gb = said === undefined || said === null || said === '' ? FREE_GB : /^(?:off|no)$/iu.test(String(said)) ? Infinity : Number(said);
  if (!(gb > 0)) throw new WrongSetting('MEDIA_GB has to be a number of gigabytes, or off');
  return gb === Infinity ? undefined : gb * 1e9;
}

/** What a reader takes from there does not come through the Worker, so it is not counted. */
function openAt(said: unknown): string | undefined {
  if (said === undefined || said === null || said === '') return undefined;
  const url = URL.parse(String(said).trim());
  if (url?.protocol !== 'https:' || url.search || url.hash || url.username) throw new WrongSetting('MEDIA_URL has to be the https address of the bucket, such as https://media.example.com');
  // Not all of it: a "?" with nothing after it would stay, and what comes after that is no path.
  return `${url.origin}${url.pathname}`.replace(/\/+$/u, '');
}

/** Bytes whose number is known, which is what the bucket and others want to be told first. */
const measured = (body: ReadableStream<Uint8Array>, size: number) => body.pipeThrough(new FixedLengthStream(size));

class BoundBucket implements Ground {
  readonly kind = 'r2';

  constructor(private r2: R2, readonly most?: number, readonly openAt?: string) {}

  async take(body: ReadableStream<Uint8Array>, limit: number, length: number | null): Promise<Coming | null> {
    if (length !== null && (length > limit || length < 1)) { await body.cancel(); return null; }
    const sum = createHash('sha256');
    if (length === null || length <= SMALL) return this.gather(body, limit, sum);
    const key = `${PASSING}${crypto.randomUUID()}`;
    try {
      await this.r2.put(key, measured(body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, to) { sum.update(chunk); to.enqueue(chunk); } })), length));
    } catch (error) {
      await this.discard(key);
      throw error;
    }
    return this.passing(key, sum.digest('hex'), length);
  }

  /**
   * One that does not say how long it is, or says it is small. It is held until
   * there is more of it than memory should have, and from then on goes to the
   * bucket in parts, which there have to be all as large but the last.
   */
  private async gather(body: ReadableStream<Uint8Array>, limit: number, sum: ReturnType<typeof createHash>): Promise<Coming | null> {
    const key = `${PASSING}${crypto.randomUUID()}`;
    const reader = body.getReader();
    const parts: Part[] = [];
    let upload = null as Upload | null;
    let held = new Uint8Array(0);
    let filled = 0;
    let size = 0;
    const send = async () => {
      upload ??= await this.r2.createMultipartUpload(key);
      parts.push(await upload.uploadPart(parts.length + 1, held.subarray(0, filled)));
      filled = 0;
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > limit) { await reader.cancel(); await upload?.abort(); return null; }
        sum.update(value);
        for (let at = 0; at < value.length;) {
          // Sent only once more is known to follow, so the last part is never empty.
          if (filled === SMALL) await send();
          const piece = value.subarray(at, at + SMALL - filled);
          if (filled + piece.length > held.length) {
            const more = new Uint8Array(Math.min(SMALL, Math.max(filled + piece.length, held.length * 2)));
            more.set(held.subarray(0, filled));
            held = more;
          }
          held.set(piece, filled);
          filled += piece.length;
          at += piece.length;
        }
      }
      if (!size) return null;
      if (!upload) {
        const whole = held.slice(0, filled);
        return { hash: sum.digest('hex'), size, open: () => whole, drop: async () => undefined };
      }
      await send();
      await upload!.complete(parts);
    } catch (error) {
      // R2 itself gives up, after a week, on one that nobody ends.
      await upload?.abort().catch(() => undefined);
      await reader.cancel().catch(() => undefined);
      throw error;
    }
    return this.passing(key, sum.digest('hex'), size);
  }

  /** One that lies in the bucket until it has its place. */
  private passing(key: string, hash: string, size: number): Coming {
    return { hash, size, open: async () => measured((await this.r2.get(key))!.body, size), drop: () => this.discard(key) };
  }

  /** One that stays is taken away later, so it fails nothing. */
  private discard(key: string): Promise<void> {
    return this.r2.delete(key).catch((error: unknown) => console.error('drop', key, error instanceof Error ? error.message : error));
  }

  /**
   * Takes away what was left on its way in. What else lies there without being
   * written down stays as it is: the bucket may be that of another Inkstone too,
   * and what is written down here can be thrown out here.
   */
  async sweep(): Promise<void> {
    let cursor: string | undefined;
    do {
      const page = await this.r2.list({ prefix: PASSING, cursor });
      const old = page.objects.filter(({ uploaded }) => uploaded.getTime() < Date.now() - DAY_MS).map(({ key }) => key);
      if (old.length) await this.r2.delete(old);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }

  async put(name: string, coming: Coming, type: string): Promise<void> {
    await this.r2.put(name, await coming.open() as ReadableStream | Uint8Array, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } });
  }

  async read(name: string, part?: [number, number]): Promise<ReadableStream<Uint8Array> | null> {
    const found = await this.r2.get(name, part && { range: { offset: part[0], length: part[1] - part[0] + 1 } });
    // A length of its own, or it goes out in chunks of none.
    return found && measured(found.body, part ? part[1] - part[0] + 1 : found.size);
  }

  /** All of it, and how long it is, for one look instead of two. */
  async whole(name: string): Promise<{ size: number; body: ReadableStream<Uint8Array> } | null> {
    const found = await this.r2.get(name);
    return found && { size: found.size, body: measured(found.body, found.size) };
  }

  size(name: string): Promise<number | null> { return this.r2.head(name).then((found) => found?.size ?? null); }
  remove(name: string): Promise<void> { return this.r2.delete(name); }
}

// --- The app's pages ------------------------------------------------------------------------

function pagesFrom(assets: Fetcher): Pages {
  const at = (path: string) => assets.fetch(new Request(new URL(path, 'https://pages.invalid')));
  return {
    index: async () => (await at('/index.html')).text(),
    async file(path, _request, headers) {
      const page = path.endsWith('/') ? null : await at(path);
      if (!page?.ok && /\.\w+$/u.test(path)) return new Response(null, { status: 404 });
      const found = page?.ok ? page : await at('/index.html');
      const answer = new Response(found.body, found);
      for (const [name, value] of Object.entries({ 'Cache-Control': 'no-cache', ...headers })) answer.headers.set(name, value);
      return answer;
    },
  };
}

// --- The object --------------------------------------------------------------------------------

const away = (words: string) => new Response(`${words}\n`, { status: 503, headers: { 'Cache-Control': 'no-store' } });

/** `CONFIG` as text. Empty is as good as none. */
function parsed(text: string): ConfigFile {
  if (!text.trim()) return {};
  try { return JSON.parse(text) as ConfigFile; } catch (error) { throw new WrongSetting(`CONFIG is not JSON (${error instanceof Error ? error.message : String(error)})`); }
}

/** Where the browser is. Cloudflare has HTTPS for every address, also when somebody came without. */
export function opened(address: string): string {
  const url = new URL(address);
  if (!/^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/u.test(url.hostname)) url.protocol = 'https:';
  return url.origin;
}

/** So long a wrong key holds up the next, where the library cannot count tries. */
const SLOWED_MS = 5000;

/** So long the answer has to get out before the object is started again. */
const LEAVING_MS = 500;

/** Often enough that what is under way is not put to sleep. */
const AWAKE_MS = 20_000;
/** What could not be done when its time came is tried again after so long. */
const AGAIN_MS = 60_000;

export class Inkstone {
  private app!: App;
  private db: Database;
  /** Why it does not run, and what to do about it. */
  private trouble = '';
  /** The address it goes by is the one it has for good. */
  private isHome = false;
  private known = new WeakMap<EdgeSocket, Line>();
  /** When the bucket was last looked through, as far as this one knows. */
  private tidied = 0;

  /** Until when the next try waits, where the library cannot count them. */
  private slowed = 0;

  constructor(private state: State, private env: Env) {
    this.db = database(state.storage);
    // Whether anybody is there is asked twice a minute by every page that somebody looks at. Nobody has to wake up for that.
    if (state.setWebSocketAutoResponse && typeof WebSocketRequestResponsePair !== 'undefined') state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    const change = state.storage.getCurrentBookmark && changing(this.db);
    if (!change) { this.start(); return; }
    // Nothing else is heard until this is done.
    state.blockConcurrencyWhile(async () => {
      // Where it runs on your own machine to be tried out, Cloudflare has none. It goes on without.
      let bookmark: string | null = null;
      try { bookmark = await state.storage.getCurrentBookmark!(); } catch (error) { console.error('No way back was noted:', error); }
      this.start(bookmark === null ? undefined : () => note(this.db, change.was, bookmark));
    });
  }

  private start(noting?: () => void): void {
    const { state, env } = this;
    try {
      state.storage.transactionSync(() => { prepare(this.db); noting?.(); });
      // Without one of its own it stays where it was. Before that, whoever comes says where it is.
      const origin = env.ORIGIN || this.db.query<{ home: string | null }, []>('SELECT home FROM about').get()?.home;
      if (origin) this.open(this.config(origin as string));
      else this.config();
    } catch (error) {
      if (error instanceof TooNew) this.trouble = `${error.message} Deploy that version again${noted(this.db).length ? ', or go back to before the update, as the manual says' : ''}.`;
      else if (error instanceof WrongSetting) this.trouble = `${error.message}. Change it at Cloudflare, under Settings of this Worker.`;
      else throw error;
    }
  }

  private config(origin = ''): Config {
    const { CONFIG = {}, MEDIA_GB, MEDIA_URL } = this.env;
    roomIn(MEDIA_GB);
    openAt(MEDIA_URL);
    return configFrom(typeof CONFIG === 'string' ? parsed(CONFIG) : CONFIG, { ...this.env as Record<string, string | undefined>, ORIGIN: origin });
  }

  private open(config: Config): void {
    this.app = createApp(config, { db: this.db, ground: new BoundBucket(this.env.MEDIA, roomIn(this.env.MEDIA_GB), openAt(this.env.MEDIA_URL)), pages: pagesFrom(this.env.ASSETS) });
    // The sockets outlast the object: it wakes up to those that are open.
    for (const socket of this.state.getWebSockets()) {
      this.line(socket);
      const { run } = socket.deserializeAttachment() as { run?: string };
      if (run) this.app.store.goOn(run);
    }
    // A Worker cannot fetch its own address, so what it serves there it asks of itself.
    this.app.releases.atHome = async (request) => this.app.fetch(request, { upgrade: (): Response | null => null, wait: () => undefined });
    this.app.resume();
  }

  /** Until somebody has an account nothing hangs on the address, so it is the one that was opened. */
  private settle(request: Request): void {
    if (this.isHome) return;
    this.isHome = Boolean(this.env.ORIGIN) || (Boolean(this.app) && !this.app.auth.isNew());
    const origin = opened(request.url);
    if (this.isHome || this.app?.config.origin === origin) return;
    this.app?.close();
    this.open(this.config(origin));
  }

  private line(socket: EdgeSocket): Line {
    const there = this.known.get(socket);
    if (there) return there;
    const kept = () => socket.deserializeAttachment() as Pick<Line, 'session' | 'id' | 'ready' | 'many' | 'here' | 'awake'>;
    const { state } = this;
    const line: Line = {
      session: kept().session,
      id: kept().id,
      get ready() { return kept().ready; },
      set ready(ready) { socket.serializeAttachment({ ...kept(), ready }); },
      get many() { return kept().many; },
      set many(many) { socket.serializeAttachment({ ...kept(), many }); },
      get here() { return kept().here; },
      set here(here) { socket.serializeAttachment({ ...kept(), here }); },
      get awake() {
        const until = kept().awake;
        const asked = until ? state.getWebSocketAutoResponseTimestamp?.(socket)?.getTime() ?? 0 : 0;
        return asked ? Math.max(until, asked + WATCHED_MS) : until;
      },
      set awake(awake) { socket.serializeAttachment({ ...kept(), awake }); },
      // One that is on its way out has nothing to say to the others.
      send: (message) => { try { socket.send(message); } catch { this.app.leave(line); } },
      close: (code, reason) => socket.close(code, reason),
    };
    this.known.set(socket, line);
    this.app.lines.add(line);
    return line;
  }

  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    // Before all else: it is for when something is wrong.
    if (pathname === '/back' && request.method === 'POST') return this.back(request);
    if (this.trouble) return away(this.trouble);
    this.settle(request);
    if (!this.app.config.linkKey && this.app.auth.isNew()) return away('Nobody can sign in yet. Add a secret named LINK_KEY at Cloudflare, under Settings of this Worker: 12 characters or more, that you make up. Then open this page again.');
    if (pathname === '/link' && request.method === 'POST') return this.link(request);
    const answer = await this.app.fetch(request, {
      upgrade: (session) => {
        if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return null;
        const { 0: browser, 1: socket } = new WebSocketPair();
        socket.serializeAttachment({ session, id: crypto.randomUUID(), ready: false, many: false, here: null, awake: 0, run: this.app.store.run });
        this.state.acceptWebSocket(socket);
        this.line(socket);
        return new Response(null, { status: 101, webSocket: browser } as ResponseInit);
      },
      wait: () => undefined,
    });
    await this.stayAwake();
    void this.tidy();
    return answer;
  }

  /**
   * As `Auth.fits` for POST /link, and counted with it in the library. It asks nothing of the address, which may
   * be what is wrong. A library that was never opened may have nowhere to count: then a wrong key holds up the next.
   */
  private tries(key: string, said: string): boolean | { wait: number } {
    try {
      return new Auth(this.db, 'http://localhost', key).fits(said);
    } catch (error) {
      console.error('The tries could not be counted in the library:', error);
      const wait = this.slowed - Date.now();
      if (wait > 0) return { wait };
      const hash = (text: string) => createHash('sha256').update(text).digest('hex');
      const fits = hash(said.trim()) === hash(key);
      if (!fits) this.slowed = Date.now() + SLOWED_MS;
      return fits;
    }
  }

  /** The way back to how the library was before an update, as `back.ts` is on a machine. See bookmarks.ts. */
  private async back(request: Request): Promise<Response> {
    const said = (words: string, status = 200) => new Response(`${words}\n`, { status, headers: { 'Cache-Control': 'no-store' } });
    const key = typeof this.env.LINK_KEY === 'string' ? this.env.LINK_KEY.trim() : '';
    if (key.length < LEAST_KEY) return away(`Set the secret LINK_KEY first, to ${LEAST_KEY} characters or more.`);
    const fits = this.tries(key, (request.headers.get('authorization') ?? '').replace(/^Bearer /u, ''));
    if (!fits) return said('Not the key.', 401);
    if (fits !== true) return said(`Too many tries. Wait ${Math.ceil(fits.wait / 1000)} seconds.`, 429);

    const to = new URL(request.url).searchParams.get('to');
    if (!to) {
      const all = noted(this.db).map(({ at, was, becomes, bookmark }) => `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC, as ${was ?? 'an earlier version'} left it before ${becomes}:\n  ${bookmark}`);
      return said(all.length ? `${all.join('\n')}\n\nDeploy the version you want to have first. Then ask for /back?to= and one of these.` : 'No update of the last 30 days was noted.');
    }
    const { storage } = this.state;
    if (!storage.onNextSessionRestoreBookmark || !this.state.abort) return said('There is no way back here.', 501);
    if (!/^[\w-]{1,200}$/u.test(to)) return said('That is no bookmark.', 400);
    let undo: string;
    try { undo = await storage.onNextSessionRestoreBookmark(to); } catch (error) {
      return said(`Cloudflare did not take it: ${error instanceof Error ? error.message : String(error)}`, 400);
    }
    this.trouble = 'The library is going back to an earlier time. Open this page again in a minute.';
    // Not at once: the answer holds the only way to undo this.
    setTimeout(() => this.state.abort!('going back'), LEAVING_MS);
    return said(`Going back. To undo it, within 30 days, ask for:\n  /back?to=${undo}`);
  }

  /** Once a day, however often it wakes. Nobody waits for it, and nothing fails with it. */
  private async tidy(): Promise<void> {
    if (Date.now() - this.tidied < DAY_MS) return;
    this.tidied = Date.now();
    try {
      const last = Number(await this.state.storage.get('tidied') ?? 0);
      if (Date.now() - last < DAY_MS) { this.tidied = last; return; }
      await this.state.storage.put('tidied', this.tidied);
      await new BoundBucket(this.env.MEDIA).sweep();
    } catch (error) {
      console.error('tidy', error instanceof Error ? error.message : error);
    }
  }

  /** What `bun run link` prints on a machine. */
  private link(request: Request): Response {
    if (!this.app.config.linkKey) return away('Set the secret LINK_KEY first, to 12 characters or more.');
    const fits = this.app.auth.fits((request.headers.get('authorization') ?? '').replace(/^Bearer /u, ''));
    if (!fits) return new Response('Not the key.\n', { status: 401 });
    if (fits !== true) return new Response(`Too many tries. Wait ${Math.ceil(fits.wait / 1000)} seconds.\n`, { status: 429 });
    const minutes = Math.min(24 * 60, Math.max(1, Number(new URL(request.url).searchParams.get('minutes')) || LINK_MINUTES));
    return new Response(`Good once, for ${minutes} minutes: ${this.app.auth.makeLink(minutes)}\n`, { headers: { 'Cache-Control': 'no-store' } });
  }

  async webSocketMessage(socket: EdgeSocket, message: string | ArrayBuffer): Promise<void> {
    if (this.trouble) return;
    this.app.hear(this.line(socket), typeof message === 'string' ? message : new Uint8Array(message));
    return this.stayAwake();
  }

  webSocketClose(socket: EdgeSocket): void { this.gone(socket); }
  webSocketError(socket: EdgeSocket): void { this.gone(socket); }
  private gone(socket: EdgeSocket): void {
    const line = this.known.get(socket);
    if (line) this.app.leave(line);
  }

  /** While a page is watched or files move, nobody may be asking for anything. And a post may have its time. */
  private async stayAwake(): Promise<void> {
    const wake = Math.min(this.app.busy ? Date.now() + AWAKE_MS : Infinity, Math.max(Date.now(), this.app.next ?? Infinity));
    if (wake === Infinity) return;
    await this.arm(wake);
  }

  /** There is one alarm: it is set for the earliest that anything asks for. */
  private async arm(wake: number): Promise<void> {
    const set = await this.state.storage.getAlarm();
    if (set === null || wake < set) await this.state.storage.setAlarm(wake);
  }

  async alarm(): Promise<void> {
    // The platform has taken this one out. Whatever goes wrong here, there has to be another, or nothing
    // happens until somebody comes. A setting that is wrong now may be right by then.
    if (this.trouble) return this.arm(Date.now() + AGAIN_MS);
    if (!this.app) return;
    try {
      await this.app.keepTime();
    } catch (error) {
      console.error('alarm', error);
      // Not at once: what is due is still due, and would go round without end. What is still to come has its own time.
      const later = Date.now() + (this.app.busy ? AWAKE_MS : AGAIN_MS);
      const { next } = this.app;
      return this.arm(next !== null && next > Date.now() ? Math.min(later, next) : later);
    }
    await this.stayAwake();
    void this.tidy();
  }
}

/** What whoever looks for a way into some other program asks for, all day long. Nothing here is called that, so nobody is woken for it. Most of it does not even come here: see wrangler.jsonc. */
export const ELSEWHERE = /^(?!\/(?:api|media)\/).*\.(?:php\d?|aspx?|jspx?|cgi|env|ini|sql|bak|ya?ml)$|^\/(?:wp-|cgi-bin\/|\.(?!well-known\/))/iu;

/** Cloudflare begins anew at midnight UTC. */
function spent(error: unknown): Response {
  if (!isSpent(error)) throw error;
  console.error('spent', error);
  const now = Date.now();
  const answer = away('What Cloudflare gives for free in a day is used up. It goes on by itself at 00:00 UTC. Nothing you wrote is lost: what is not here yet waits in your browser.');
  answer.headers.set('Retry-After', String(Math.ceil((DAY_MS - (now % DAY_MS)) / 1000)));
  return answer;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (ELSEWHERE.test(pathname)) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    // Most of what readers ask for is a file in the bound bucket, and needs no more than that.
    const name = pathname.startsWith('/media/') ? pathname.slice(7) : '';
    const type = name && typeOf(name);
    if (type && /^(?:GET|HEAD)$/u.test(request.method)) {
      const ground = new BoundBucket(env.MEDIA);
      const all = request.method === 'GET' && !request.headers.has('range');
      const whole = all ? await ground.whole(name) : null;
      if (whole) return answerWith(request, type, whole.size, async () => whole.body);
      const size = all ? null : await ground.size(name);
      if (size !== null) {
        const answer = await answerWith(request, type, size, (part) => ground.read(name, part));
        // One taken away between the two looks is for the object, which says so as of any other that is not there.
        if (answer.status !== 404) return answer;
      }
    }
    try {
      return await env.INKSTONE.get(env.INKSTONE.idFromName('inkstone')).fetch(request);
    } catch (error) {
      return spent(error);
    }
  },
};
