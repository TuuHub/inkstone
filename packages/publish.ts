// Puts the core and the kit on npm under the version of a release, from its tag and
// from nothing else: what npm gives is what the release on GitHub has.
//
//   bun packages/publish.ts

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import release from '../package.json';

const root = join(import.meta.dir, '..');
const onTrial = (version: string) => version.includes('-');

/** What somebody gets who names no version is the last stable one, and until there is one the last of all. */
export function tagFor(version: string, latest?: string): 'latest' | 'beta' | 'earlier' {
  if (!latest || onTrial(latest)) return 'latest';
  if (onTrial(version)) return 'beta';
  // 1.2.4 may come out after 1.3.0.
  return Bun.semver.order(version, latest) > 0 ? 'latest' : 'earlier';
}

function git(...words: string[]): string {
  return Bun.spawnSync(['git', ...words], { cwd: root }).stdout.toString().trim();
}

/** `null` when npm has nothing of that name. */
async function onNpm(name: string): Promise<{ versions: Record<string, unknown>; 'dist-tags': { latest?: string } } | null> {
  const answer = await fetch(`https://registry.npmjs.org/${name.replaceAll('/', '%2f')}`);
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`npm answers ${answer.status} for ${name}`);
  return answer.json();
}

async function publish(folder: string, version: string): Promise<void> {
  const file = join(root, 'packages', folder, 'package.json');
  const before = readFileSync(file, 'utf8');
  const { private: _, ...about } = JSON.parse(before) as { name: string; private: boolean };
  const known = await onNpm(about.name);
  if (known?.versions[version]) return console.log(`${about.name}@${version} is there already`);
  // npm trusts a workflow only with a package it knows.
  if (!known && process.env.GITHUB_ACTIONS) return console.log(`::warning::${about.name} is not on npm yet. The first time it is put there by hand, from this tag: bun packages/publish.ts`);
  const tag = tagFor(version, known?.['dist-tags'].latest);
  try {
    writeFileSync(file, `${JSON.stringify({ ...about, version }, null, 2)}\n`);
    // Not left to npm, which builds nothing where `ignore-scripts` is on.
    for (const command of [['bun', 'run', 'ready'], ['npm', 'publish', '--tag', tag]]) {
      const { exitCode } = Bun.spawnSync(command, { cwd: join(file, '..'), stdio: ['inherit', 'inherit', 'inherit'] });
      if (exitCode) throw new Error(`${about.name}@${version} did not go up`);
    }
  } finally {
    writeFileSync(file, before);
  }
}

if (import.meta.main) {
  const { version } = release;
  if (!git('tag', '--points-at', 'HEAD').split('\n').includes(`v${version}`)) throw new Error(`This is not v${version}. Check that tag out first.`);
  if (git('status', '--porcelain')) throw new Error(`Something was changed since v${version}.`);
  for (const folder of ['core', 'kit']) await publish(folder, version);
}
