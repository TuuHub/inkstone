// Puts what lays a text out, and the letters it does that with, where a page can
// fetch them. The fonts are those that are installed, in slices of a few hundred
// letters, so that a page asks for no more than its text needs.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { deflateSync, gzipSync } from 'node:zlib';

import type { Cut, Letters, Slice } from './letters.ts';

const ENGINE = '@myriaddreamin/typst-ts-web-compiler';
const PAINTER = '@myriaddreamin/typst-ts-renderer';
const UPRIGHT = { '400': '400.css', '700': '700.css' };
const SLANTED = { ...UPRIGHT, '400i': '400-italic.css', '700i': '700-italic.css' };
/** What a font is called in Typst, the package that has it, and the style sheets of its cuts. */
const FACES: Record<string, [string, Partial<Record<Cut, string>>]> = {
  Inter: ['@fontsource/inter', SLANTED],
  'Source Serif 4': ['@fontsource/source-serif-4', SLANTED],
  'Geist Mono': ['@fontsource/geist-mono', UPRIGHT],
  'Noto Sans SC': ['@fontsource/noto-sans-sc', UPRIGHT],
  'Noto Serif SC': ['@fontsource/noto-serif-sc', UPRIGHT],
  'LXGW WenKai': ['lxgw-wenkai-webfont', { '400': 'lxgwwenkai-regular.css', '700': 'lxgwwenkai-bold.css' }],
  'STIX Two Math': ['@fontsource/stix-two-math', { '400': '400.css' }],
};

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

export interface Gathering {
  /** Where the packages are installed. */
  from?: string;
  /** The folder its files go into. */
  files: string;
  /** The file that says which is which. Beside them where nothing is said. */
  list?: string;
}

/** `lacks`: packages with letters that are not installed. */
export async function gather({ from = '.', files, list = join(files, 'letters.json') }: Gathering): Promise<{ has: string[]; lacks: string[] }> {
  const { resolve: find } = createRequire(resolve(from, 'package.json'));
  const found = (path: string): string | null => { try { return find(path); } catch { return null; } };
  mkdirSync(files, { recursive: true });
  mkdirSync(dirname(list), { recursive: true });

  /** Named by what is in it, so that it can be kept for good. */
  const keep = (name: string, bytes: Uint8Array): string => {
    const dot = name.indexOf('.');
    const called = `font-${name.slice(0, dot)}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}${name.slice(dot)}`;
    writeFileSync(join(files, called), bytes);
    return called;
  };
  const engine = (name: string, path: string): string => {
    const wasm = found(`${path}/wasm`);
    if (!wasm) throw new Error(`Install ${path} first.`);
    return keep(name, gzipSync(readFileSync(wasm), { level: 9 }));
  };

  /** The faces are cut the same way, so what is in a slice is said once. */
  const cuts: string[] = [];
  const cut = (letters: number[]) => { const said = letters.join(); if (!cuts.includes(said)) cuts.push(said); return cuts.indexOf(said); };
  // Only one of the faces comes as WOFF2 alone.
  let unpack: ((bytes: Uint8Array) => Promise<Uint8Array>) | null = null;
  const lacks = new Set<string>();

  /** Every slice a style sheet names, and the letters in it. */
  async function slices(path: string): Promise<Slice[]> {
    const css = readFileSync(path, 'utf8');
    const all: Slice[] = [];
    // One at a time: what unpacks them has one room for all.
    for (const [, face] of css.matchAll(/@font-face\s*\{([^}]*)\}/gu)) {
      const file = (face!.match(/url\(["']?([^"')]+\.woff)["']?\)/u) ?? face!.match(/url\(["']?([^"')]+\.woff2)["']?\)/u))![1]!;
      const bytes = readFileSync(join(dirname(path), file));
      const letters = (face!.match(/unicode-range:\s*([^;]+)/u)?.[1] ?? 'U+0-10FFFF').split(',').flatMap((range) => { const [a, b] = range.trim().slice(2).split('-').map((code) => Number.parseInt(code, 16)); return [a!, b ?? a!]; });
      all.push([keep(file.split('/').at(-1)!.replace(/2$/u, ''), file.endsWith('2') ? woff(new Uint8Array(await unpack!(bytes))) : bytes), cut(letters)]);
    }
    return all;
  }

  const faces: Letters['faces'] = {};
  for (const [name, [path, styles]] of Object.entries(FACES)) {
    if (!found(`${path}/${styles['400']!}`)) { lacks.add(path); continue; }
    if (name === 'LXGW WenKai' && !unpack) {
      const wawoff = found('wawoff2');
      if (!wawoff) { lacks.add('wawoff2'); continue; }
      ({ decompress: unpack } = createRequire(wawoff)(wawoff) as { decompress: (bytes: Uint8Array) => Promise<Uint8Array> });
    }
    const face: Letters['faces'][string] = faces[name] = {};
    for (const [style, sheet] of Object.entries(styles)) face[style as Cut] = await slices(find(`${path}/${sheet}`));
  }
  const at = relative(dirname(list), files).replaceAll('\\', '/');
  const letters: Letters = { at: at && `${at}/`, cuts: cuts.map((said) => said.split(',').map(Number)), engine: engine('typst.wasm.gz', ENGINE), painter: engine('typst-draws.wasm.gz', PAINTER), faces };
  writeFileSync(list, JSON.stringify(letters));
  return { has: Object.keys(faces), lacks: [...lacks] };
}
