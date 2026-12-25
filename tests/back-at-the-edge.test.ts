// The way back at Cloudflare. Its point-in-time recovery is not to be had anywhere
// else, so it stands in here as copies of the whole database, one for each bookmark.

import { Database } from 'bun:sqlite';
import { expect, setSystemTime, test } from 'bun:test';

import { Inkstone } from '#core/server/edge.ts';
import { BLOCKS } from '#core/shared/protocol.ts';

const LINK_KEY = 'rain on the roof';

/** An object's storage as Cloudflare keeps it: it outlasts the object, and can be taken back when that starts again. */
function platform({ isLocal = false } = {}) {
  let db = new Database(':memory:', { strict: true });
  const marks = new Map<string, Uint8Array>();
  let next: string | null = null;
  let stopped = 0;
  const mark = () => { const name = `mark-${marks.size + 1}`; marks.set(name, db.serialize()); return name; };
  const sql = { exec: (text: string, ...given: any[]) => {
    if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
    const rows = db.query(text).all(...given) as Record<string, unknown>[];
    return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
  } };
  const start = async (env: Record<string, unknown> = {}) => {
    if (next) { db = Database.deserialize(marks.get(next)!, { strict: true }); next = null; }
    let ready: Promise<void> = Promise.resolve();
    const state = {
      storage: {
        sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined, get: async () => undefined, put: async () => undefined,
        getCurrentBookmark: async () => { if (isLocal) throw new Error('Not here'); return mark(); },
        onNextSessionRestoreBookmark: async (name: string) => { if (!marks.has(name)) throw new Error('No such bookmark'); const undo = mark(); next = name; return undo; },
      },
      blockConcurrencyWhile: (work: () => Promise<void>) => { ready = work(); },
      abort: () => { stopped += 1; },
      acceptWebSocket: () => undefined, getWebSockets: () => [],
    };
    const object = new Inkstone(state as never, { INKSTONE: {}, MEDIA: { list: async () => ({ objects: [], truncated: false }) }, ASSETS: { fetch: async () => new Response('<html></html>') }, LINK_KEY, ...env } as never);
    await ready;
    const ask = async (path: string, key?: string) => {
      const answer = await object.fetch(new Request(`https://ink.example.workers.dev${path}`, key === undefined ? {} : { method: 'POST', headers: { authorization: `Bearer ${key}` } }));
      return { status: answer.status, text: await answer.text() };
    };
    // The app is put together when somebody first comes by. In a box: a store has a `then` of its own, which waiting for it would call.
    const open = async () => { await ask('/'); return { store: (object as unknown as { app: { store: any } }).app.store }; };
    return { object, ask, open };
  };
  return {
    start,
    /** As another version would have left it. */
    ran: (build: string, needs = BLOCKS) => { db.query('UPDATE about SET ran = ?, needs = ?').run(build, needs); },
    /** A library that was never opened by a version that counts tries. */
    cannotCount: () => { db.query('DROP TABLE tries').run(); },
    get stopped() { return stopped; },
  };
}

const post = (title: string) => ({ title, slug: title, lang: 'en', space: 'default' });
const bookmarks = (text: string) => text.match(/mark-\d+/gu) ?? [];
const leaving = () => Bun.sleep(700);

test('before a new version changes the library the point is noted, and there is a way back to it', async () => {
  const at = platform();
  const first = await at.start();
  // Nothing was there before, so nothing is noted.
  expect((await first.ask('/back', LINK_KEY)).text).toContain('No update');
  (await first.open()).store.add('post', 'one', post('one'));
  at.ran('1.0.0 old');
  const updated = await at.start();
  const listed = (await updated.ask('/back', LINK_KEY)).text;
  expect(listed).toContain('as 1.0.0 left it');
  const [before] = bookmarks(listed);
  (await updated.open()).store.add('post', 'two', post('two'));
  // Started again, the same version notes nothing more.
  expect(bookmarks((await (await at.start()).ask('/back', LINK_KEY)).text)).toEqual([before!]);

  // A later version has had it, and this one will not open it. The way back is there all the same.
  at.ran('9.0.0 new', BLOCKS + 1);
  const shut = await at.start();
  expect(await shut.ask('/')).toEqual({ status: 503, text: expect.stringContaining('go back to before the update') });
  expect((await shut.ask('/back', 'rain on the road')).status).toBe(401);
  expect((await shut.ask(`/back?to=${before}`, 'rain on the road')).status).toBe(401);
  expect((await shut.ask('/back?to=../x', LINK_KEY)).status).toBe(400);
  expect((await shut.ask('/back?to=mark-99', LINK_KEY)).status).toBe(400);
  expect(at.stopped).toBe(0);
  const gone = await shut.ask(`/back?to=${before}`, LINK_KEY);
  expect(gone.status).toBe(200);
  expect((await shut.ask('/')).text).toContain('going back');
  await leaving();
  expect(at.stopped).toBe(1);

  const back = await at.start();
  const { store } = await back.open();
  expect([store.get('post', 'one')?.title, store.get('post', 'two')]).toEqual(['one', null]);
  expect((await back.ask('/')).status).toBe(200);
  // And what was there is one request away.
  const [undo] = bookmarks(gone.text);
  await back.ask(`/back?to=${undo}`, LINK_KEY);
  await leaving();
  // It is as it was then, which this version does not open. The later one, stood in for here, finds everything.
  expect((await (await at.start()).ask('/')).status).toBe(503);
  at.ran('1.0.0 old');
  expect((await (await at.start()).open()).store.get('post', 'two')?.title).toBe('two');
});

test('only the last five updates stay noted', async () => {
  const at = platform();
  await at.start();
  for (let update = 0; update < 8; update += 1) { at.ran(`0.${update}.0 old`); await at.start(); }
  const listed = (await (await at.start()).ask('/back', LINK_KEY)).text;
  expect(bookmarks(listed)).toHaveLength(5);
  expect(listed).toContain('as 0.7.0 left it');
  expect(listed).not.toContain('as 0.2.0 left it');
});

test('where there are no bookmarks it starts all the same, and tries are counted', async () => {
  const at = platform({ isLocal: true });
  await at.start();
  at.ran('1.0.0 old');
  const object = await at.start();
  expect((await object.ask('/')).status).toBe(200);
  expect((await object.ask('/back', LINK_KEY)).text).toContain('No update');
  for (let tried = 0; tried < 5; tried += 1) await object.ask('/back', 'guess');
  expect((await object.ask('/back', LINK_KEY)).status).toBe(429);
});

test('where the library cannot count tries, the way back answers all the same', async () => {
  const at = platform();
  await at.start();
  at.ran('9.0.0 new', BLOCKS + 1);
  const shut = await at.start();
  at.cannotCount();
  const now = Date.now();
  expect((await shut.ask('/back', LINK_KEY)).status).toBe(200);
  expect((await shut.ask('/back', 'guess')).status).toBe(401);
  expect((await shut.ask('/back', LINK_KEY)).status).toBe(429);
  setSystemTime(new Date(now + 10_000));
  expect((await shut.ask('/back', LINK_KEY)).status).toBe(200);
  setSystemTime();
});
