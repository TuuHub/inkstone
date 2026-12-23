// `bun run demo`: Inkstone with the demo in it, in a folder of its own beside
// whatever else is written here. `--fresh` begins again from nothing.

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const home = join(root, 'data/demo');
/** Another for everybody who makes the demo, as it may be shown over a tunnel. */
const PASSWORD = 'password.txt';
// The page's own address, so that the link to sign in leads to it.
process.env.ORIGIN ??= 'http://localhost:4681';

if (process.argv.includes('--fresh')) rmSync(home, { recursive: true, force: true });
if (!existsSync(home)) {
  if (!existsSync(join(root, 'dist/parts/index.json'))) await Bun.$`bun run parts`.cwd(root).quiet();
  // Under another name until it is whole.
  const half = `${home}-half`;
  rmSync(half, { recursive: true, force: true });
  mkdirSync(half, { recursive: true });
  process.env.DATA_DIR = half;
  const { openDatabase, readConfig, start } = await import('#core/server/machine.ts');
  const { OWNER } = await import('#core/server/auth.ts');
  const { fill } = await import('./fill.ts');
  const { elsewhere, onlyTo } = await import('./elsewhere.ts');
  const { readyHere } = await import('./ready.ts');
  const db = openDatabase();
  const { app, server } = start({ ...readConfig(), ready: readyHere(() => '') }, { db, port: 0 });
  onlyTo([], elsewhere);
  await fill(app, 'zh', { bench: true });
  const password = randomBytes(9).toString('base64url');
  await app.auth.setPassword(OWNER, password);
  writeFileSync(join(half, PASSWORD), password);
  await server.stop(true);
  db.close();
  renameSync(half, home);
}
const { OWNER_HERE } = await import('./library.ts');
console.log(`The demo is in data/demo. Sign in on ${process.env.ORIGIN} as ${OWNER_HERE.email} with ${readFileSync(join(home, PASSWORD), 'utf8')}`);
if (process.argv.includes('--only')) process.exit(0);

const dev = Bun.spawn(['bun', 'run', 'dev'], { cwd: root, env: { ...process.env, DATA_DIR: home }, stdio: ['inherit', 'inherit', 'inherit'] });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => dev.kill(signal));
process.exit(await dev.exited);
