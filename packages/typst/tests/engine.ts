// Typst itself, to say whether it takes something.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import init, { TypstCompilerBuilder, type TypstCompiler } from '@myriaddreamin/typst-ts-web-compiler';

import { unpack } from '../src/unpack.ts';

export const modules = join(import.meta.dir, '../../../node_modules');
export const bytesOf = (path: string) => new Uint8Array(readFileSync(join(modules, path)));
let typst: TypstCompiler;

export async function start(): Promise<void> {
  await init({ module_or_path: bytesOf('@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm') });
  const builder = new TypstCompilerBuilder();
  builder.set_dummy_access_model();
  for (const file of ['stix-two-math/files/stix-two-math-latin-400-normal.woff2', 'inter/files/inter-latin-400-normal.woff2']) await builder.add_raw_font(await unpack(bytesOf(`@fontsource/${file}`)));
  typst = await builder.build();
}

/** What Typst says against it. */
export function against(main: string): string[] {
  typst.reset_shadow();
  typst.add_source('/main.typ', main.replaceAll(/image\("[^"]+"/gu, 'image(bytes("<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'9\' height=\'9\'/>")'));
  const { result, diagnostics } = typst.compile('/main.typ', undefined, 'pdf', 2) as { result?: Uint8Array; diagnostics?: string[] };
  return result ? [] : diagnostics ?? ['nothing'];
}
