// The licences of everything that goes into the app and the server, word for
// word, as most of them ask. Runs after the app itself is built.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '../..');
const read = (path: string) => readFileSync(path, 'utf8').trim();
const line = '\n\n' + '-'.repeat(72) + '\n\n';

interface Package { name: string; version: string; license?: string; dependencies?: Record<string, string>; peerDependencies?: Record<string, string>; devDependencies?: Record<string, string> }

/** Only used to build or to test, so nothing of them is passed on. */
const TOOLS = /^(?:@types\/|@vitejs\/|vite$|typescript$|jsdom$|fake-indexeddb$)/u;

/** Those of these libraries and of all they need. */
function textsOf(names: string[]): string[] {
  const seen = new Map<string, string>();
  function take(name: string, from: string): void {
    // As Node looks for it: beside whoever asks, then further out.
    let at = from;
    while (!existsSync(join(at, 'node_modules', name, 'package.json'))) {
      if (at === root) return;
      at = join(at, '..');
    }
    const folder = join(at, 'node_modules', name);
    const about = JSON.parse(read(join(folder, 'package.json'))) as Package;
    const id = `${about.name} ${about.version}`;
    if (seen.has(id)) return;
    // Some keep those of what they took from others in a folder of that name.
    const files = readdirSync(folder, { withFileTypes: true }).filter((file) => /^(?:licen[cs]e|copying|notice|ofl)/iu.test(file.name))
      .flatMap((file) => (file.isDirectory() ? readdirSync(join(folder, file.name)).map((inner) => join(file.name, inner)) : [file.name])).sort();
    seen.set(id, [`${id}\n${about.license ?? ''}`, ...files.map((file) => read(join(folder, file)))].join('\n\n'));
    for (const other of Object.keys({ ...about.dependencies, ...about.peerDependencies })) if (!TOOLS.test(other)) take(other, folder);
  }
  for (const name of names) if (!TOOLS.test(name)) take(name, root);

  return [...seen].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text);
}
export const licenceTexts = (names: string[]): string => textsOf(names).join(line) + '\n';

/** The same after what holds for the rest of the app. */
export function licencesOf(names: string[]): string {
  // The one library that only names its licence and does not bring it.
  const gnu = ['LGPL-3.0', 'GPL-3.0'].map((name) => read(join(import.meta.dir, `licences/${name}.txt`)));
  return [read(join(root, 'LICENSE')), read(join(root, 'THIRD_PARTY.md')), ...textsOf(names), ...gnu].join(line) + '\n';
}

if (import.meta.main) {
  const { dependencies, devDependencies } = JSON.parse(read(join(root, 'package.json'))) as Package;
  writeFileSync(join(root, 'dist/licences.txt'), licencesOf(Object.keys({ ...dependencies, ...devDependencies })));
}
