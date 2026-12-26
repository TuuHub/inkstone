// What a Worker has to manage that a machine does not: it cannot fetch its own
// address, and it wakes for one alarm at a time, which is gone once it has rung.

import { Database } from 'bun:sqlite';
import { afterEach, expect, setSystemTime, test } from 'bun:test';

import { Inkstone } from '#core/server/edge.ts';

const ORIGIN = 'https://ink.example.workers.dev';
const LINK_KEY = 'rain on the roof';
const HOUR = 3_600_000;

const outside = globalThis.fetch;
const open = new Set<() => void>();
afterEach(() => {
  for (const close of open) close();
  open.clear();
  globalThis.fetch = outside;
  setSystemTime();
});

/** The object, its one alarm, and what the network answers it. */
async function edge(env: Record<string, unknown> = {}) {
  const db = new Database(':memory:', { strict: true });
  let alarm: number | null = null;
  const asked: string[] = [];
  const network = { answer: (_url: URL): Response => new Response('error code: 1042', { status: 404 }) };
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    asked.push(url.href);
    return network.answer(url);
  }) as typeof fetch;
  const sql = { exec: (text: string, ...given: any[]) => {
    if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
    const rows = db.query(text).all(...given) as Record<string, unknown>[];
    return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
  } };
  const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => alarm, setAlarm: async (at: number) => { alarm = at; }, get: async () => undefined, put: async () => undefined }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
  let object!: Inkstone;
  const build = (more: Record<string, unknown> = {}) => {
    (object as any)?.app?.close();
    object = new Inkstone(state as never, { INKSTONE: {}, MEDIA: { list: async () => ({ objects: [], truncated: false }) }, ASSETS: { fetch: async () => new Response('<!doctype html><html><head></head><body></body></html>') }, LINK_KEY, ...env, ...more } as never);
  };
  build();
  open.add(() => (object as any).app?.close());
  let cookie = '';
  const ask = async (path: string, body?: unknown) => {
    const answer = await object.fetch(new Request(`${ORIGIN}${path}`, body === undefined ? { headers: { cookie } } : { method: 'POST', body: JSON.stringify(body), headers: { cookie } }));
    cookie = answer.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: answer.status, text: await answer.text() };
  };
  await ask('/api/login/key', { key: LINK_KEY });
  await ask('/api/account', { name: 'Lin', email: 'lin@example.com' });
  const app = () => (object as any).app;
  const { store, texts } = app();
  store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-one', op: 'create', set: { title: 'One', slug: 'one', lang: 'en' }, at: new Date().toISOString() }, 'owner');
  store.write('post-one', texts.difference(store.doc('post-one'), texts.piece('Words.')), 'owner');
  alarm = null;
  return {
    ask, asked, network, app, build,
    alarm: () => alarm,
    /** What the platform does when the time has come. */
    async ring() { alarm = null; await object.alarm(); },
    releases: () => app().store.list('release').map((one: { kind: string; state: string }) => `${one.kind} ${one.state}`).sort(),
  };
}

async function until(is: () => boolean) {
  for (let n = 0; n < 200 && !is(); n += 1) await Bun.sleep(10);
  expect(is()).toBe(true);
}

test('a post at its own address goes live, and is taken back, without the Worker fetching itself', async () => {
  const one = await edge();
  expect((await one.ask('/api/posts/post-one/publish', { seen: {} })).status).toBe(200);
  await until(() => one.releases().includes('publish live'));
  await one.ask('/api/posts/post-one/unpublish', {});
  await until(() => one.releases().includes('unpublish live'));
  expect(one.asked).toEqual([]);
});

test("a site elsewhere is still fetched, and Cloudflare's own 'not found' takes nothing back", async () => {
  const one = await edge({ CONFIG: { site: { post: 'https://blog.example.com/{slug}' } } });
  one.network.answer = () => new Response((one.app().store.list('release')[0] as { id: string }).id);
  await one.ask('/api/posts/post-one/publish', { seen: {} });
  await until(() => one.releases().includes('publish live'));
  expect(one.asked[0]).toStartWith('https://blog.example.com/one?');

  one.network.answer = () => new Response('error code: 1042', { status: 404 });
  await one.ask('/api/posts/post-one/unpublish', {});
  await Bun.sleep(100);
  expect(one.releases()).toContain('unpublish sent');
  one.network.answer = () => new Response('gone', { status: 404 });
  await until(() => one.releases().includes('unpublish live'));
});

test('a site that takes long is not asked more often than Cloudflare lets one ask', async () => {
  const one = await edge({ CONFIG: { site: { post: 'https://blog.example.com/{slug}' } } });
  one.network.answer = () => new Response('as before');
  // As it is, with 500 times as fast a clock.
  one.app().releases.times = { every: 8, late: 1440 };
  await one.ask('/api/posts/post-one/publish', { seen: {} });
  await until(() => one.releases().includes('publish late'));
  expect(one.asked.length).toBeGreaterThan(10);
  expect(one.asked.length).toBeLessThan(45);
});

test('what fails when the alarm rings keeps neither the rest from their time nor the next alarm from being set', async () => {
  const one = await edge();
  const at = new Date(Date.now() + HOUR).toISOString();
  expect((await one.ask('/api/posts/post-one/schedule', { at })).status).toBe(200);
  expect(one.alarm()).toBe(Date.parse(at));

  one.app().reminders.run = () => { throw new Error('no reminders today'); };
  setSystemTime(Date.parse(at) + 1000);
  await one.ring();
  expect(one.releases()).toHaveLength(1);
  // Not at once, or it would ring without end.
  expect(one.alarm()).toBeGreaterThanOrEqual(Date.now() + 15_000);
});

test('an alarm that finds a wrong setting rings again, so that the post goes out once that is put right', async () => {
  for (const wrong of [{ ORIGIN: 'write.example.com' }, { CONFIG: '{oops' }]) {
    const one = await edge();
    const at = new Date(Date.now() + HOUR).toISOString();
    await one.ask('/api/posts/post-one/schedule', { at });
    setSystemTime(Date.parse(at) + 1000);
    one.build(wrong);
    await one.ring();
    expect(one.alarm()).toBeGreaterThan(Date.now());

    one.build();
    setSystemTime(one.alarm()!);
    await one.ring();
    expect(one.releases()).toHaveLength(1);
    setSystemTime();
  }
});

test('reminders that could not be looked at are looked at again', async () => {
  const one = await edge();
  const { reminders } = one.app();
  reminders.next = Date.now();
  (reminders as any).db = { query: () => { throw new Error('no database'); } };
  expect(() => reminders.run()).toThrow('no database');
  expect(reminders.next).toBeGreaterThan(Date.now());
});

/** One whose time is in an hour, on an Inkstone where publishing goes wrong `times` times. The object forgets all between one alarm and the next. */
async function failing(times: number) {
  const one = await edge();
  const said: { kind: string; body: string }[] = [];
  let left = times;
  const hear = () => {
    const { reminders, releases } = one.app();
    reminders.send = async (_row: unknown, _id: string, word: { kind: string; body: string }) => { said.push(word); return null; };
    const publish = releases.publish.bind(releases);
    releases.publish = async (...given: Parameters<typeof publish>) => {
      if (left > 0) { left -= 1; throw new Error('string or blob too big'); }
      return publish(...given);
    };
  };
  hear();
  one.app().reminders.addHook('owner', 'https://hooks.example.com/x', { zone: 'UTC', tongue: 'en' });
  const at = Date.now() + HOUR;
  await one.ask('/api/posts/post-one/schedule', { at: new Date(at).toISOString() });
  const due = () => one.app().store.get('post', 'post-one').due;
  /** Rings while anything is armed, and says after how many minutes each try was made. */
  const ring = async () => {
    const tries: number[] = [];
    for (let n = 0; n < 30 && one.alarm() !== null; n += 1) {
      // Left alone for ten seconds, it is put to sleep.
      const asleep = one.alarm()! - Date.now() > 10_000;
      setSystemTime(Math.max(Date.now(), one.alarm()!) + 1);
      const before = left;
      if (asleep) { one.build(); hear(); }
      await one.ring();
      await Bun.sleep(5);
      if (left < before) tries.push(Math.round((Date.now() - at) / 60_000));
    }
    return tries;
  };
  return { ...one, said, due, ring };
}

test('what goes wrong time after time is tried less and less often, and then said', async () => {
  const one = await failing(100);
  expect(await one.ring()).toEqual([0, 1, 3, 7, 15]);
  expect(one.due()).toMatchObject({ trouble: 'failed' });
  expect(one.alarm()).toBeNull();
  expect(one.said).toEqual([expect.objectContaining({ kind: 'late', body: 'Did not go out on time' })]);
});

test('what goes wrong a few times goes out all the same', async () => {
  const one = await failing(3);
  expect(await one.ring()).toEqual([0, 1, 3]);
  expect(one.due()).toBeNull();
  expect(one.releases()).toEqual(['publish live']);
  expect(one.said).toEqual([]);
});

test('what fails does not put off what is soon to come', async () => {
  const one = await edge();
  const at = Date.now() + HOUR;
  await one.ask('/api/posts/post-one/schedule', { at: new Date(at).toISOString() });
  one.app().reminders.run = () => { throw new Error('no reminders today'); };
  setSystemTime(at - 5000);
  await one.ring();
  expect(one.alarm()).toBe(at);
});
