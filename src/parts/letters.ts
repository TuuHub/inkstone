// What lays a text out on pages, and the letters it does that with. Nothing of
// it is asked for before somebody looks at pages: Typst alone is 10 MB, packed.
//
//   bun run parts      into dist/assets, and dist/parts/letters.json says where

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { Letters, Slice } from '../client/paper/letters.ts';

const root = join(import.meta.dir, '../..');
const out = join(root, 'dist/assets');
mkdirSync(out, { recursive: true });
mkdirSync(join(root, 'dist/parts'), { recursive: true });

const hashed = (bytes: Uint8Array) => Bun.hash(bytes).toString(36);
/** What the app has for itself. Where a page shows the same letters, one file is enough. */
const there = new Map(readdirSync(out).filter((name) => name.endsWith('.woff2') && !name.startsWith('font-')).map((name) => [hashed(readFileSync(join(out, name))), name]));

/** Named by what is in it, so that it can be kept for good. The service worker keeps what is called `font-`. */
function keep(name: string, bytes: Uint8Array): string {
  const same = there.get(hashed(bytes));
  if (same) return same;
  const [stem, ending] = [name.slice(0, name.indexOf('.')), name.slice(name.indexOf('.'))];
  const called = `font-${stem}-${hashed(bytes).slice(0, 8)}${ending}`;
  writeFileSync(join(out, called), bytes);
  return called;
}

/** The faces are cut the same way, so what is in a slice is said once. */
const cuts: string[] = [];
const cut = (letters: number[]) => { const said = letters.join(); if (!cuts.includes(said)) cuts.push(said); return cuts.indexOf(said); };

/** Every slice a style sheet names, and the letters in it. */
function slices(sheet: string): Slice[] {
  const path = Bun.resolveSync(sheet, root);
  return [...readFileSync(path, 'utf8').matchAll(/@font-face\s*\{([^}]*)\}/gu)].map(([, face]) => {
    const file = face!.match(/url\(["']?([^"')]+\.woff2)["']?\)/u)![1]!;
    const letters = (face!.match(/unicode-range:\s*([^;]+)/u)?.[1] ?? 'U+0-10FFFF').split(',').flatMap((range) => { const [a, b] = range.trim().slice(2).split('-').map((code) => Number.parseInt(code, 16)); return [a!, b ?? a!]; });
    return [keep(file.split('/').at(-1)!, readFileSync(join(dirname(path), file))), cut(letters)];
  });
}

const packed = async (name: string, path: string) => keep(name, Bun.gzipSync(await Bun.file(Bun.resolveSync(path, root)).bytes(), { level: 9 }));
const upright = (name: string) => ({ '400': slices(`@fontsource/${name}/400.css`), '700': slices(`@fontsource/${name}/700.css`) });
const slanted = (name: string) => ({ ...upright(name), '400i': slices(`@fontsource/${name}/400-italic.css`), '700i': slices(`@fontsource/${name}/700-italic.css`) });

/** What unpacks a font writes two of its functions as text and fetches what it has in itself, which the page's rules forbid, and it hands itself over only outside a browser. */
const HERS: [was: string, is: string][] = [
  [String.raw`return new Function("body","return function "+name+"() {\n"+'    "use strict";'+"    return body.apply(this, arguments);\n"+"};\n")(body)`, 'return function(){return body.apply(this,arguments)}'],
  ['classType,cppInvokerFunc,cppTargetFunc){var argCount=', 'classType,cppInvokerFunc,cppTargetFunc){var file=argTypes[2];return function(given){var at=file.toWireType(null,given);var made=cppInvokerFunc(cppTargetFunc,at);file.destructorFunction(at);return argTypes[0].fromWireType(made)};var argCount='],
  ['function getBinaryPromise(){', 'function getBinaryPromise(){return Promise.resolve(getBinary(wasmBinaryFile));'],
];
const unpacker = await Bun.build({
  entrypoints: [join(root, 'src/client/paper/unpack.ts')], target: 'browser', format: 'esm', minify: true,
  plugins: [{ name: 'hers', setup: (build) => void build.onLoad({ filter: /decompress_binding\.js$/u }, async ({ path }) => {
    let code = await Bun.file(path).text();
    for (const [was, is] of HERS) {
      if (code.split(was).length !== 2) throw new Error(`Not in ${path}: ${was}`);
      code = code.replace(was, () => is);
    }
    return { contents: `${code}\nmodule.exports = Module;`, loader: 'js' };
  }) }],
});
if (!unpacker.success) throw new AggregateError(unpacker.logs, 'unpack.ts');

const letters: Letters = {
  cuts: [],
  engine: await packed('typst.wasm.gz', '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm'),
  painter: await packed('typst-draws.wasm.gz', '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm'),
  unpacker: keep('woff2.js', new Uint8Array(await unpacker.outputs[0]!.arrayBuffer())),
  faces: {
    Inter: slanted('inter'),
    'Source Serif 4': slanted('source-serif-4'),
    'Geist Mono': upright('geist-mono'),
    'Noto Sans SC': upright('noto-sans-sc'),
    'Noto Serif SC': upright('noto-serif-sc'),
    'LXGW WenKai': { '400': slices('lxgw-wenkai-webfont/lxgwwenkai-regular.css'), '700': slices('lxgw-wenkai-webfont/lxgwwenkai-bold.css') },
    'STIX Two Math': { '400': slices('@fontsource/stix-two-math/400.css') },
  },
};
letters.cuts = cuts.map((said) => said.split(',').map(Number));
writeFileSync(join(root, 'dist/parts/letters.json'), JSON.stringify(letters));
