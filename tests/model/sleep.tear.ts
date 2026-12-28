/**
 * The object at the edge itself, on one storage, put to sleep and built again between requests,
 * while a passkey signs, an app exchanges its code and somebody tries keys.
 *
 * Covers: `/api/login/options`, `/api/login/passkey`, `/api/oauth/allow`, `/oauth/token`, `/link`,
 * through `Inkstone.fetch`; a challenge and a code once and in time; the wait after wrong keys.
 * The clock is the world's own, and moves only when a step moves it.
 * Bounds: one passkey, one app, journeys of six steps that begin with twelve wrong keys behind.
 * Not covered: Cloudflare itself (the storage is bun:sqlite, sleep is a new object over it), adding
 * a passkey, passwords (they are counted by the same code), the limits of how many are kept.
 *
 * `AWAKE=1` leaves sleep out. `ONLY=passkey|code|key` keeps to one of the three.
 */
import { Database } from 'bun:sqlite';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Inkstone } from '#core/server/edge.ts';
import { Authenticator } from '@bunizao/sign-in/testing';

type Act = { op: 'ask' | 'answer' | 'yes' | 'exchange' | 'guess' | 'sleep' | 'wait' };
interface Seen { wrong: { rule: string; what: string }[] }

const ORIGIN = 'https://ink.example.workers.dev';
const KEY = 'rain on the roof';
const BACK = 'http://localhost:3333/back';
const VERIFIER = 'v'.repeat(50);
const CHALLENGE_MS = 5 * 60_000;
const CODE_MS = 10 * 60_000;
/** After five wrong ones: auth.ts. */
const waitAfter = (wrong: number) => (wrong < 5 ? 0 : Math.min(15 * 60_000, 1000 * 2 ** (wrong - 5)));

/** Each journey has a clock of its own. Several run at once, so one of them at a time has the floor. */
let floor: Promise<unknown> = Promise.resolve();
function withClock<Result>(time: { now: number }, work: () => Promise<Result>): Promise<Result> {
  const turn = floor.then(async () => {
    // Set each time: the runner puts its own back.
    const real = Date.now;
    Date.now = () => time.now;
    try { return await work(); } finally { Date.now = real; }
  });
  floor = turn.catch(() => undefined);
  return turn;
}

/** What Cloudflare hands to the object, as in `edge.test.ts`. The library outlasts the object. */
function at(db: Database) {
  const sql = { exec: (text: string, ...given: any[]) => {
    if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
    const rows = db.query(text).all(...given) as Record<string, unknown>[];
    return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
  } };
  const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
  return new Inkstone(state as never, { INKSTONE: {}, MEDIA: {}, ASSETS: { fetch: async () => new Response('<html></html>') }, LINK_KEY: KEY, ORIGIN } as never);
}

async function open() {
  const time = { now: Date.now() };
  return withClock(time, () => build(time));
}

async function build(time: { now: number }) {
  const db = new Database(':memory:', { strict: true });
  const world = {
    db, time, object: at(db), authenticator: new Authenticator(ORIGIN), cookie: '', client: '',
    ceremony: null as { options: { challenge: string }; at: number; used: boolean } | null,
    code: null as { code: string; at: number; used: boolean } | null,
    /** Wrong keys that were looked at, and until when the next has to wait. */
    guesses: 0, until: 0, wrong: [] as { rule: string; what: string }[],
  };
  const link = await ask(world, '/api/login/key', { key: KEY });
  world.cookie = link.cookie;
  const options = (await ask(world, '/api/passkey/options', {}, { cookie: world.cookie })).data;
  const added = await ask(world, '/api/passkey/register', world.authenticator.register(options), { cookie: world.cookie });
  world.client = (await ask(world, '/oauth/register', { client_name: 'Kettle', redirect_uris: [BACK] })).data.client_id;
  for (let left = 12; left > 0; left -= 1) { time.now = Math.max(time.now, world.until); await perform(world, { op: "guess" }); }
  // A journey from anywhere else would find nothing, and look like a good one.
  if (added.status !== 200 || !world.client || world.guesses !== 12 || world.wrong.length) throw new Error(`not set up: ${added.status} ${world.guesses}`);
  return world;
}
type World = Awaited<ReturnType<typeof open>>;

async function ask(world: { object: Inkstone }, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const answer = await world.object.fetch(new Request(`${ORIGIN}${path}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  const text = await answer.text();
  return { status: answer.status, data: (text.startsWith('{') ? JSON.parse(text) : {}) as any, cookie: answer.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

/** What has to be so of a thing that is good once, for a while. */
function once(world: World, kept: { at: number; used: boolean }, lasts: number, taken: boolean, name: 'ceremony' | 'code') {
  const age = world.time.now - kept.at;
  const say = (rule: string, what: string) => world.wrong.push({ rule, what });
  if (kept.used && taken) say(`a-${name}-is-good-once`, 'taken twice');
  else if (!kept.used && age < lasts && !taken) say(`a-${name}-in-time-succeeds`, `refused after ${age / 1000}s`);
  else if (age > lasts && taken) say('nothing-late-is-taken', `${name} taken after ${age / 1000}s`);
  kept.used = true;
}

async function perform(world: World, act: Act): Promise<void> {
  const { now } = world.time;
  switch (act.op) {
    case 'ask': world.ceremony = { options: (await ask(world, '/api/login/options', {})).data, at: now, used: false }; return;
    case 'answer': {
      if (!world.ceremony) return;
      const said = await ask(world, '/api/login/passkey', world.authenticator.login(world.ceremony.options));
      once(world, world.ceremony, CHALLENGE_MS, said.status === 200, 'ceremony');
      return;
    }
    case 'yes': {
      const asked = { client_id: world.client, redirect_uri: BACK, response_type: 'code', code_challenge_method: 'S256', code_challenge: new Bun.CryptoHasher('sha256').update(VERIFIER).digest('base64url') };
      const said = await ask(world, '/api/oauth/allow', { asked, name: 'Kettle', may: 'write', spaces: null }, { cookie: world.cookie });
      world.code = { code: new URL(said.data.to as string).searchParams.get('code')!, at: now, used: false };
      return;
    }
    case 'exchange': {
      if (!world.code) return;
      const said = await ask(world, '/oauth/token', new URLSearchParams({ grant_type: 'authorization_code', code: world.code.code, client_id: world.client, redirect_uri: BACK, code_verifier: VERIFIER }).toString());
      once(world, world.code, CODE_MS, said.status === 200, 'code');
      return;
    }
    case 'guess': {
      const waiting = world.until - now;
      const said = await ask(world, '/link', {}, { authorization: 'Bearer not the key at all' });
      if (said.status !== 401) return;
      if (waiting > 0) world.wrong.push({ rule: 'a-wait-is-not-cut-short', what: `looked at with ${waiting / 1000}s of the wait left, after ${world.guesses} wrong` });
      world.guesses += 1;
      world.until = now + waitAfter(world.guesses);
      return;
    }
    // Ten seconds in which nobody asks, and the object is built again when somebody does.
    case 'sleep': world.time.now += 10_000; world.object = at(world.db); return;
    // A long while, awake or not: longer than a challenge lasts.
    case 'wait': world.time.now += CHALLENGE_MS + 1000;
  }
}

const edge = host<World, Act, null, Seen>({
  open,
  act: async (world, act) => { await withClock(world.time, () => perform(world, act)); return null; },
  observe: async (world) => ({ wrong: [...world.wrong] }),
  close: async (world) => { world.db.close(); },
});

const ONLY = process.env.ONLY;
const all: [Act['op'], number, string?][] = [['ask', 3, 'passkey'], ['answer', 4, 'passkey'], ['yes', 2, 'code'], ['exchange', 3, 'code'], ['guess', 3, 'key'], ['sleep', 3], ['wait', 1]];

export default test<Act, Record<string, never>, { edge: typeof edge }>({
  id: 'sleep',
  maxSteps: 6,
  concurrency: 2,
  hosts: { edge },
  state: () => ({}),
  choices: (): Choice<Act>[] => all
    .filter(([op, , of]) => (!ONLY || !of || of === ONLY) && !(op === 'sleep' && process.env.AWAKE))
    .map(([op, weight]) => choice<Act>({ op }, weight)),
  act: (world, act) => { world.hosts.edge.send(act); },
  check: (world) => {
    const [first] = world.snapshots.edge.wrong;
    for (const rule of ['a-ceremony-in-time-succeeds', 'a-ceremony-is-good-once', 'a-code-in-time-succeeds', 'a-code-is-good-once', 'nothing-late-is-taken', 'a-wait-is-not-cut-short']) {
      assert(first?.rule !== rule, rule, first?.what ?? '');
    }
  },
});
