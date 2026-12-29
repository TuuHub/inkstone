// What Inkstone takes of what Cloudflare gives for nothing, in Cloudflare's own runtime and with a library of a thousand
// posts: so much for each thing that somebody does, and for a full day of all of them. Whoever goes over it has their
// Inkstone shut until midnight, so nothing may take more than is said here, and nothing more for a larger library, but where all of it is looked through.
// After `bun run build` and `bun run build:edge`:
//
//   bun tests/edge-cost.ts

import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

import { BLOCKS, BODY, PING, PONG, readBody, writeBody } from '#core/shared/protocol.ts';
import ours from '../wrangler.jsonc';
import { root, run, tools } from './edge-tools.ts';

/** A day, on the free plan: https://developers.cloudflare.com/durable-objects/platform/pricing/ and https://developers.cloudflare.com/workers/platform/limits/ */
const FREE = { worker: 100_000, object: 100_000, read: 5_000_000, written: 100_000 };
/** R2 counts by the month, and is all that would ever cost money: https://developers.cloudflare.com/r2/pricing/ */
const FREE_MONTH = { a: 1_000_000, b: 10_000_000 };
/** Of a full day, no more than this. The rest is for days that nobody thought of. */
const PART = 0.4;
const ORIGIN = 'http://127.0.0.1';

type Sum = Record<'worker' | 'object' | 'messages' | 'alarms' | 'read' | 'written' | 'a' | 'b' | 'lives', number> & { alarmAt?: number; by: Record<string, [number, number, number]> };

const folder = mkdtempSync(join(tmpdir(), 'cost-'));
run(['bun', 'tests/load/fill.ts', folder, '1000'], root, { ORIGIN });
const db = new Database(join(folder, 'inkstone.db'), { readonly: true });
const { cookies, key } = await Bun.file(join(folder, 'load.json')).json() as { cookies: string[]; key: string };

const meter = Bun.spawn(['node', 'tests/edge-meter.mjs', join(tools, 'node_modules/miniflare/dist/src/index.js'), join(root, 'build/edge/edge.js'), join(root, 'build/edge/dist')], {
  cwd: root, stdin: 'pipe', stdout: 'pipe', stderr: 'inherit', env: { ...process.env, EDGE_ENV: JSON.stringify({ ORIGIN }), EDGE_NEVER: JSON.stringify(ours.assets.run_worker_first.filter((path: string) => path.startsWith('!')).map((path: string) => path.slice(1))) },
});
const lines = meter.stdout.getReader();
let said = '';
while (!said.includes('\n')) {
  const { done, value } = await lines.read();
  if (done) throw new Error('The runtime does not start');
  said += new TextDecoder().decode(value);
}
const at = (path: string) => new URL(path, said.trim().split('\n')[0]).href;

// --- The library, moved in row by row -----------------------------------------------------

const sql = async (all: unknown[][]) => {
  const answer = await fetch(at('/__meter/sql'), { method: 'POST', body: JSON.stringify(all) });
  if (!answer.ok) throw new Error(await answer.text());
};
const made = db.query<{ name: string; sql: string; type: string }, []>("SELECT name, sql, type FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'").all();
await sql(made.filter(({ type }) => type === 'table').map((one) => [one.sql]));
for (const { name } of made.filter(({ type }) => type === 'table')) {
  const rows = db.query<Record<string, unknown>, []>(`SELECT * FROM "${name}"`).all();
  for (let n = 0; n < rows.length; n += 200) await sql(rows.slice(n, n + 200).map((row) => [
    `INSERT INTO "${name}" (${Object.keys(row).map((column) => `"${column}"`).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`,
    ...Object.values(row).map((value) => (value instanceof Uint8Array ? { bytes: Buffer.from(value).toString('base64') } : value)),
  ]));
}
// There is no file in it. Two in each post are not many.
for (let n = 0; n < 2000; n += 500) await sql(Array.from({ length: 500 }, (_, m) => ["INSERT INTO files (name, size, place, at) VALUES (?, 100000, 'here', '2020-01-01T00:00:00.000Z')", `${(n + m).toString(16).padStart(32, '0')}.webp`]));
// Somebody tidied up this month, and wants to be reminded.
await sql(Array.from({ length: 300 }, (_, n) => ["INSERT INTO trash (model, id, fields, created_at, updated_at, top, by, at) VALUES ('post', ?1, '{\"title\":\"Gone\",\"space\":\"default\"}', ?2, ?2, ?1, 'owner', ?2)", `gone-${n}`, new Date().toISOString()]));
await sql([["INSERT INTO ways (id, person, kind, name, url, secret, owned) VALUES ('way', 'owner', 'hook', 'Mine', 'https://hook.invalid/', '', 1)"], ["INSERT OR IGNORE INTO reminded (person, zone, tongue) VALUES ('owner', 'UTC', 'en')"]]);
await sql(made.filter(({ type }) => type === 'index').map((one) => [one.sql]));

// --- Asking, and what that took ----------------------------------------------------------------

const get = async (path: string, init: RequestInit & { headers?: Record<string, string> } = {}, want = 200) => {
  const answer = await fetch(at(path), { redirect: 'manual', ...init });
  const text = await answer.text();
  if (answer.status !== want) throw new Error(`${path} answered ${answer.status}: ${text.slice(0, 200)}`);
  return text;
};
const owner = { cookie: cookies[0]!, origin: ORIGIN };
const tool = async (method: string, params: object) => {
  const text = await get('/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  // It says so with a 200, and what went wrong costs next to nothing.
  const said = JSON.parse(text) as { error?: unknown; result?: { isError?: boolean } };
  if (said.error || !said.result || said.result.isError) throw new Error(`${method} went wrong: ${text.slice(0, 200)}`);
  return text;
};
const take = async () => await (await fetch(at('/__meter/take'))).json() as Sum;
const sleep = () => fetch(at('/__meter/sleep'));

/** A page that is open: its line, greeted. */
async function page(hello: object = { sync: 0, db: '' }) {
  const socket = new WebSocket(at('/sync').replace('http', 'ws'), { headers: owner } as never);
  socket.binaryType = 'arraybuffer';
  const got: unknown[] = [];
  socket.onmessage = ({ data }) => got.push(typeof data === 'string' ? JSON.parse(data) : readBody(new Uint8Array(data as ArrayBuffer)));
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  const until = async <Of>(find: (one: any) => boolean): Promise<Of> => {
    for (const end = Date.now() + 20_000; Date.now() < end; await Bun.sleep(3)) { const found = got.find(find); if (found) return found as Of; }
    throw new Error(`Waited in vain for ${find}`);
  };
  const say = (message: object) => socket.send(JSON.stringify(message));
  say({ type: 'hello', ...hello, blocks: BLOCKS, many: true });
  const all = await until<{ sync: number; db: string; run: string }>(({ type }) => type === 'all' || type === 'since');
  return { socket, got, until, say, all };
}

let wrong = 0;
const costs: Record<string, Sum> = {};
/** `most`: rows read and written. Whatever is not named there is as it is said in `more`, or none. */
async function cost(what: string, [read, written]: [number, number], work: () => Promise<unknown>, { asleep = true, more = {} as Partial<Sum> } = {}) {
  if (asleep) await sleep();
  await take();
  await work();
  // What goes on after the answer is counted with it.
  await Bun.sleep(100);
  const sum = costs[what] = await take();
  const over = [sum.read > read && 'read', sum.written > written && 'written', ...(['worker', 'object', 'a', 'b'] as const).map((one) => sum[one] > (more[one] ?? 0) && one)].filter(Boolean);
  console.log(`${over.length ? 'TOO MUCH' : 'ok      '} ${what}: ${sum.worker} requests, ${sum.object} to the object, ${sum.messages} messages, ${sum.read} of ${read} rows read, ${sum.written} of ${written} written${sum.a + sum.b ? `, R2 ${sum.a} + ${sum.b}` : ''}`);
  if (!over.length) return;
  wrong += 1;
  for (const [text, [times, r, w]] of Object.entries(sum.by).sort(([, a], [, b]) => b[1] + 50 * b[2] - a[1] - 50 * a[2]).slice(0, 8)) console.log(`           ${times}x, ${r} read, ${w} written: ${text}`);
}
const check = (what: string, is: boolean) => { console.log(`${is ? 'ok      ' : 'WRONG   '} ${what}`); if (!is) wrong += 1; };
const ASKED = { worker: 1, object: 1 };

try {
  const send = async (n: number) => new URL((JSON.parse(await get('/api/media', { method: 'POST', headers: { ...owner, 'content-type': 'video/mp4' }, body: new Uint8Array(5000).fill(n) }, 201)) as { url: string }).url).pathname;
  // The first time a version runs it goes through everything once.
  for (const path of ['/health', '/read']) { await get(path); await Bun.sleep(300); await sleep(); }
  await tool('tools/call', { name: 'find', arguments: { words: 'number' } });
  await send(1);
  await get('/__meter/alarm');
  await Bun.sleep(5500);
  await get('/__meter/alarm');
  await sleep();
  // What is read at each start is put by now and then, and what came since is read besides. Here that is about as much as it can be.
  const before = await page();
  for (let n = 1; n <= 9; n += 1) {
    const id = `post-${String(n + 100).padStart(6, '0')}`;
    before.say({ type: 'tx', tx: { id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { excerpt: `Words ${n}` }, at: new Date().toISOString() } });
    const doc = new Y.Doc();
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText('Words')]);
    doc.getXmlFragment('default').push([paragraph]);
    before.socket.send(writeBody({ kind: BODY.update, body: id, number: n, data: Y.encodeStateAsUpdate(doc) } as never));
  }
  before.say({ type: 'now' });
  await before.until(({ kind, number: of }) => kind === BODY.ack && of === 9);
  await get('/api/posts/post-000008/links', { headers: owner });
  before.socket.close();

  // --- Whoever comes by --------------------------------------------------------------------
  await cost('waking up', [75, 0], () => get('/health'), { more: ASKED });
  await cost('asked while awake', [0, 0], () => get('/health'), { asleep: false, more: ASKED });
  await cost('somebody looking for a way in', [0, 0], () => get('/wp-login.php', {}, 404));
  await cost('and where few look', [0, 0], () => get('/config.yml', {}, 404), { more: { worker: 1 } });
  await cost('a reader, first of all', [80, 0], () => get('/read'), { more: ASKED });
  await cost('another reader', [5, 0], () => get('/read'), { asleep: false, more: ASKED });
  await cost('a post that is read', [80, 0], () => get('/read/post-1'), { more: ASKED });

  // --- Whoever writes ------------------------------------------------------------------------
  let mine!: Awaited<ReturnType<typeof page>>;
  // Two hundred people write in this one, and each has a name and a face. Three hundred posts are in the trash.
  await cost('the page of the app', [75, 0], () => get('/', { headers: owner }), { more: ASKED });
  await cost('who it is', [15, 0], () => get('/api/me', { headers: owner }), { asleep: false, more: ASKED });
  await cost('the app, opened anew', [115, 5], async () => { mine = await page(); }, { more: ASKED });
  await cost('the app, opened again', [115, 5], async () => { const again = await page({ sync: mine.all.sync, db: mine.all.db, run: mine.all.run, rev: 1 }); again.socket.close(); }, { more: ASKED });
  await cost('somebody who looks at the page', [80, 3], async () => { mine.say({ type: 'awake', is: true, zone: 'UTC', tongue: 'en' }); });
  await cost('and still does', [0, 0], async () => { mine.socket.send(PING); await mine.until(({ type }) => type === (JSON.parse(PONG) as { type: string }).type); });
  check('nobody was woken for that', costs['and still does']!.lives === 0 && costs['and still does']!.messages === 0);

  const post = 'post-000008';
  await cost('a post that is opened', [100, 0], async () => { mine.say({ type: 'here', body: post }); mine.socket.send(writeBody({ kind: BODY.ask, body: post, data: new Uint8Array() } as never)); await mine.until((one) => one.body === post); });
  const doc = new Y.Doc();
  let number = 0;
  const acked = () => mine.until(({ kind, number: of }) => kind === BODY.ack && of === number);
  /** As a page sends it: together what came in `every`, and a word once its writer rests. */
  const type = async (times: number, every = 0) => {
    for (let n = 0; n < times; n += 1) {
      const before = Y.encodeStateVector(doc);
      const text = doc.getXmlFragment('default');
      if (!text.length) { const paragraph = new Y.XmlElement('paragraph'); paragraph.insert(0, [new Y.XmlText('')]); text.push([paragraph]); }
      const words = (text.get(0) as Y.XmlElement).get(0) as Y.XmlText;
      words.insert(words.length, 'some words');
      mine.socket.send(writeBody({ kind: BODY.update, body: post, number: number += 1, data: Y.encodeStateAsUpdate(doc, before) } as never));
      if (every) await Bun.sleep(every);
    }
    const rested = Date.now();
    mine.say({ type: 'now' });
    await acked();
    return Date.now() - rested;
  };
  await cost('the first words', [130, 15], () => type(1));
  // Alone a page sends once a second, and few get on for five without a rest.
  await cost('ten seconds of typing', [20, 9], async () => { await type(5, 1000); check('it is on the disk at once when its writer rests', await type(5, 1000) < 500); }, { asleep: false });
  // Beside somebody else it sends each few letters. There are no more rows for that.
  await cost('ten seconds of typing beside others', [20, 9], () => type(83, 120), { asleep: false });
  await cost('what else a post says of itself', [130, 8], () => get(`/api/posts/${post}/links`, { headers: owner }), { more: ASKED });

  // --- Whoever works for them, and what goes by itself ---------------------------------------------
  let cursor = '';
  await cost('an agent asking for news', [90, 4], async () => { ({ cursor } = JSON.parse(await tool('events/poll', { name: 'comment.created' })).result); }, { more: ASKED });
  // Somebody is there, so it is kept waiting, and that is how it asks all day.
  mine.say({ type: 'awake', is: true, zone: 'UTC', tongue: 'en' });
  await Bun.sleep(300);
  const HELD_S = 25;
  const asked = Date.now();
  await cost('an agent asking again', [15, 1], () => tool('events/poll', { name: 'comment.created', cursor }), { asleep: false, more: ASKED });
  const held = (Date.now() - asked) / 1000;
  check(`it was kept waiting for ${Math.round(held)} seconds`, held >= HELD_S);
  await cost('an agent reading a post', [150, 8], () => tool('tools/call', { name: 'read_post', arguments: { post } }), { more: ASKED });
  // Each text is one row. The words are in there and nowhere else.
  await cost('an agent looking for a word', [1200, 8], () => tool('tools/call', { name: 'find', arguments: { words: 'number rain in the town' } }), { more: ASKED });
  await cost('who else is at a post', [80, 0], () => get(`/api/posts/${post}/beside`, { headers: owner }), { more: ASKED });
  await cost('an alarm', [100, 1], () => get('/__meter/alarm'));

  // --- Files -----------------------------------------------------------------------------------------
  let src = '';
  await cost('a file that comes in', [120, 8], async () => { src = await send(2); }, { more: { ...ASKED, a: 1, b: 1 } });
  await cost('a file that is looked at', [0, 0], () => get(src), { more: { worker: 1, b: 1 } });

  // --- A full day ----------------------------------------------------------------------------------------
  // Three who write for four hours each, on two devices that lose their line now and then, with agents that work and wait
  // for news from morning to night, each question held open for 25 seconds where it used to be asked every 5, and a site
  // that is read a lot. Whoever wants to know what is in there: change it.
  const day: [string, number][] = [
    ['another reader', 10_000], ['a reader, first of all', 1000], ['a post that is read', 4000], ['a file that is looked at', 15_000], ['somebody looking for a way in', 5000], ['and where few look', 500], ['waking up', 1500],
    ['the page of the app', 206], ['who it is', 206], ['the app, opened anew', 6], ['the app, opened again', 200], ['somebody who looks at the page', 300], ['and still does', 5000], ['a post that is opened', 300],
    ['the first words', 500], ['ten seconds of typing', 3 * 3 * 360], ['ten seconds of typing beside others', 3 * 360], ['what else a post says of itself', 300], ['who else is at a post', 300],
    ['an agent asking for news', 1000], ['an agent asking again', 8000 * 5 / HELD_S], ['an agent reading a post', 500], ['an agent looking for a word', 300], ['an alarm', 600], ['a file that comes in', 50],
  ];
  const all = { worker: 0, object: 0, read: 0, written: 0, a: 0, b: 0 };
  for (const [what, times] of day) {
    const sum = costs[what]!;
    for (const one of ['worker', 'read', 'written', 'a', 'b'] as const) all[one] += times * sum[one];
    // Twenty messages count as one request, and an alarm as one too.
    all.object += times * (sum.object + sum.messages / 20 + sum.alarms);
  }
  console.log('\nA full day:');
  for (const [what, much, free] of [...Object.entries(FREE).map(([one, free]) => [one, all[one as keyof typeof FREE], free] as const), ...Object.entries(FREE_MONTH).map(([one, free]) => [`R2, class ${one.toUpperCase()}, in 31 of them`, 31 * all[one as keyof typeof FREE_MONTH], free] as const)]) {
    check(`${what}: ${Math.round(much).toLocaleString('en')} of ${free.toLocaleString('en')}, ${(100 * much / free).toFixed(1)}%`, much <= PART * free);
  }
} finally {
  void meter.stdin.end();
  await meter.exited;
  db.close();
  rmSync(folder, { recursive: true });
}
if (wrong) throw new Error(`${wrong} of these take more than they may`);
