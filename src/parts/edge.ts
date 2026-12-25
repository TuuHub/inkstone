// Inkstone for Cloudflare, ready to run, as one file for a release. Whoever deploys it with the button
// (the folder `cloudflare`) then has nothing to build. After `bun run build`:
//
//   bun run build:edge

import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import ours from '../../wrangler.jsonc';

/** The one it was tried with. What it makes goes to others as it is. */
const WRANGLER = 'wrangler@4.177.0';

const root = join(import.meta.dir, '../..');
const folder = join(root, 'build/edge');
const run = (...command: string[]) => {
  const { exitCode } = Bun.spawnSync(command, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
  if (exitCode) throw new Error(`${command.slice(0, 3).join(' ')} failed`);
};

// What is not named there goes out without what the app says of its files.
const first = ours.assets.run_worker_first.map((path: string) => new Bun.Glob(path.replace(/\/\*$/u, '')));
const beside = readdirSync(join(root, 'dist')).filter((name) => name !== 'assets' && name !== '_headers' && !first.some((path: InstanceType<typeof Bun.Glob>) => path.match(`/${name}`)));
if (beside.length) throw new Error(`wrangler.jsonc has to name what else is in dist, under run_worker_first: ${beside.join(', ')}`);

rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
run('bunx', WRANGLER, 'deploy', '--dry-run', '--outdir', join(folder, 'made'));
cpSync(join(folder, 'made/edge.js'), join(folder, 'edge.js'));
rmSync(join(folder, 'made'), { recursive: true });
cpSync(join(root, 'dist'), join(folder, 'dist'), { recursive: true });
for (const file of ['LICENSE', 'THIRD_PARTY.md']) cpSync(join(root, file), join(folder, file));

// The name, the bucket and the settings belong to whoever deploys it.
const { $schema: _, name: _name, keep_vars: _keep, r2_buckets: _buckets, ...needed } = ours;
writeFileSync(join(folder, 'wrangler.json'), JSON.stringify({ ...needed, main: 'edge.js', no_bundle: true, find_additional_modules: false }));
run('tar', '-czf', 'build/inkstone-cloudflare.tgz', '-C', 'build/edge', '.');
