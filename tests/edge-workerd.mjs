// The probes of edge-probes.ts in real workerd, for tests/edge-platform.test.ts. Run with node, as
// miniflare wants it: `node edge-workerd.mjs <miniflare's dist/src/index.js> <probes.js>`. Prints JSON.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [miniflare, probes] = process.argv.slice(2);
const { Miniflare, convertV4MiniflareOptions } = await import(pathToFileURL(miniflare).href);
const worker = `
import { sqlProbes, storageProbes, otherProbes, socketProbes, keyProbes, uploadProbes, run } from './probes.js';
export class D {
  constructor(state, env) { this.state = state; this.env = env; }
  alarm() {}
  async fetch(request) {
    const what = new URL(request.url).pathname.slice(1);
    if (what === 'sql') return Response.json(await run(sqlProbes, this.state.storage));
    if (what === 'storage') return Response.json(await run(storageProbes, this.state.storage));
    if (what === 'keys') return Response.json(await run(keyProbes, this.state.storage));
    if (what === 'uploads') return Response.json(await run(uploadProbes, this.env));
    if (what === 'other') return Response.json(await run(otherProbes, this.env));
    const { 0: a, 1: b } = new WebSocketPair();
    this.state.acceptWebSocket(b); a.accept();
    const out = await run(socketProbes, b); a.close(1000);
    return Response.json(out);
  }
}
export default { fetch: (request, env) => env.D.get(env.D.idFromName(new URL(request.url).pathname)).fetch(request) };
`;
const given = {
  modules: [{ type: 'ESModule', path: 'worker.js', contents: worker }, { type: 'ESModule', path: 'probes.js', contents: readFileSync(probes, 'utf8') }],
  compatibilityDate: '2026-07-30', compatibilityFlags: ['nodejs_compat'],
  durableObjects: { D: { className: 'D', useSQLite: true } }, r2Buckets: ['MEDIA'], port: 0,
};
// Said as version 4 wants it. Version 5 has a way from there.
const mf = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(given) : given);
const url = await mf.ready;
const out = {};
for (const what of ['sql', 'storage', 'other', 'socket', 'keys', 'uploads']) out[what] = await (await fetch(new URL(what, url))).json();
console.log(JSON.stringify(out));
await mf.dispose();
