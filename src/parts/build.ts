// What lies beside the app for others to load.
//
//   bun run parts      into dist, after the app itself

import { join } from 'node:path';

import { buildParts } from '../../packages/widgets/parts/build.ts';

const root = join(import.meta.dir, '../..');

// The libraries a widget may use.
await buildParts(join(root, 'dist/parts'));

// What a site may load beside the widgets and the readings in its pages.
for (const name of ['widgets', 'speech']) {
  const host = await Bun.build({ entrypoints: [join(root, `src/client/${name}-anywhere.ts`)], target: 'browser', format: 'iife', minify: true });
  if (!host.success) throw new AggregateError(host.logs, `${name}.js`);
  await Bun.write(join(root, `dist/${name}.js`), host.outputs[0]!);
}
