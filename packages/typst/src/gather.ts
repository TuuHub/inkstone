// Puts what lays a text out, and the letters it does that with, where a page can
// fetch them. The fonts are those that are installed, in slices of a few hundred
// letters, so that a page asks for no more than its text needs.

import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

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

export interface Gathering {
  /** Where the packages are installed. */
  from?: string;
  /** The folder its files go into. */
  files: string;
  /** What unpacks the fonts, made of `unpack.ts`. */
  unpacker: Uint8Array;
  /** The file that says which is which. Beside them where nothing is said. */
  list?: string;
}

/** `lacks`: packages with letters that are not installed. */
export function gather({ from = '.', files, unpacker, list = join(files, 'letters.json') }: Gathering): { has: string[]; lacks: string[] } {
  const { resolve: find } = createRequire(resolve(from, 'package.json'));
  const found = (path: string): string | null => { try { return find(path); } catch { return null; } };
  mkdirSync(files, { recursive: true });
  mkdirSync(dirname(list), { recursive: true });

  const hashed = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
  /** Fonts that lie there by themselves. Where a site shows the same letters, one file is enough. */
  const there = new Map(readdirSync(files).filter((name) => name.endsWith('.woff2') && !name.startsWith('font-')).map((name) => [hashed(readFileSync(join(files, name))), name]));
  /** Named by what is in it, so that it can be kept for good. */
  const keep = (name: string, bytes: Uint8Array): string => {
    const hash = hashed(bytes);
    const same = there.get(hash);
    if (same) return same;
    const dot = name.indexOf('.');
    const called = `font-${name.slice(0, dot)}-${hash.slice(0, 8)}${name.slice(dot)}`;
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
  const lacks = new Set<string>();

  /** Every slice a style sheet names, and the letters in it. */
  const slices = (path: string): Slice[] => [...readFileSync(path, 'utf8').matchAll(/@font-face\s*\{([^}]*)\}/gu)].map(([, face]) => {
    const file = face!.match(/url\(["']?([^"')]+\.woff2)["']?\)/u)![1]!;
    const letters = (face!.match(/unicode-range:\s*([^;]+)/u)?.[1] ?? 'U+0-10FFFF').split(',').flatMap((range) => { const [a, b] = range.trim().slice(2).split('-').map((code) => Number.parseInt(code, 16)); return [a!, b ?? a!]; });
    return [keep(file.split('/').at(-1)!, readFileSync(join(dirname(path), file))), cut(letters)];
  });

  const faces: Letters['faces'] = {};
  for (const [name, [path, styles]] of Object.entries(FACES)) {
    if (!found(`${path}/${styles['400']!}`)) { lacks.add(path); continue; }
    const face: Letters['faces'][string] = faces[name] = {};
    for (const [style, sheet] of Object.entries(styles)) face[style as Cut] = slices(find(`${path}/${sheet}`));
  }
  const at = relative(dirname(list), files).replaceAll('\\', '/');
  const letters: Letters = { at: at && `${at}/`, cuts: cuts.map((said) => said.split(',').map(Number)), engine: engine('typst.wasm.gz', ENGINE), painter: engine('typst-draws.wasm.gz', PAINTER), unpacker: keep('woff2.js', unpacker), faces };
  writeFileSync(list, JSON.stringify(letters));
  return { has: Object.keys(faces), lacks: [...lacks] };
}
