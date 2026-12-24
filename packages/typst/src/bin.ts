#!/usr/bin/env node
// npx @tuuhub/inkstone typst public/typst

import { copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { gather } from './gather.ts';

const [part, folder] = process.argv.slice(2);
if (part !== 'typst' || !folder || folder.startsWith('-')) {
  console.error('Say where to put Typst and its fonts, in a folder your site gives out:\n\n  npx @tuuhub/inkstone typst public/typst\n');
  process.exit(1);
}
try {
  const { has, lacks } = gather({ files: folder, unpacker: readFileSync(fileURLToPath(new URL('./unpack.js', import.meta.url))) });
  copyFileSync(fileURLToPath(new URL('./worker.js', import.meta.url)), join(folder, 'worker.js'));
  console.log(`${folder} has Typst, with ${has.join(', ') || 'no fonts'}.`);
  if (lacks.length) console.log(`Not installed, so not there: ${lacks.join(', ')}.`);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
