// Inkstone for Cloudflare, ready to run, as one file for a release. Whoever deploys it with the button
// (the folder `cloudflare`) then has nothing to build. After `bun run build`:
//
//   bun run build:edge

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// A folder that is not named there would be kept for as long as Cloudflare likes.
const said = readFileSync(join(root, 'dist/_headers'), 'utf8').split('\n');
const beside = readdirSync(join(root, 'dist'), { withFileTypes: true }).filter((one) => one.isDirectory() && !said.includes(`/${one.name}/*`)).map(({ name }) => name);
if (beside.length) throw new Error(`public/_headers has to say how long these are kept: ${beside.join(', ')}`);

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
