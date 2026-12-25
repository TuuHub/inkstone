// The mock of tests/edge.ts, held to the platform: each probe answers there as workerd answered it.
// What workerd said is in edge-workerd.json. With MINIFLARE set to the path of miniflare's
// dist/src/index.js it is asked anew, and EDGE_RECORD=1 writes the file again.

import { beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { edge, type Edge } from './edge.ts';
import { person } from './edge-person.ts';
import { keyProbes, otherProbes, run, socketProbes, sqlProbes, storageProbes, uploadProbes } from './edge-probes.ts';

type Answers = Record<string, Record<string, { is?: unknown; threw?: string }>>;
const RECORD = join(import.meta.dir, 'edge-workerd.json');

/** Where the mock goes by the documents and the workerd that was asked does not. */
const DOCUMENTED = new Set([
  'keys.kvBig', // 8 MB for key and value; this workerd stops at 2 MB
  'sql.likeCol', // the mock refuses a long pattern though no row is compared with it
  'sql.args32', 'sql.args33', // 32 arguments at most; workerd takes 33
  'sql.blob2500k', // 8 MB; this workerd stops at 2 MB
  'other.r2rangeAtEnd', // (10039); workerd says "Unspecified error (0)"
  'other.r2delete1001', // 1000 keys at most; workerd takes 1001
  'storage.ddl', // what making a table counts is not copied
]);
/** Words that are the same, but for where in the statement and after the colon of a name. */
const plain = (one: { is?: unknown; threw?: string }) => (one.threw === undefined ? { is: one.is } : { threw: one.threw.replace(/^(DataCloneError).*/u, '$1').replace(/ at offset \d+/u, '').slice(0, 45) });

let world: Edge;
const mock: Answers = {};
beforeAll(async () => {
  world = edge();
  const bare = world.bare();
  mock.sql = JSON.parse(JSON.stringify(await run(sqlProbes, bare.storage)));
  mock.other = JSON.parse(JSON.stringify(await run(otherProbes, bare.env)));
  mock.socket = JSON.parse(JSON.stringify(await run(socketProbes, bare.socket())));
  world.close();
  world = edge();
  mock.storage = JSON.parse(JSON.stringify(await run(storageProbes, world.bare().storage)));
  mock.keys = JSON.parse(JSON.stringify(await run(keyProbes, world.bare().storage)));
  mock.uploads = JSON.parse(JSON.stringify(await run(uploadProbes, world.bare().env)));
  world.close();
});

async function real(miniflare: string): Promise<Answers> {
  const folder = mkdtempSync(join(tmpdir(), 'inkstone-workerd-'));
  const probes = join(folder, 'probes.js');
  writeFileSync(probes, new Bun.Transpiler({ loader: 'ts' }).transformSync(readFileSync(join(import.meta.dir, 'edge-probes.ts'), 'utf8')));
  const run = Bun.spawn(['node', join(import.meta.dir, 'edge-workerd.mjs'), miniflare, probes], { stdout: 'pipe', stderr: 'ignore' });
  const said = await new Response(run.stdout).text();
  return JSON.parse(said.trim().split('\n').at(-1)!) as Answers;
}

test('the mock answers as workerd answered', async () => {
  if (process.env.EDGE_RECORD) writeFileSync(RECORD, `${JSON.stringify(await real(process.env.MINIFLARE!), null, 1)}\n`);
  const recorded = JSON.parse(readFileSync(RECORD, 'utf8')) as Answers;
  const wrong: unknown[] = [];
  let asked = 0;
  for (const [group, answers] of Object.entries(recorded)) {
    for (const [name, theirs] of Object.entries(answers)) {
      if (DOCUMENTED.has(`${group}.${name}`)) continue;
      asked += 1;
      const ours = mock[group]?.[name];
      if (!ours || !Bun.deepEquals(plain(ours), plain(theirs))) wrong.push({ probe: `${group}.${name}`, workerd: theirs, mock: ours });
    }
  }
  expect(wrong).toEqual([]);
  expect(asked).toBeGreaterThan(130);
});

test.skipIf(!process.env.MINIFLARE)('and workerd still answers so', async () => {
  const [now, recorded] = [await real(process.env.MINIFLARE!), JSON.parse(readFileSync(RECORD, 'utf8')) as Answers];
  for (const group of Object.keys(recorded)) for (const name of Object.keys(recorded[group]!)) expect([`${group}.${name}`, plain(now[group]![name]!)]).toEqual([`${group}.${name}`, plain(recorded[group]![name]!)]);
}, 60_000);

test('the way back: what was noted comes back after abort, and no sooner', async () => {
  const world = edge();
  try {
    const { storage } = world.bare();
    storage.sql.exec('CREATE TABLE t (a)');
    await storage.put('k', 1);
    const then = await storage.getCurrentBookmark!();
    storage.sql.exec('INSERT INTO t VALUES (1)');
    await storage.put('k', 2);
    await storage.onNextSessionRestoreBookmark!(then);
    expect(storage.sql.exec('SELECT count(*) AS n FROM t').toArray()[0]!.n).toBe(1);
    world.evict();
    world.env = { LINK_KEY: 'rain on the roof' };
    world.make();
    expect([world.db.query('SELECT count(*) AS n FROM t').get(), await world.bare().storage.get('k')]).toEqual([{ n: 0 }, 1]);
  } finally { world.close(); }
});

// What no probe in workerd could show, or what takes minutes there, is held to the documents here.

test('it sleeps only when nothing is under way, and wakes to its lines', async () => {
  const world = edge({ env: { LINK_KEY: 'rain on the roof' } });
  try {
    const me = await person(world).signIn();
    const line = await me.line();
    const lives = world.lives;
    await world.sleep();
    await line.send({ type: 'here', body: null });
    expect([world.lives, line.end]).toEqual([lives + 1, null]);
    world.deploy();
    expect(line.end).toEqual({ code: 1006, reason: '' });
  } finally { world.close(); }
});

test('an alarm that throws rings seven times in all, further apart each time, and is gone', async () => {
  const world = edge();
  try {
    const rung: [number, number][] = [];
    const bare = world.bare();
    const start = Date.now();
    await bare.storage.setAlarm(start + 1000);
    (world as unknown as { deliver(work: unknown): Promise<void> }).deliver = async () => { rung.push([Math.round((Date.now() - start) / 1000), rung.length]); throw new Error('again'); };
    await world.advance(300_000);
    expect(rung.map(([at]) => at)).toEqual([1, 3, 7, 15, 31, 63, 127]);
    expect(world.alarm).toBeNull();
  } finally { world.close(); }
});

test('the way out: its own address, bare numbers, and how many', async () => {
  const world = edge({ flags: [] });
  try {
    world.serve('elsewhere.example', () => new Response('there'));
    const status = async (address: string) => (await world.fetch(address)).status;
    expect([await status(`${world.origin}/`), await status('http://93.184.216.34/'), await status('https://elsewhere.example/')]).toEqual([404, 403, 200]);
    world.flags = ['global_fetch_strictly_public'];
    expect(await status(`${world.origin}/api/me`)).not.toBe(404);
  } finally { world.close(); }
  const many = edge({ env: { LINK_KEY: 'rain on the roof' } });
  try {
    many.serve('elsewhere.example', () => new Response('there'));
    let waiting = 0;
    let most = 0;
    many.serve('slow.example', async () => { most = Math.max(most, waiting += 1); await Bun.sleep(5); waiting -= 1; return new Response(); });
    const event = (work: () => Promise<unknown>) => (many as unknown as { event(object: null, work: () => Promise<unknown>): Promise<unknown> }).event(null, work);
    await event(() => Promise.all(Array.from({ length: 20 }, () => many.fetch('https://slow.example/'))));
    expect(most).toBe(6);
    await expect(event(async () => { for (let at = 0; at < 51; at += 1) await many.fetch('https://elsewhere.example/'); })).rejects.toThrow('Too many subrequests');
    await expect(event(async () => { for (let at = 0; at < 1001; at += 1) await many.bucket.head('x'); })).rejects.toThrow('Too many subrequests');
  } finally { many.close(); }
});

test('what is compressed already is compressed again, unless it says so', async () => {
  const world = edge();
  try {
    const sent = Bun.gzipSync(new TextEncoder().encode('hello'));
    for (const [manual, expected] of [[false, sent], [true, new TextEncoder().encode('hello')]] as const) {
      (world as unknown as { answer: () => Promise<Response> }).answer = async () => new Response(sent.slice(), { headers: { 'Content-Encoding': 'gzip' }, ...(manual ? { encodeBody: 'manual' } : {}) } as ResponseInit);
      expect(new Uint8Array(await (await world.request('/')).arrayBuffer())).toEqual(new Uint8Array(expected));
    }
  } finally { world.close(); }
});
