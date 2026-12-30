// Puts every part into one package. What `exports` names in package.json is all
// there is to say: `dist/merge/src/yjs.js` is made of `../merge/src/yjs.ts`.

import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { licenceTexts } from '../../src/parts/licences.ts';
import { unpacker } from '../typst/unpacker.ts';
import { buildParts, licencesOfParts } from '../widgets/parts/build.ts';
import manifest from './package.json';

const here = import.meta.dir;
const packages = join(here, '..');
const dist = join(here, 'dist');

/** What two pages may hold only one of stays outside, and is brought by whoever uses that part. */
const outside = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies });

/** Those that are not made like the rest, which run anywhere and share what they have in common. */
const APART: { of: RegExp; how: Partial<Bun.BuildConfig> }[] = [
  // For a browser some libraries take what needs a page around it, and these run without one as well.
  { of: /^(?:astro|client|markdown|site)\/|\/bin$/u, how: { target: 'node' } },
  // A worker is fetched as one file, with all that it needs.
  { of: /\/worker$/u, how: { external: [], splitting: false } },
  { of: /^ui\//u, how: { banner: '"use client";' } },
  // Of X6 these take only how a path is measured, which Node cannot find by itself. What draws has the X6 of the page.
  { of: /^board\/src\/(?:index|live|place\/)/u, how: { external: outside.filter((name) => name !== '@antv/x6') } },
];

const named = [...Object.values(manifest.exports), ...Object.values(manifest.bin).map((file) => `./${file}`)]
  .filter((file) => typeof file === 'string')
  .flatMap((file) => file.match(/^\.\/dist\/(.+)\.js$/u)?.[1] ?? []);
const groups = Map.groupBy(new Set(named), (name) => APART.find(({ of }) => of.test(name)));

/** Two of these on one page do not know each other. */
const ONE = /^(?:@tiptap\/|prosemirror-|yjs$|react)/u;

rmSync(dist, { recursive: true, force: true });
const brought = new Set<string>();
await Promise.all([...groups].map(async ([apart, names]) => {
  const { metafile } = await Bun.build({
    entrypoints: names.map((name) => join(packages, `${name}.ts`)),
    root: packages, outdir: dist, target: 'browser', external: outside, splitting: true, metafile: true, naming: { chunk: 'shared/[hash].[ext]' },
    ...apart?.how,
  });
  for (const file of Object.keys(metafile!.inputs)) {
    const name = file.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)\//u)?.[1];
    if (!name) continue;
    if (ONE.test(name)) throw new Error(`${name} belongs among the peerDependencies`);
    brought.add(name);
  }
}));

for (const sheet of new Bun.Glob('*.css').scanSync(join(packages, 'ui/src'))) cpSync(join(packages, 'ui/src', sheet), join(dist, 'ui/src', sheet));
cpSync(join(packages, 'ui/src/css.d.ts'), join(dist, 'ui/src/css.d.ts'));
await buildParts(join(dist, 'widgets/src/parts'));
writeFileSync(join(dist, 'widgets/src/parts/licences.txt'), licencesOfParts());
writeFileSync(join(dist, 'typst/src/unpack.js'), await unpacker());
brought.add('wawoff2');

const notes = [...new Bun.Glob('*/{THIRD_PARTY.md,APACHE-2.0.txt}').scanSync(packages)].filter((file) => named.some((name) => name.startsWith(dirname(file)))).sort((a, b) => basename(b).localeCompare(basename(a)));
writeFileSync(join(dist, 'licences.txt'), [...notes.map((file) => readFileSync(join(packages, file), 'utf8')), licenceTexts([...brought].sort())].join(`\n${'-'.repeat(72)}\n\n`));
