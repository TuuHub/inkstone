// Wrangler and the runtime of Cloudflare that it brings, in a folder of their own: the app itself needs neither.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const root = join(import.meta.dir, '..');
/** The same version as deploys it. */
const version = /wrangler@([\d.]+)/u.exec((await Bun.file(join(root, 'package.json')).json() as { scripts: { deploy: string } }).scripts.deploy)![1]!;

export const run = (command: string[], cwd: string, env: Record<string, string> = {}): void => {
  const { exitCode } = Bun.spawnSync(command, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });
  if (exitCode) throw new Error(`${command.slice(0, 3).join(' ')} failed`);
};

export const tools = join(root, 'build/wrangler', version);
mkdirSync(tools, { recursive: true });
if (!await Bun.file(join(tools, 'node_modules/wrangler/package.json')).exists()) {
  writeFileSync(join(tools, 'package.json'), JSON.stringify({ private: true, dependencies: { wrangler: version } }));
  run(['bun', 'install'], tools);
}
