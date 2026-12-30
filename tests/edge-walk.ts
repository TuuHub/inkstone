// Starts what goes to Cloudflare in its own runtime, with nothing kept, and walks through it as whole.ts does.
// After `bun run build` and `bun run build:edge`:
//
//   bun tests/edge-walk.ts
//
// Then it asks that runtime whether it still does what the mock of it in edge.ts was made after.

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';

import { root, run, tools } from './edge-tools.ts';

/** An object sleeps after ten seconds in which nobody says anything. */
const REST_MS = 16_000;

const free = () => new Promise<number>((resolve) => {
  const server = createServer().listen(0, '127.0.0.1', () => { const { port } = server.address() as { port: number }; server.close(() => resolve(port)); });
});

// As whoever deploys it would have it, with a name and a bucket of their own.
const edge = join(root, 'build/edge');
const key = crypto.randomUUID() + crypto.randomUUID();
const config = join(edge, 'wrangler.walk.json');
writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(join(edge, 'wrangler.json'), 'utf8')) as object, name: 'inkstone-walk', r2_buckets: [{ binding: 'MEDIA', bucket_name: 'inkstone-walk' }], vars: { LINK_KEY: key } }));

const [port, inspector] = [await free(), await free()];
const origin = `http://localhost:${port}`;
const kept = mkdtempSync(join(tools, 'kept-'));
const log = join(kept, 'wrangler.log');
const server = Bun.spawn([join(tools, 'node_modules/.bin/wrangler'), 'dev', '-c', config, '--port', String(port), '--inspector-port', String(inspector), '--persist-to', kept, '--show-interactive-dev-session=false'], {
  cwd: edge, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', Bun.file(log), Bun.file(log)],
});
try {
  let up = false;
  for (const end = Date.now() + 60_000; !up && Date.now() < end && server.exitCode === null; await Bun.sleep(250)) up = await fetch(`${origin}/health`).then(({ ok }) => ok, () => false);
  if (!up) throw new Error('It does not start');
  // What a "!" stands before in wrangler.jsonc is answered without the Worker, which says of the rest that nobody is to keep it.
  for (const [path, isAsked] of [['/wp-login.php', false], ['/index.php?a=b', false], ['/wp-admin/x', false], ['/.env', false], ['/.git/config', false], ['/config.yml', true]] as const) {
    const { status, headers } = await fetch(`${origin}${path}`);
    const wasAsked = headers.get('cache-control') === 'no-store';
    if (status !== 404 || wasAsked !== isAsked) throw new Error(`${path}: ${status}, and the Worker was ${wasAsked ? '' : 'not '}asked`);
  }
  const said = await (await fetch(`${origin}/link`, { method: 'POST', headers: { authorization: `Bearer ${key}` } })).text();
  const link = /https?:\/\/\S+#\S+/u.exec(said)?.[0];
  if (!link) throw new Error(`It gives no link to sign in with: ${said.slice(0, 200)}`);
  run(['bun', 'tests/whole.ts', origin, link], root, { SLEEP: String(REST_MS) });
} catch (error) {
  console.error(readFileSync(log, 'utf8').slice(-8000));
  throw error;
} finally {
  server.kill();
  await server.exited;
}
run(['bun', 'test', './tests/edge-platform.test.ts'], root, { MINIFLARE: join(tools, 'node_modules/miniflare/dist/src/index.js') });
