// The files at the edge, the code itself: `Files`, `BoundBucket` and the object,
// on an R2 in memory (tests/r2.ts) each of whose calls is held until its turn, so
// that uploads, clearings and looking a file up can come in any order, and the
// object be rebuilt between any two calls.
//
// Bounds: two files just over 8 MB, at most fourteen steps. Not covered: D1 or the object's
// SQL failing, multipart uploads (tests/edge-files.test.ts), buckets elsewhere.

import { Database } from 'bun:sqlite';
import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Inkstone } from '#core/server/edge.ts';
import { FakeR2 } from '../r2.ts';

type Act = { op: 'keep'; file: number } | { op: 'look'; file: number } | { op: 'go'; which: number } | { op: 'finish' | 'age' | 'clear' | 'rebuild' | 'day' };
interface Seen { lost: string[]; left: string[] }

const HOME = 'https://ink.example.workers.dev';
const BYTES = [1, 2].map((file) => new Uint8Array(8 * 1024 * 1024 + 1).fill(file));
const NAMES = BYTES.map((bytes) => `${new Bun.CryptoHasher('sha256').update(bytes).digest('hex').slice(0, 32)}.mp4`);
const settle = async () => { for (let n = 0; n < 3; n += 1) await Bun.sleep(5); };

function open() {
  const db = new Database(':memory:', { strict: true });
  const stored = new Map<string, unknown>();
  const r2 = new FakeR2();
  const held: (() => void)[] = [];
  const world = { db, r2, held, gates: true, left: [] as string[], app: null as any, object: null as any, build: () => {
    const sql = { exec: (text: string, ...given: any[]) => {
      if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
      const rows = db.query(text).all(...given) as Record<string, unknown>[];
      return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
    } };
    const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined, get: async (key: string) => stored.get(key), put: async (key: string, value: unknown) => { stored.set(key, value); } }, getWebSockets: () => [] };
    // A call of an object that is gone is never answered.
    const gated = new Proxy(r2, { get: (all, what) => {
      const call = (all as any)[what];
      return typeof call !== 'function' ? call : async (...given: unknown[]) => {
        if (world.gates) await new Promise<void>((go) => { held.push(go); });
        return call.apply(all, given);
      };
    } });
    world.object = new Inkstone(state as never, { MEDIA: gated, ASSETS: {}, ORIGIN: HOME, INKSTONE: {} } as never);
    world.app = world.object.app;
    stored.delete('tidied');
  } };
  world.build();
  // One of the two is there already, and has long been used by nothing.
  r2.objects.set(NAMES[0]!, { bytes: BYTES[0]!, uploaded: new Date(0) });
  db.query("INSERT INTO files (name, size, place, at) VALUES (?, ?, 'here', '2020-01-01T00:00:00.000Z')").run(NAMES[0]!, BYTES[0]!.length);
  return world;
}
type World = ReturnType<typeof open>;

async function act(world: World, one: Act): Promise<null> {
  const { app, held, db, r2 } = world;
  const quiet = (work: Promise<unknown>) => { void work.catch(() => undefined); };
  const rows = () => db.query<{ name: string; at: string }, []>('SELECT name, at FROM files').all();
  if (one.op !== 'day') world.left = [];
  if (one.op === 'keep') {
    const bytes = BYTES[one.file]!;
    quiet(app.files.keep(new Request(HOME, { method: 'POST', body: bytes, headers: { 'content-type': 'video/mp4', 'content-length': String(bytes.length) } })));
  } else if (one.op === 'look') quiet(app.files.open(NAMES[one.file]!));
  else if (one.op === 'go') held.splice(one.which % (held.length || 1), 1)[0]?.();
  else if (one.op === 'finish') { for (let n = 0; held.length && n < 40; n += 1) { held.shift()!(); await settle(); } }
  else if (one.op === 'age' && !held.length) db.query("UPDATE files SET at = '2020-01-01T00:00:00.000Z'").run();
  else if (one.op === 'clear') quiet(app.files.drop(rows().filter(({ at }) => at < '2021').map(({ name }) => name)));
  else if (one.op === 'rebuild') { held.length = 0; world.build(); }
  else if (one.op === 'day') {
    // All that is under way ends first, then it is a day later.
    world.gates = false;
    while (held.length) { held.shift()!(); await settle(); }
    await settle();
    for (const [key, object] of r2.objects) if (key.startsWith('coming/')) object.uploaded = new Date(0);
    world.build();
    await world.object.tidy();
    await settle();
    world.gates = true;
    world.left = [...r2.objects.keys()].filter((key) => key.startsWith('coming/'));
  }
  await settle();
  return null;
}

const desk = host<World, Act, null, Seen>({
  open: async () => open(),
  act,
  observe: async (world) => ({
    lost: world.held.length ? [] : world.db.query<{ name: string }, []>('SELECT name FROM files').all().map(({ name }) => name).filter((name) => !world.r2.objects.has(name)),
    left: world.left,
  }),
  close: async (world) => { world.gates = false; for (const go of world.held.splice(0)) go(); await settle(); },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'upload',
  maxSteps: 14,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'keep', file: 0 }, 3), choice<Act>({ op: 'keep', file: 1 }, 2),
    choice<Act>({ op: 'look', file: 0 }, 3),
    choice<Act>({ op: 'go', which: 0 }, 8), choice<Act>({ op: 'go', which: 1 }, 4), choice<Act>({ op: 'go', which: 2 }, 2),
    choice<Act>({ op: 'finish' }, 3), choice<Act>({ op: 'age' }, 3), choice<Act>({ op: 'clear' }, 4), choice<Act>({ op: 'rebuild' }, 3), choice<Act>({ op: 'day' }, 3),
  ],
  act: (world, one) => { world.hosts.desk.send(one); },
  check: (world) => {
    assert(!world.snapshots.desk.lost.length, 'every-row-has-its-file', world.snapshots.desk.lost.join(' '));
    assert(!world.snapshots.desk.left.length, 'nothing-is-left-over', world.snapshots.desk.left.join(' '));
  },
});
