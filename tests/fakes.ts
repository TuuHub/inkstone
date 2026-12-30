// Browsers without a browser: the real sync layer over a real socket to the
// real server, on a database in memory. A tab can be killed, a line can be
// cut, and the server can stop at any moment and come back.

import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

import { words } from '../packages/merge/tests/hands.ts';
import type { Sync } from '../src/client/sync/sync.ts';
import type { Backups } from '#core/server/backup.ts';

type Any = Record<string, any>;

export const RealSocket = globalThis.WebSocket;
const RealChannel = globalThis.BroadcastChannel;

export class Place {
  /** Every library in one test file has a port of its own, and so has every file of those that run beside it (`bun test --parallel`). */
  private static next = Number(process.env.PORTS ?? 4801 + 1000 * Number(process.env.BUN_TEST_WORKER_ID ?? 0));
  readonly port = Place.next++;
  readonly origin = `http://localhost:${this.port}`;
  readonly folder = mkdtempSync(join(tmpdir(), 'inkstone-off-'));
  /** More of what it is told from outside. GitHub is not asked for a newer version: a test would wait as long as it does. */
  env: Record<string, string> = {};
  file = join(this.folder, 'one.db');
  up: { app: Any; server: { stop(now: boolean): unknown }; db: { close(): void }; backups?: Backups } | null = null;
  cookie = '';

  /** With copies of the database only where a test is about them. `counted`: as at Cloudflare, where every row counts. */
  async start({ copies = false, counted = false } = {}): Promise<this> {
    const { Folder, openDatabase, readConfig, start } = await import('#core/server/machine.ts');
    const db = openDatabase(this.file);
    if (counted) Object.assign(db, { counted });
    const backups = copies ? new (await import('#core/server/backup.ts')).Backups(db, join(this.folder, 'copies')) : undefined;
    const { app, server } = start(readConfig({ PORT: String(this.port), ORIGIN: this.origin, UPDATES: 'off', ...this.env }, this.folder), { folder: this.folder, db, dist: this.folder, ground: new Folder(join(this.folder, 'media')), backups });
    this.up = { app, server, db, backups };
    const code = app.auth.makeLink().split('#')[1]!;
    const answer = await RealFetch(`${this.origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code }), headers: { origin: this.origin } });
    this.cookie = answer.headers.get('set-cookie')!.split(';')[0]!;
    return this;
  }

  /** Lets somebody in, and says how they come. */
  async invite(leave: Any): Promise<{ id: string; cookie: string; allow(leave: Any): Promise<void>; remove(): Promise<void>; lend(place: string, may: string | null): Promise<void> }> {
    const ask = async (method: string, path: string, body?: Any) => {
      const answer = await RealFetch(`${this.origin}/api/${path}`, { method, body: JSON.stringify(body), headers: { origin: this.origin, cookie: this.cookie } });
      if (!answer.ok) throw new Error(`${path}: ${answer.status} ${await answer.text()}`);
      return answer;
    };
    await ask('POST', 'account', { name: 'One', email: 'one@example.com' });
    const { person: { id }, link } = await (await ask('POST', 'people', { email: `${crypto.randomUUID()}@example.com`, ...leave })).json() as Any;
    const answer = await RealFetch(`${this.origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code: link.split('#')[1] }), headers: { origin: this.origin } });
    return {
      id,
      cookie: answer.headers.get('set-cookie')!.split(';')[0]!,
      allow: async (next) => { await ask('PATCH', `people/${id}`, next); },
      remove: async () => { await ask('DELETE', `people/${id}`); },
      lend: async (place, may) => { await (may ? ask('PUT', `places/${place}/people/${id}`, { may }) : ask('DELETE', `places/${place}/people/${id}`)); },
    };
  }

  /** At once, with whatever was under way. */
  stop(): void {
    void this.up?.server.stop(true);
    // Nobody is told goodbye, but no timer may find the database closed.
    this.up?.app.lines.clear();
    this.up?.app.close();
    this.up?.db.close();
    this.up = null;
  }

  get store(): Any { return this.up!.app.store; }
  text(body: string): string { return words(this.store.doc(body)); }
}
const RealFetch = globalThis.fetch;

export * from '../packages/merge/tests/hands.ts';

const lines = new Map<string, { reach: () => string; cookie: () => string; sockets: Set<WebSocket>; lag: () => number }>();
interface Way { due: number; waits: (() => void)[] }
class TabSocket extends RealSocket {
  constructor(address: string, options?: unknown) {
    // Tests that come after these in one run open real lines by this name.
    const line = lines.get(address.split('/').at(-1)!);
    super(line ? line.reach() : address, (line ? { headers: { cookie: line.cookie() } } : options) as never);
    line?.sockets.add(this);
    this.addEventListener('close', () => line?.sockets.delete(this));
    this.lag = line?.lag ?? (() => 0);
  }
  private readonly lag: () => number;
  private readonly there: Way = { due: 0, waits: [] };
  private readonly back: Way = { due: 0, waits: [] };
  /** In the order they went, and never where the line went down before. */
  private later(way: Way, work: () => void): void {
    const now = performance.now();
    way.due = Math.max(way.due, now + this.lag());
    if (way.due <= now && !way.waits.length) { work(); return; }
    way.waits.push(work);
    // Timers may change places, so each takes whatever is first.
    setTimeout(() => { const next = way.waits.shift()!; if (this.readyState === WebSocket.OPEN) next(); }, way.due - now);
  }
  override send(data: Parameters<WebSocket['send']>[0]): void { this.later(this.there, () => super.send(data)); }
  override set onmessage(hear: ((event: MessageEvent) => void) | null) { super.onmessage = hear && ((event: MessageEvent) => this.later(this.back, () => hear(event))); }
  override get onmessage() { return super.onmessage as ((event: MessageEvent) => void) | null; }
}

/** What a browser keeps by name, with room for so much. */
class Shelf {
  private kept = new Map<string, string>();
  room = 5_000_000;
  get length(): number { return this.kept.size; }
  key(at: number): string | null { return [...this.kept.keys()][at] ?? null; }
  getItem(name: string): string | null { return this.kept.get(name) ?? null; }
  setItem(name: string, what: string): void {
    if (name.length + what.length > this.room) throw new Error('No room');
    this.kept.set(name, what);
  }
  removeItem(name: string): void { this.kept.delete(name); }
}

/** One browser on one device. Its tabs share what it keeps. */
export class Browser {
  private static count = 0;
  readonly name = `b${Browser.count++}`;
  readonly database = new IDBFactory();
  readonly shelf = new Shelf();
  tabs = new Set<Tab>();
  online = true;
  /** How long what it says and hears is on its way, in ms. */
  lag = (): number => 0;
  /** `packs`: a new one gets its texts in packs, however few there are. */
  constructor(readonly place: Place, readonly person?: { id: string; cookie: string }, readonly packs = false) {}

  async open(): Promise<Tab> {
    const browser = this;
    const sockets = new Set<WebSocket>();
    let dead = false;
    const target = new EventTarget();
    const g = globalThis as Any;
    g.indexedDB = this.database;
    g.localStorage = this.shelf;
    g.BroadcastChannel = class extends RealChannel {
      constructor(name: string) { super(`${browser.name}:${name}`); (this as Any).unref?.(); channels.add(this); }
    };
    const channels = new Set<BroadcastChannel>();
    // The name is looked up anew for each line, by whichever tab wants one: the address says which that is.
    const me = String(lines.size);
    lines.set(me, { reach: () => (browser.online && !dead ? `${browser.place.origin.replace('http', 'ws')}/sync` : 'ws://localhost:1/none'), cookie: () => browser.person?.cookie ?? browser.place.cookie, sockets, lag: () => browser.lag() });
    g.WebSocket = TabSocket;
    g.window = Object.assign(target, { setTimeout, clearTimeout, setInterval, clearInterval, location: { reload: () => undefined, pathname: '/' } });
    g.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    g.sessionStorage = { getItem: () => null, setItem: () => undefined };
    // What a tab asks for besides its line says which tab it is too, as all of them have this one between them.
    g.fetch = (input: string, init?: RequestInit) => {
      const [, name, path] = /^http:\/\/tab\/(\d+)(\/.*)$/u.exec(String(input)) ?? [];
      const line = lines.get(name!);
      if (line) return RealFetch(line.reach().replace('ws', 'http').replace('/sync', '') + path, { ...init, headers: { cookie: line.cookie() } });
      return typeof input === 'string' && input.startsWith('/') ? Promise.reject(new TypeError('nobody asks for this here')) : RealFetch(input, init);
    };
    const { Sync } = await import('../src/client/sync/sync.ts');
    const { Others } = await import('../src/client/others.ts');
    const sync = await Sync.start(`ws://tab/${me}`, undefined, this.person?.id);
    if (this.packs) (sync as Any).packs = { from: 1, each: 1 };
    const others = new Others(sync);
    const told: Tab['told'] = [];
    const { hear } = sync as Any;
    (sync as Any).hear = (message: Tab['told'][number]) => { told.push(message); hear.call(sync, message); };
    const tab: Tab = {
      sync, told,
      cut: () => { for (const socket of sockets) (socket as Any).terminate(); },
      kill: () => {
        dead = true;
        this.tabs.delete(tab);
        const inside = sync as Any;
        inside.connect = () => undefined;
        inside.shut = true;
        for (const timer of ['retry', 'sendTimer', 'restTimer', 'watch', 'sweeper']) { clearTimeout(inside[timer]); clearInterval(inside[timer]); }
        for (const text of (inside.texts as Map<string, Any>).values()) clearTimeout(text.timer as number);
        for (const channel of channels) channel.close();
        for (const socket of sockets) (socket as Any).terminate();
      },
      slow: () => { (sync as Any).disk.put = () => new Promise(() => undefined); },
      leave: () => { (sync as Any).flush(); tab.kill(); },
      text: async (body: string, looks = true) => { if (looks) others.open(body); const held = sync.open(body); await held.ready; return held.doc; },
    };
    this.tabs.add(tab);
    return tab;
  }

  /** The line of every tab goes down, or may come up again. */
  goOffline(): void { this.online = false; for (const tab of this.tabs) tab.cut(); }
  goOnline(): void { this.online = true; for (const tab of this.tabs) (tab.sync as Any).connect(true); }
}

export interface Tab {
  sync: Sync;
  /** What the server said to it by its line, but for the texts. */
  told: { type: string; whole?: number; bodies?: Record<string, number> }[];
  cut(): void;
  kill(): void;
  /** Its page is so slow that nothing it writes from now on gets to the disk the usual way. */
  slow(): void;
  /** Left by its writer, which it hears of, and then no more. */
  leave(): void;
  /** `looks`: as on a page that shows it. Without, only the copy of it is kept up. */
  text(body: string, looks?: boolean): Promise<Y.Doc>;
}

export const until = async (true_: () => unknown, what = 'it', ms = 4000): Promise<void> => {
  const end = Date.now() + ms;
  while (!true_()) {
    if (Date.now() > end) throw new Error(`Waited too long for ${what}`);
    await Bun.sleep(5);
  }
};
/** What each tab still waits for, for when it waits in vain. */
export const state = (...tabs: Tab[]) => tabs.map(({ sync }) => {
  const { status, greeted, pending, meta, texts, behind, stuck, inFlight } = sync as Any;
  return JSON.stringify({
    status, greeted, pending, behind, stuck: [...stuck], inFlight: [...inFlight], owes: [...meta.values()].filter(({ open }: Any) => Object.keys(open).length),
    texts: [...texts].filter(([, text]: [string, Any]) => text.waiting.length || text.acked < text.sent || !text.level).map(([body, { waiting, sent, acked, level, held }]: [string, Any]) => [body, waiting.length, sent, acked, level, held]),
  });
}).join('\n');
export const settled = (...tabs: Tab[]) => until(() => tabs.every(({ sync }) => sync.status === 'synced'), 'everything to be sent')
  .catch((error: Error) => { throw new Error(`${error.message}\n${state(...tabs)}`); });
