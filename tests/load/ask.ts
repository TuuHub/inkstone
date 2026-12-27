// Asks a server of its own, on a copy of a library that fill.ts made, for what
// very many people would ask of it at once, and says what each thing cost:
//   bun tests/load/ask.ts <folder> [--of '<command that starts the server>'] [--only read,type] [--json <file>]
// Takes wrk for what comes over plain requests. Never point it at somebody else's server.

import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import * as Y from 'yjs';

import { readPack } from '#core/shared/packs.ts';
import { BODY, readBody, writeBody } from '#core/shared/protocol.ts';

const { values, positionals: [from] } = parseArgs({ allowPositionals: true, options: { of: { type: 'string', default: 'bun build/server/main.js' }, only: { type: 'string' }, json: { type: 'string' }, seconds: { type: 'string', default: '3' }, cwd: { type: 'string', default: '.' }, picture: { type: 'string', default: 'demo/media/cabin.jpg' } } });
const { origin, cookies, key, posts } = JSON.parse(readFileSync(join(from!, 'load.json'), 'utf8')) as { origin: string; cookies: string[]; key: string; posts: number };
/** Which kinds of block a page of the server that is asked knows. It turns every other page away. */
const { BLOCKS } = await import(resolve(values.cwd, 'packages/core/src/shared/protocol.ts')) as typeof import('#core/shared/protocol.ts');
const wanted = values.only?.split(',');
const folder = mkdtempSync(join(tmpdir(), 'inkstone-load-'));
cpSync(from!, folder, { recursive: true });
// A picture as a phone takes them, by the name it would have.
const PICTURE = `${'0'.repeat(32)}.jpg`;
mkdirSync(join(folder, 'media'), { recursive: true });
cpSync(values.picture, join(folder, 'media', PICTURE));

// --- The server, and what it uses ---------------------------------------------------

if (await fetch(`${origin}/health`).catch(() => null)) throw new Error(`Something answers on ${origin} already`);
const began = performance.now();
const server = Bun.spawn(values.of.split(' '), { cwd: resolve(values.cwd), env: { ...process.env, DATA_DIR: folder, ORIGIN: origin, PORT: new URL(origin).port, SITE_TOKEN: 'site_load', NODE_ENV: 'production', UPDATES: 'off' }, stdout: 'ignore', stderr: 'inherit' });
const end = () => { server.kill(); rmSync(folder, { recursive: true, force: true }); };
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { end(); process.exit(1); });
process.on('uncaughtException', (error) => { console.error(error); end(); process.exit(1); });
const isUp = async () => { try { return (await fetch(`${origin}/health`)).ok; } catch { return false; } };
while (!await isUp()) { if (server.exitCode !== null) throw new Error('It did not start'); await Bun.sleep(2); }
const up = performance.now() - began;
/** Milliseconds of processor time so far, of all its threads. */
const cpu = () => { const stat = readFileSync(`/proc/${server.pid}/stat`, 'utf8').split(') ')[1]!.split(' '); return (Number(stat[11]) + Number(stat[12])) * 10; };
/** For each of so many. It is told in tens of milliseconds, so a difference of less than `step` is none. */
const cost = (before: number, count: number) => ({ 'cpu ms each': (cpu() - before) / count, step: 10 / count });
const memory = () => Math.round(Number(readFileSync(`/proc/${server.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/u)![1]) / 1024);

const said: { what: string; [more: string]: number | string }[] = [];
const say = (what: string, more: Record<string, number | string>) => { said.push({ what, ...more }); console.log(what.padEnd(34), Object.entries(more).map(([name, value]) => `${name} ${typeof value === 'number' ? Number(value.toPrecision(4)) : value}`).join('  ')); };
const part = (name: string) => !wanted || wanted.includes(name);
say('start', { ms: up, cpu: cpu(), MB: memory() });

// --- Plain requests --------------------------------------------------------------------

async function ask(what: string, path: string, headers: Record<string, string> = {}, connections = 64): Promise<void> {
  const once = await fetch(origin + path, { headers: { 'accept-encoding': 'gzip', ...headers }, decompress: false } as never);
  const size = (await once.arrayBuffer()).byteLength;
  const before = cpu();
  const out = await Bun.$`wrk -t2 -c${connections} -d${values.seconds}s --latency ${Object.entries({ 'Accept-Encoding': 'gzip', ...headers }).flatMap(([name, value]) => ['-H', `${name}: ${value}`])} ${origin + path}`.text();
  const ms = (unit: string) => ({ us: 0.001, ms: 1, s: 1000, m: 60_000 })[unit]!;
  const at = (which: string) => { const [, value, unit] = out.match(new RegExp(`${which}%\\s+([\\d.]+)(us|ms|s|m)`, 'u')) ?? []; return value ? Number(value) * ms(unit!) : NaN; };
  const done = Number(out.match(/(\d+) requests in/u)![1]);
  const bad = Number(out.match(/Non-2xx or 3xx responses: (\d+)/u)?.[1] ?? 0);
  say(what, { status: once.status, bytes: size, 'req/s': Number(out.match(/Requests\/sec:\s+([\d.]+)/u)![1]), p50: at('50'), p99: at('99'), ...cost(before, done), ...(bad ? { bad } : {}) });
}

if (part('read')) {
  await ask('a post, short', '/read/post-1');
  await ask('a post, long', '/read/post-191');
  await ask('the list of posts', '/read');
  await ask('the feed', '/read/feed.xml');
  await ask('the map', '/read/sitemap.xml');
}
if (part('site')) {
  const site = { Authorization: 'Bearer site_load' };
  await ask('a site: one post', '/api/site/posts/post-191', site);
  await ask('a site: all, brief', '/api/site/posts?brief', site);
  const mark = (await fetch(`${origin}/api/site/posts?brief`, { headers: site })).headers.get('etag') ?? '';
  await ask('a site: all, nothing new', '/api/site/posts?brief', { ...site, 'If-None-Match': mark });
}
if (part('media')) {
  await ask('a picture', `/media/${PICTURE}`);
  await ask('a picture, made smaller', `/media/${PICTURE}?w=800`);
}
if (part('share')) {
  // Anybody who has the link, to one note and to a space of thousands.
  const share = async (what: string) => {
    const answer = await fetch(`${origin}/api/${what}/share`, { method: 'POST', headers: { cookie: cookies[0]!, origin, 'content-type': 'application/json' }, body: JSON.stringify({ open: true, under: false }) });
    if (!answer.ok) throw new Error(`${what}: ${answer.status} ${await answer.text()}`);
    return (await answer.json() as { shared: { key: string } }).shared.key;
  };
  const [note, space] = [await share('posts/post-000007'), await share('spaces/load-notes')];
  await ask('a shared note', `/api/note/${note}`);
  await ask('a shared space', `/api/note/${space}`);
  await ask('its page', `/n/${space}`);
  await ask('a song in it', `/api/note/${space}/songs/1440833098`);
}
if (part('app')) {
  await ask('the app', '/');
  const page = await (await fetch(`${origin}/`)).text();
  await ask('its script', page.match(/src="(\/assets\/[^"]+\.js)"/u)?.[1] ?? '/theme.js');
  await ask('who am I', '/api/me', { Cookie: cookies[1]! });
}

// --- Lines -----------------------------------------------------------------------------------

interface Line { socket: WebSocket; bodies: Record<string, number>; onBody?: (frame: Uint8Array) => void; heard: number; frames: number; bytes: number; acks: Map<number, () => void>; pong: (() => void) | null; answers: Map<string, () => void>; first: { type: string; bytes: number; sync: number; db?: string; run?: string } | null }
/** `lists`: with which texts there are. */
function connect(cookie: string, hello: object = {}, lists = false): Promise<Line> {
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/sync`, { headers: { cookie, origin } } as never);
  socket.binaryType = 'arraybuffer';
  const line: Line = { socket, bodies: {}, heard: 0, frames: 0, bytes: 0, acks: new Map(), pong: null, answers: new Map(), first: null };
  return new Promise((resolve, reject) => {
    socket.onerror = () => reject(new Error('no line'));
    // Or whoever waits for its first words waits for ever.
    socket.onclose = ({ code, reason }) => reject(new Error(`The line was closed: ${code} ${reason}`));
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS, many: true, ...hello }));
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data !== 'string') {
        line.frames += 1;
        const frame = new Uint8Array(data);
        line.onBody?.(frame);
        if (line.acks.size && frame[0] === BODY.ack) { const { number } = readBody(frame); line.acks.get(number)?.(); line.acks.delete(number); }
        return;
      }
      line.heard += 1;
      line.bytes += data.length;
      if (data === '{"type":"pong"}') { line.pong?.(); return; }
      if (!line.first && /^\{"type":"(?:all|since)"/u.test(data)) {
        const [, type] = data.match(/^\{"type":"(\w+)"/u)!;
        line.first = { type: type!, bytes: data.length, sync: Number(data.match(/"sync":(\d+)/u)![1]), db: data.match(/"db":"(\w+)"/u)?.[1], run: data.match(/"run":"([\w-]+)"/u)?.[1] };
      }
      if (lists && line.first?.bytes === data.length) line.bodies = (JSON.parse(data) as { bodies: Line['bodies'] }).bodies;
      if (line.answers.size && data.startsWith('{"type":"sync"')) for (const [id, done] of line.answers) if (data.includes(id)) { done(); line.answers.delete(id); }
      // The last of what is said at the start.
      if (data.startsWith('{"type":"trash"')) resolve(line);
    };
  });
}
/** What a page says that has all that this one was told of. */
const hasAll = ({ first, bodies }: Line) => ({ sync: first!.sync, db: first!.db, run: first!.run, whole: Object.values(bodies).reduce((last, rev) => Math.max(last, rev), 0), lacks: [] });
/** Nothing is done over and over for longer than this. */
const LONG = 4000;
const middle = (all: number[], at = 0.5) => [...all].sort((a, b) => a - b)[Math.min(all.length - 1, Math.floor(all.length * at))]!;

async function come(what: string, cookie: string, times: number, hello: object = {}): Promise<Line['first']> {
  const before = cpu();
  const took: number[] = [];
  let first: Line['first'] = null;
  for (let n = 0; n < times; n += 1) { const at = performance.now(); const line = await connect(cookie, hello); took.push(performance.now() - at); first = line.first; line.socket.close(); }
  say(what, { type: first!.type, MB: first!.bytes / 1e6, p50: middle(took), ...cost(before, times) });
  return first;
}
/** All that a page gets that has nothing yet, the way it asks for it: first what the server holds ready for such, where it does. */
async function arrive(cookie: string): Promise<{ first: number; whole: number; bytes: number; asked: number }> {
  const start = performance.now();
  const get = (path: string) => fetch(`${origin}/api/${path}`, { headers: { cookie } });
  const { person } = await (await get('me')).json() as { person?: { id: string } };
  const library = await get(`library?for=${person?.id ?? 'owner'}`);
  const said = library.ok ? await library.text() : '';
  const { sync = 0, db = '', run, reach } = library.ok ? JSON.parse(said) as Record<string, never> : {};
  const line = await connect(cookie, { sync, db, run, reach }, true);
  const first = performance.now() - start;
  let bytes = said.length + line.bytes;
  const lacks = new Set(Object.keys(line.bodies));
  const packs = library.ok ? Object.entries(await (await get('texts')).json() as Record<string, number>).flatMap(([space, of]) => Array.from({ length: of }, (_, n) => `texts/${space}/${of}/${n}`)) : [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let pack = packs.shift(); pack; pack = packs.shift()) {
      const given = new Uint8Array(await (await get(pack)).arrayBuffer());
      bytes += given.length;
      for (const { body } of readPack(given)) lacks.delete(body);
    }
  }));
  const asked = lacks.size;
  for (const body of lacks) await new Promise<void>((resolve) => { line.onBody = (frame) => { bytes += frame.length; resolve(); }; line.socket.send(writeBody({ kind: BODY.ask, body, data: Y.encodeStateVector(new Y.Doc()) })); });
  line.socket.close();
  return { first, whole: performance.now() - start, bytes, asked };
}
async function arriving(what: string, all: string[], together = false): Promise<void> {
  const before = cpu();
  const each = [];
  if (together) each.push(...await Promise.all(all.map(arrive))); else for (const cookie of all) each.push(await arrive(cookie));
  say(what, { MB: each[0]!.bytes / 1e6, asked: each[0]!.asked, 'p50 first': middle(each.map(({ first }) => first)), 'p50 all': middle(each.map(({ whole }) => whole)), ...cost(before, each.length) });
}
if (part('come')) {
  await arriving('a new browser, the first', [cookies[0]!]);
  await arriving('a new browser', [cookies[0]!, cookies[0]!, cookies[0]!]);
  await arriving('one who sees one space', cookies.slice(1, 4));
  await come('a browser comes back', cookies[0]!, 20, hasAll(await connect(cookies[0]!, {}, true)));
}
if (part('new')) await arriving('50 new browsers at once', Array.from({ length: 50 }, (_, n) => cookies[n % 2 ? 0 : 1 + n]!), true);

const saying = (text: string) => { const doc = new Y.Doc(); const paragraph = new Y.XmlElement('paragraph'); paragraph.insert(0, [new Y.XmlText(text)]); doc.getXmlFragment('default').insert(0, [paragraph]); return Y.encodeStateAsUpdate(doc); };
async function crowd(count: number): Promise<Line[]> {
  const lines: Line[] = [];
  for (let n = 0; n < count; n += 20) lines.push(...await Promise.all(Array.from({ length: Math.min(20, count - n) }, (_, more) => connect(cookies[1 + ((n + more) % (cookies.length - 1))]!, { ...latest }))));
  return lines;
}
let latest: object = {};
if (['write', 'crowd', 'back'].some(part)) {
  const owner = await connect(cookies[0]!, {}, true);
  latest = hasAll(owner);
  let count = 0;
  const type = (line: Line, body: string) => new Promise<void>((resolve) => { count += 1; line.acks.set(count, resolve); line.socket.send(writeBody({ kind: BODY.update, body, number: count, data: saying(`w${count}`) })); });
  const title = (line: Line, post: string) => new Promise<void>((resolve) => { const id = crypto.randomUUID(); line.answers.set(id, resolve); line.socket.send(JSON.stringify({ type: 'tx', tx: { id, model: 'post', record: post, op: 'update', set: { title: `New ${id}` }, at: new Date().toISOString() } })); });
  const measure = async (what: string, times: number, make: (n: number) => Promise<void>, others: Line[] = []) => {
    const heard = () => others.reduce((sum, line) => sum + line.heard + line.frames, 0);
    const [before, start, told] = [cpu(), performance.now(), heard()];
    const took: number[] = [];
    for (let n = 0; n < times && performance.now() < start + LONG; n += 1) { const at = performance.now(); await make(n); took.push(performance.now() - at); }
    const all = performance.now() - start;
    await Bun.sleep(300);
    say(what, { 'per s': took.length / all * 1000, p50: middle(took), p99: middle(took, 0.99), ...cost(before, took.length), ...(others.length ? { told: (heard() - told) / took.length } : {}) });
  };
  const post = (n: number) => `post-${String((n * 10 + 5) % posts).padStart(6, '0')}`;
  if (part('write')) {
    await measure('letters in one text', 300, () => type(owner, post(1)));
    await measure('letters in many texts', 200, (n) => type(owner, post(2 + (n % 50))));
    await measure('a title', 100, (n) => title(owner, post(n)));
  }
  const others = part('crowd') || part('back') ? await crowd(1000) : [];
  const crew = others.filter((_, index) => index % 5 === 0).slice(0, 200);
  /** Each of them does it over and over, all at the same time. */
  const atOnce = async (what: string, writers: Line[], make: (line: Line, index: number) => Promise<void>, rest = 0) => {
    // Not all of them in the same moment.
    if (rest) await Bun.sleep(rest);
    const [before, start] = [cpu(), performance.now()];
    const waits: number[] = [];
    await Promise.all(writers.map(async (line, index) => {
      await Bun.sleep(rest * index / writers.length);
      while (performance.now() < start + LONG) { const at = performance.now(); await make(line, index); waits.push(performance.now() - at); if (rest) await Bun.sleep(Math.max(0, at + rest - performance.now())); }
    }));
    say(what, { 'per s': waits.length / (performance.now() - start) * 1000, p50: middle(waits), p99: middle(waits, 0.99), ...cost(before, waits.length), 'cpu %': (cpu() - before) / (performance.now() - start) * 100 });
    // Whatever is still on its way.
    await Bun.sleep(1500);
  };
  if (part('crowd')) {
    await measure('letters, 1000 watch', 100, () => type(owner, post(1)), others);
    await measure('a title, 1000 watch', 40, (n) => title(owner, post(n)), others);
    // As fast as people type, and then as fast as it goes.
    await atOnce('200 type, 1000 watch', crew, (line, index) => type(line, post(100 + index)), 200);
    await atOnce('1000 type', others, (line, index) => type(line, post(400 + index)), 200);
    await atOnce('200 write, 1000 watch', crew, (line, index) => type(line, post(100 + index)));
    await atOnce('200 retitle, 1000 watch', crew, (line, index) => title(line, post(100 + index)));
    for (const line of crew.slice(0, 50)) line.socket.send(JSON.stringify({ type: 'here', body: post(400) }));
    await Bun.sleep(300);
    await atOnce('50 in one text, 1000 watch', crew.slice(0, 50), (line) => type(line, post(400)));
  }
  if (part('back')) {
    const look = (line: Line, body: string) => new Promise<void>((resolve) => { line.pong = resolve; line.socket.send(JSON.stringify({ type: 'here', body })); line.socket.send('{"type":"ping"}'); });
    // As people do: a moment in each.
    await atOnce('200 look around, 1000 watch', crew, async (line, index) => { await look(line, post(100 + (count += 1) * 7 + index)); await Bun.sleep(100); });
    // The server was gone for a moment, and everybody is back at the same time.
    for (const line of others) line.socket.close();
    await Bun.sleep(1500);
    const [before, start] = [cpu(), performance.now()];
    const waits: number[] = [];
    others.splice(0, Infinity, ...await Promise.all(Array.from({ length: 1000 }, async (_, n) => {
      const line = await connect(cookies[1 + (n % (cookies.length - 1))]!, { ...latest });
      await look(line, post(n));
      waits.push(performance.now() - start);
      return line;
    })));
    say('1000 come back at once', { p50: middle(waits), p99: middle(waits, 0.99), ...cost(before, 1000) });
    await Bun.sleep(1000);
  }
  for (const line of [owner, ...others]) line.socket.close();
}

if (part('agent')) {
  const v1 = async (name: string, given: object) => { const answer = await fetch(`${origin}/v1/${name}`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(given) }); if (!answer.ok) throw new Error(`${name}: ${answer.status} ${await answer.text()}`); return answer.text(); };
  const measure = async (what: string, times: number, make: (n: number) => Promise<unknown>) => { const [before, start] = [cpu(), performance.now()]; const took: number[] = []; for (let n = 0; n < times && performance.now() < start + LONG; n += 1) { const at = performance.now(); await make(n); took.push(performance.now() - at); } say(what, { p50: middle(took), p99: middle(took, 0.99), ...cost(before, took.length) }); };
  await measure('an agent lists posts', 15, () => v1('list_posts', {}));
  await measure('an agent searches', 20, () => v1('list_posts', { query: 'rain' }));
  await measure('an agent reads one', 30, (n) => v1('read_post', { post: `post-${String(n * 10).padStart(6, '0')}` }));
  await measure('publish', 20, (n) => v1('publish_post', { post: `post-${String(n * 10 + 5).padStart(6, '0')}` }));
}
say('at the end', { cpu: cpu(), MB: memory() });
end();
await server.exited;
if (values.json) await Bun.write(values.json, JSON.stringify(said, null, 1));
process.exit(0);
