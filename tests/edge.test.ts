// What runs on Cloudflare is built there and nowhere here, so nobody would see
// that it cannot be. It has no disk, no programs beside it, and nothing of Bun's.

import { expect, test } from 'bun:test';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');

test('what goes to the edge asks for nothing that is only on a machine', async () => {
  const asked: string[] = [];
  let files = 0;
  const { success } = await Bun.build({
    entrypoints: [join(root, 'packages/core/src/server/edge.ts')], root, target: 'node', packages: 'external',
    // What nothing is used of falls away in here in the end. There it has to be found first.
    plugins: [{ name: 'asked', setup(build) {
      build.onLoad({ filter: /\/src\/.*\.tsx?$/u }, async ({ path }) => {
        files += 1;
        const text = await Bun.file(path).text();
        for (const one of new Bun.Transpiler({ loader: path.endsWith('x') ? 'tsx' : 'ts' }).scanImports(text)) if (/^bun(?::|$)|^node:(?:fs|child_process|worker_threads)/u.test(one.path)) asked.push(`${path.slice(root.length + 1)}: ${one.path}`);
        return { contents: text, loader: path.endsWith('x') ? 'tsx' : 'ts' };
      });
    } }],
  });
  expect([success, asked]).toEqual([true, []]);
  expect(files).toBeGreaterThan(50);
});
