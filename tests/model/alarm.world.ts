// What the journeys at the edge share: the real `Inkstone` of edge.ts over a
// database in memory, an alarm slot that behaves as the platform's does (one
// slot, taken out before the handler runs, tried again up to six times), an
// object that can be rebuilt over the same database, and a `fetch` that answers
// for the Worker's own address the way a deployment would.
//
// Not covered: sockets, the bucket, sites and hooks, real hibernation (a
// rebuild is a new object; the old one is stopped), real time (the clock is
// moved by hand).

import { Database } from 'bun:sqlite';

import { Inkstone } from '#core/server/edge.ts';

export const ORIGIN = 'https://ink.example.workers.dev';
const KEY = 'rain on the roof';
const RETRIES = 6;

/** How a fetch of the Worker's own address is answered. */
export type Own = 'refused' | 'served' | 'thrown';

const Real = Date;
let ahead = 0;
/** The clock, moved on: `new Date()` has to agree with `Date.now()`. */
class Moved extends Real {
  constructor(...given: unknown[]) { super(...(given.length ? given : [Real.now() + ahead]) as [number]); }
  static override now() { return Real.now() + ahead; }
}
export const pass = (ms: number) => { ahead += ms; };

export async function platform(own: Own, env: Record<string, string> = {}) {
  ahead = 0;
  globalThis.Date = Moved as DateConstructor;
  const db = new Database(':memory:', { strict: true });
  let alarm: number | null = null;
  let tried = 0;
  const broken = { storage: false };
  let object!: Inkstone;
  let alive = { is: true };
  let vars: Record<string, string> = { LINK_KEY: KEY, ...env };
  const asked: string[] = [];
  /** While not, the pages are not to be had: a release stays on its way. */
  const pages = { up: true };
  /** What goes wrong: so many publishes to come, and the reminders. */
  const fails = { publish: 0, reminders: false };
  const away = () => new Response('', { status: 503 });
  const hold = () => {
    const releases = (object as any).app?.releases;
    const home = releases?.atHome;
    if (home) releases.atHome = (request: Request) => (pages.up ? home(request) : Promise.resolve(away()));
    const app = (object as any).app;
    if (!app) return;
    const publish = releases.publish.bind(releases);
    releases.publish = async (...given: unknown[]) => {
      if (fails.publish > 0) { fails.publish -= 1; throw new Error('string or blob too big'); }
      return publish(...given);
    };
    const run = app.reminders.run.bind(app.reminders);
    app.reminders.run = (now?: number) => { if (fails.reminders) throw new Error('no reminders'); run(now); };
  };

  const build = () => {
    const mine = alive = { is: true };
    const check = () => { if (!mine.is) throw new Error('this object is gone'); if (broken.storage) throw new Error('storage failed'); };
    const sql = { exec: (text: string, ...given: any[]) => {
      check();
      if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
      const rows = db.query(text).all(...given) as Record<string, unknown>[];
      return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
    } };
    const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => alarm, setAlarm: async (at: number) => { if (!mine.is) throw new Error('this object is gone'); alarm = at; tried = 0; } }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
    object = new Inkstone(state as never, { INKSTONE: {}, MEDIA: {}, ASSETS: { fetch: async () => new Response('<!doctype html><html><head></head><body></body></html>') }, ...vars } as never);
    hold();
  };
  build();

  const outside = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin !== ORIGIN) throw new Error('nothing outside here');
    asked.push(url.pathname);
    if (!pages.up) return away();
    if (own === 'thrown') throw new Error('error 1042');
    if (own === 'refused') return new Response('error code: 1042', { status: 404 });
    return object.fetch(new Request(url, init));
  }) as typeof fetch;

  const app = () => (object as any).app;
  const ask = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const answer = await object.fetch(new Request(`${ORIGIN}${path}`, body === undefined ? { headers } : { method: 'POST', body: JSON.stringify(body), headers }));
    return { status: answer.status, text: await answer.text(), cookie: answer.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const { cookie } = await ask('/api/login/key', { key: KEY });
  await ask('/api/account', { name: 'Lin', email: 'lin@example.com' }, { cookie });
  await ask('/api/me', undefined, { cookie });
  alarm = null;
  hold();

  const write = (id: string) => {
    const { store, texts } = app();
    store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title: id, slug: id, lang: 'en' }, at: new Date().toISOString() }, 'owner');
    store.write(id, texts.difference(store.doc(id), texts.piece('Words.')), 'owner');
  };

  return {
    ask, write, asked, broken, pages, fails, app,
    signed: (path: string, body?: unknown) => ask(path, body, { cookie }),
    alarm: () => alarm,
    /** The platform's part: what is armed and has come is taken out and run. */
    async fire(): Promise<'ran' | 'threw' | 'nothing'> {
      if (alarm === null || alarm > Date.now()) return 'nothing';
      alarm = null;
      const before = tried;
      try { await object.alarm(); tried = 0; return 'ran'; } catch {
        tried = before + 1;
        if (tried <= RETRIES && alarm === null) alarm = Date.now() + 1000 * 2 ** tried;
        return 'threw';
      }
    },
    /** A rebuild: eviction, hibernation or a deploy. `next`: other variables. */
    rebuild(next?: Record<string, string>) {
      alive.is = false;
      const old = app();
      old?.close();
      if (next) vars = { LINK_KEY: KEY, ...next };
      build();
    },
    /** The object wakes by a socket that closes: nothing is asked of it. */
    socketClosed: () => object.webSocketClose({} as never),
    out: (id: string) => Boolean(app().releases.publishedAs(id)),
    post: (id: string) => app().store.get('post', id),
    releases: () => app().store.list('release') as { id: string; kind: string; state: string; error: string | null }[],
    /** Until nothing is under way, with the clock moved on so that a watch gives up. */
    async settle(ms = 13 * 60_000) {
      await Bun.sleep(50);
      if (app()?.releases.busy) pass(ms);
      for (let n = 0; n < 100 && app()?.releases.busy; n += 1) await Bun.sleep(100);
    },
    close() {
      app()?.releases.stop();
      alive.is = false;
      globalThis.fetch = outside;
      globalThis.Date = Real;
    },
  };
}
export type Platform = Awaited<ReturnType<typeof platform>>;
