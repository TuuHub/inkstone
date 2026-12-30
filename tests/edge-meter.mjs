// What goes to Cloudflare, in its own runtime, with a meter around it: how much of each thing that is counted there
// a request, a message or an alarm takes. For tests/edge-cost.ts. Run with node, as miniflare wants it:
//
//   node edge-meter.mjs <miniflare's dist/src/index.js> <edge.js> <dist>
//
// Prints its address, and stops when nobody holds its input any more.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [miniflare, edge, dist] = process.argv.slice(2);
const { Miniflare, convertV4MiniflareOptions } = await import(pathToFileURL(miniflare).href);
const worker = `
import app, { Inkstone } from './edge.js';
// https://developers.cloudflare.com/durable-objects/platform/pricing/ and https://developers.cloudflare.com/r2/pricing/
const none = () => ({ worker: 0, object: 0, messages: 0, alarms: 0, read: 0, written: 0, a: 0, b: 0, lives: 0, by: {} });
let sum = none();
let alarmAt = null;
const cursors = [];
/** Rows are counted as they are fetched, so a cursor is asked once it is done. */
const settle = () => { for (const { cursor, text } of cursors.splice(0)) { sum.read += cursor.rowsRead; sum.written += cursor.rowsWritten; const one = sum.by[text] ??= [0, 0, 0]; one[0] += 1; one[1] += cursor.rowsRead; one[2] += cursor.rowsWritten; } };
const A = ['put', 'list', 'createMultipartUpload'];
const B = ['get', 'head'];
const bucket = (r2) => new Proxy(r2, { get(it, name) {
  const value = it[name];
  if (typeof value !== 'function') return value;
  return async (...given) => {
    if (A.includes(name)) sum.a += 1;
    if (B.includes(name)) sum.b += 1;
    const made = await value.apply(it, given);
    if (name !== 'createMultipartUpload') return made;
    return { uploadPart: (...part) => { sum.a += 1; return made.uploadPart(...part); }, complete: (parts) => { sum.a += 1; return made.complete(parts); }, abort: () => made.abort() };
  };
} });
const metered = (state) => {
  const { storage } = state;
  const sql = { exec(text, ...given) { const cursor = storage.sql.exec(text, ...given); cursors.push({ cursor, text: text.replace(/\\s+/g, ' ').slice(0, 160) }); return cursor; } };
  const kept = {
    sql,
    transactionSync: (work) => storage.transactionSync(work),
    getAlarm: () => Promise.resolve(alarmAt),
    // One that comes while nobody waits for it would be counted with what is measured next.
    setAlarm: (at) => { sum.written += 1; alarmAt = sum.alarmAt = Number(at); return Promise.resolve(); },
    get: (key) => { sum.read += 1; return storage.get(key); },
    put: (key, value) => { sum.written += 1; return storage.put(key, value); },
  };
  return { storage: kept, blockConcurrencyWhile: (work) => state.blockConcurrencyWhile(work), abort: (why) => state.abort(why), acceptWebSocket: (socket) => state.acceptWebSocket(socket), getWebSockets: () => state.getWebSockets(), setWebSocketAutoResponse: (pair) => state.setWebSocketAutoResponse(pair), getWebSocketAutoResponseTimestamp: (socket) => state.getWebSocketAutoResponseTimestamp(socket) };
};
export class Metered {
  constructor(state, env) { this.state = state; this.env = env; }
  /** Asleep it is not there. Its lines are, and wake it. */
  get it() { if (!this.made) { sum.lives += 1; this.made = new Inkstone(metered(this.state), { ...this.env, MEDIA: bucket(this.env.MEDIA) }); } return this.made; }
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/__meter/take') { settle(); const was = sum; sum = none(); return Response.json(was); }
    if (pathname === '/__meter/sleep') { this.made = null; return new Response(); }
    if (pathname === '/__meter/alarm') { sum.alarms += 1; alarmAt = null; await this.it.alarm(); return new Response(); }
    if (pathname === '/__meter/sql') { for (const [text, ...given] of await request.json()) this.state.storage.sql.exec(text, ...given.map((one) => (one && one.bytes !== undefined ? Uint8Array.from(atob(one.bytes), (letter) => letter.charCodeAt(0)) : one))).toArray(); return new Response(); }
    if (pathname === '/__meter/plan') { const { sql } = this.state.storage; return Response.json(sql.exec(await request.text()).toArray()); }
    sum.object += 1;
    return this.it.fetch(request);
  }
  webSocketMessage(socket, message) { sum.messages += 1; return this.it.webSocketMessage(socket, message); }
  webSocketClose(socket) { return this.it.webSocketClose(socket); }
  webSocketError(socket) { return this.it.webSocketError(socket); }
  alarm() {}
}
const never = ${JSON.stringify(JSON.parse(process.env.EDGE_NEVER ?? '[]'))}.map((glob) => new RegExp('^' + glob.replace(/[.+?^\${}()|[\\]\\\\]/g, '\\\\$&').replaceAll('*', '.*') + '$'));
export default { fetch(request, env, context) {
  if (new URL(request.url).pathname.startsWith('/__meter/')) return env.INKSTONE.get(env.INKSTONE.idFromName('inkstone')).fetch(request);
  // Said without the Worker, as wrangler.jsonc has it.
  if (never.some((glob) => glob.test(new URL(request.url).pathname))) return env.ASSETS.fetch(request);
  sum.worker += 1;
  return app.fetch(request, { ...env, MEDIA: bucket(env.MEDIA) }, context);
} };
`;
const given = {
  modules: [{ type: 'ESModule', path: 'worker.js', contents: worker }, { type: 'ESModule', path: 'edge.js', contents: readFileSync(edge, 'utf8') }],
  compatibilityDate: '2026-07-30', compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
  durableObjects: { INKSTONE: { className: 'Metered', useSQLite: true } }, r2Buckets: ['MEDIA'], port: 0,
  bindings: { LINK_KEY: 'rain on the roof', ...JSON.parse(process.env.EDGE_ENV ?? '{}') },
  serviceBindings: { ASSETS: (request) => {
    const { pathname } = new URL(request.url);
    try { return new Response(readFileSync(join(dist, pathname)), { headers: { 'Content-Type': pathname.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' } }); } catch { return new Response(null, { status: 404 }); }
  } },
};
const mf = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(given) : given);
console.log(String(await mf.ready));
process.stdin.on('end', () => void mf.dispose().then(() => process.exit(0))).resume();
