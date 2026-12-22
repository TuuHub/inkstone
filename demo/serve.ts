// The demo as a public site. In production it runs from a build of its own that
// lies in this folder too, so that it finds the posts beside it.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { configFrom } from '../src/server/config.ts';
import { DATA, pagesFrom } from '../src/server/machine.ts';
import { shared } from './share.ts';
import { onlyTo, Visitors } from './visitors.ts';

// Songs, and the names of models.
onlyTo(['itunes.apple.com', 'models.dev']);
const folder = join(DATA, 'visitors-demo');
mkdirSync(folder, { recursive: true });
// Nothing of the environment but where it stands: no keys, no buckets.
const { ORIGIN, PORT, ADDRESS_HEADER } = process.env;
const config = configFrom({}, { ORIGIN, PORT });
const visitors = await Visitors.start(folder, config, shared(pagesFrom(join(import.meta.dir, '../dist')), config.origin), { addressIn: ADDRESS_HEADER || null });
const server = visitors.serve(config.port);
setInterval(() => visitors.sweep(), 5 * 60_000);
console.log(`The demo is on ${config.origin} (port ${server.port}), with ${visitors.count} visitors`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void server.stop(true); visitors.stop(); process.exit(0); });
