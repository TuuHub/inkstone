// What lays a text out on pages, and the letters it does that with. Nothing of
// it is asked for before somebody looks at pages: Typst alone is 10 MB, packed.
//
//   bun run parts      into dist/assets, and dist/parts/letters.json says where

import { join } from 'node:path';

import { gather } from '#typst/gather.ts';
import { unpacker } from '../../packages/typst/unpacker.ts';

const root = join(import.meta.dir, '../..');
const { lacks } = gather({ from: root, files: join(root, 'dist/assets'), unpacker: await unpacker(), list: join(root, 'dist/parts/letters.json') });
if (lacks.length) throw new Error(`Not installed: ${lacks.join(', ')}`);
