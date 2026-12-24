// Makes one file of `src/unpack.ts`, for a page.
//
//   bun unpacker.ts      into dist/unpack.js

import { join } from 'node:path';

/** As it comes it writes two of its functions as text and fetches what it has in itself, which the rules of a page may forbid, and it hands itself over only outside a browser. */
const HERS: [was: string, is: string][] = [
  [String.raw`return new Function("body","return function "+name+"() {\n"+'    "use strict";'+"    return body.apply(this, arguments);\n"+"};\n")(body)`, 'return function(){return body.apply(this,arguments)}'],
  ['classType,cppInvokerFunc,cppTargetFunc){var argCount=', 'classType,cppInvokerFunc,cppTargetFunc){var file=argTypes[2];return function(given){var at=file.toWireType(null,given);var made=cppInvokerFunc(cppTargetFunc,at);file.destructorFunction(at);return argTypes[0].fromWireType(made)};var argCount='],
  ['function getBinaryPromise(){', 'function getBinaryPromise(){return Promise.resolve(getBinary(wasmBinaryFile));'],
];

export async function unpacker(): Promise<Uint8Array<ArrayBuffer>> {
  const { outputs: [file] } = await Bun.build({
    entrypoints: [join(import.meta.dir, 'src/unpack.ts')], target: 'browser', format: 'esm', minify: true,
    plugins: [{ name: 'hers', setup: (build) => void build.onLoad({ filter: /decompress_binding\.js$/u }, async ({ path }) => {
      let code = await Bun.file(path).text();
      for (const [was, is] of HERS) {
        if (code.split(was).length !== 2) throw new Error(`Not in ${path}: ${was}`);
        code = code.replace(was, () => is);
      }
      return { contents: `${code}\nmodule.exports = Module;`, loader: 'js' };
    }) }],
  });
  return new Uint8Array(await file!.arrayBuffer());
}

if (import.meta.main) await Bun.write(join(import.meta.dir, 'dist/unpack.js'), await unpacker());
