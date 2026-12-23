// Makes the package: all of the core in one file, with the libraries it uses
// in the versions the app has, and their licences beside it.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { licencesOf } from '../../src/parts/licences.ts';

const { metafile } = await Bun.build({
  entrypoints: [join(import.meta.dir, 'src/index.ts')], outdir: join(import.meta.dir, 'dist'),
  target: 'bun', minify: { whitespace: true, syntax: true }, metafile: true,
});
const libraries = Object.keys(metafile!.inputs).flatMap((path) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//u.exec(path)?.[1] ?? []);
writeFileSync(join(import.meta.dir, 'dist/licences.txt'), licencesOf([...new Set(libraries)]));
