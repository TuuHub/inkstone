// What lays a text out on pages, and the letters it does that with. Nothing of
// it is asked for before somebody looks at pages: Typst alone is 10 MB, packed.
//
//   bun run parts      into dist/assets, and dist/parts/letters.json says where

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';

// @ts-expect-error: it says nothing of its types.
import { decompress } from 'wawoff2';

import type { Letters, Slice } from '../client/paper/letters.ts';

const root = join(import.meta.dir, '../..');
const out = join(root, 'dist/assets');
mkdirSync(out, { recursive: true });
mkdirSync(join(root, 'dist/parts'), { recursive: true });

/** Named by what is in it, so that it can be kept for good. The service worker keeps what is called `font-`. */
function keep(name: string, bytes: Uint8Array): string {
  const [stem, ending] = [name.slice(0, name.indexOf('.')), name.slice(name.indexOf('.'))];
  const called = `font-${stem}-${Bun.hash(bytes).toString(36).slice(0, 8)}${ending}`;
  writeFileSync(join(out, called), bytes);
  return called;
}

/** The same font, packed in a way that any browser can unpack for a script. */
function woff(font: Uint8Array): Uint8Array {
  const from = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const tables = Array.from({ length: from.getUint16(4) }, (_, index) => {
    const at = 12 + index * 16;
    const bytes = font.subarray(from.getUint32(at + 8), from.getUint32(at + 8) + from.getUint32(at + 12));
    const packed = deflateSync(bytes, { level: 9 });
    return { row: font.subarray(at, at + 8), bytes, packed: packed.length < bytes.length ? new Uint8Array(packed) : bytes };
  });
  const start = 44 + tables.length * 20;
  const whole = new Uint8Array(tables.reduce((sum, { packed }) => sum + ((packed.length + 3) & ~3), start));
  const to = new DataView(whole.buffer);
  to.setUint32(0, 0x774F4646);
  to.setUint32(4, from.getUint32(0));
  to.setUint32(8, whole.length);
  to.setUint16(12, tables.length);
  to.setUint32(16, tables.reduce((sum, { bytes }) => sum + ((bytes.length + 3) & ~3), 12 + tables.length * 16));
  let at = start;
  for (const [index, { row, bytes, packed }] of tables.entries()) {
    const line = 44 + index * 20;
    whole.set(row.subarray(0, 4), line);
    to.setUint32(line + 4, at);
    to.setUint32(line + 8, packed.length);
    to.setUint32(line + 12, bytes.length);
    whole.set(row.subarray(4, 8), line + 16);
    whole.set(packed, at);
    at += (packed.length + 3) & ~3;
  }
  return whole;
}

/** The faces are cut the same way, so what is in a slice is said once. */
const cuts: string[] = [];
const cut = (letters: number[]) => { const said = letters.join(); if (!cuts.includes(said)) cuts.push(said); return cuts.indexOf(said); };

/** Every slice a style sheet names, and the letters in it. */
async function slices(sheet: string): Promise<Slice[]> {
  const path = Bun.resolveSync(sheet, root);
  const css = readFileSync(path, 'utf8');
  const all: Slice[] = [];
  // One at a time: what unpacks them has one room for all.
  for (const [, face] of css.matchAll(/@font-face\s*\{([^}]*)\}/gu)) {
    const file = (face!.match(/url\(["']?([^"')]+\.woff)["']?\)/u) ?? face!.match(/url\(["']?([^"')]+\.woff2)["']?\)/u))![1]!;
    const bytes = readFileSync(join(dirname(path), file));
    const letters = (face!.match(/unicode-range:\s*([^;]+)/u)?.[1] ?? 'U+0-10FFFF').split(',').flatMap((range) => { const [a, b] = range.trim().slice(2).split('-').map((code) => Number.parseInt(code, 16)); return [a!, b ?? a!]; });
    all.push([keep(file.split('/').at(-1)!.replace(/2$/u, ''), file.endsWith('2') ? woff(new Uint8Array(await decompress(bytes) as Uint8Array)) : bytes), cut(letters)]);
  }
  return all;
}

const packed = async (name: string, path: string) => keep(name, Bun.gzipSync(await Bun.file(Bun.resolveSync(path, root)).bytes(), { level: 9 }));
const upright = async (name: string) => ({ '400': await slices(`@fontsource/${name}/400.css`), '700': await slices(`@fontsource/${name}/700.css`) });
const slanted = async (name: string) => ({ ...await upright(name), '400i': await slices(`@fontsource/${name}/400-italic.css`), '700i': await slices(`@fontsource/${name}/700-italic.css`) });

const letters: Letters = {
  cuts: [],
  engine: await packed('typst.wasm.gz', '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm'),
  painter: await packed('typst-draws.wasm.gz', '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm'),
  faces: {
    Inter: await slanted('inter'),
    'Source Serif 4': await slanted('source-serif-4'),
    'Geist Mono': await upright('geist-mono'),
    'Noto Sans SC': await upright('noto-sans-sc'),
    'Noto Serif SC': await upright('noto-serif-sc'),
    'LXGW WenKai': { '400': await slices('lxgw-wenkai-webfont/lxgwwenkai-regular.css'), '700': await slices('lxgw-wenkai-webfont/lxgwwenkai-bold.css') },
    'STIX Two Math': { '400': await slices('@fontsource/stix-two-math/400.css') },
  },
};
letters.cuts = cuts.map((said) => said.split(',').map(Number));
writeFileSync(join(root, 'dist/parts/letters.json'), JSON.stringify(letters));
