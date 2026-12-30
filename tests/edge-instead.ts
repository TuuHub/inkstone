// The server's own tests, at the edge: whoever would start Inkstone on a machine starts the Worker on the
// mock of edge.ts instead, on the same port and the same database. No test is changed.
//
//   bun test --preload ./tests/edge-instead.ts ./tests/server.test.ts
//   EDGE_NAPS=1 ...   and the object is put down before every event that finds it idle
//
// What only a machine has stays away: the folder of files (there is a bucket), copies, `times`, `reach`, and
// the clocks of machine.ts (the alarm rings here by itself).

import { mock } from 'bun:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import * as machine from '#core/server/machine.ts';

import { edge, type Client, type Edge } from './edge.ts';

const RealInterval = globalThis.setInterval;
const RealClear = globalThis.clearInterval;
const { readConfig, start } = machine;
const whole = { ...machine };
/** What a configuration was read from, which is what the Worker is told. */
const read = new WeakMap<object, { env: Record<string, string | undefined>; folder: string }>();

function configured(env: Record<string, string | undefined> = process.env, folder = machine.DATA) {
  const config = readConfig(env, folder);
  read.set(config, { env, folder });
  return config;
}

function atTheEdge(...[config, given = {}]: Parameters<typeof start>): ReturnType<typeof start> {
  const from = read.get(config);
  if (!from) return start(config, given);
  const file = join(from.folder, 'config.json');
  const { dist = '', db } = given;
  const port = given.port ?? config.port;
  const world: Edge = edge({
    env: { LINK_KEY: 'rain on the roof', ...from.env, ...(existsSync(file) ? { CONFIG: readFileSync(file, 'utf8') } : {}) },
    host: `localhost:${port}`,
    db: (db ?? machine.openDatabase(join(given.folder ?? from.folder, 'inkstone.db'))) as never,
    assets: (path) => { const at = join(dist || '/nowhere', path); return existsSync(at) && statSync(at).isFile() ? readFileSync(at) : null; },
    real: true, beside: true, recovery: false, naps: Boolean(process.env.EDGE_NAPS),
  });
  type Peer = { socket: unknown; line?: Client };
  const server = Bun.serve<Peer>({
    port,
    idleTimeout: 0,
    async fetch(request, running) {
      const response = await world.answer(request);
      if (response.status !== 101) return world.wire(response);
      return running.upgrade(request, { data: response.socket as Peer }) ? undefined : new Response('No line.', { status: 400 });
    },
    websocket: {
      open(ws) {
        const server_ = ws.data.socket as { client: unknown };
        server_.client = { world, got: (message: string | Uint8Array) => { ws.send(message); }, ended: (code: number, reason: string) => { ws.close(code, reason); } };
      },
      // Such a test knows nothing of resting, and looks for what it wrote at once.
      message(ws, message) { void world.said(ws.data.socket as never, typeof message === 'string' ? message : new Uint8Array(message)); if (typeof message !== 'string') void world.said(ws.data.socket as never, '{"type":"now"}'); },
      close(ws, code, reason) { const at = ws.data.socket as { closed: boolean }; if (!at.closed) { at.closed = true; void world.closedBy(at as never, code, reason); } },
    },
  });
  const clock = RealInterval(() => void world.tick(), 100);
  const stop = server.stop.bind(server);
  server.stop = (now) => { RealClear(clock); return stop(now); };
  // Whatever object is there now, also for a test that keeps a part of it, such as `store`.
  const live = () => (world.make().it as unknown as { app: Record<string | symbol, any> }).app;
  const parts = new Map<string | symbol, object>();
  const app = new Proxy({}, { get: (_, name) => {
    const it = live()[name];
    if (typeof it !== 'object' || it === null || name === 'config') return it;
    if (!parts.has(name)) parts.set(name, new Proxy({}, {
      get: (__, key) => { const of = live()[name]; const value = Reflect.get(of, key, of); return typeof value === 'function' && key !== 'constructor' ? value.bind(of) : value; },
      set: (__, key, value) => { live()[name][key] = value; return true; },
      has: (__, key) => key in live()[name], deleteProperty: (__, key) => delete live()[name][key], getPrototypeOf: () => Object.getPrototypeOf(live()[name]),
    }));
    return parts.get(name);
  } });
  return { app: app as never, server: server as never };
}

void mock.module('#core/server/machine.ts', () => ({ ...whole, readConfig: configured, start: atTheEdge }));
