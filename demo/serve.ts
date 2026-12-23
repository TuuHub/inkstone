// The demo as a public site. In production it runs from a build of its own that
// lies in this folder too, so that it finds the posts beside it.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { configFrom } from '../src/server/config.ts';
import { DATA, pagesFrom } from '../src/server/machine.ts';
import { Relay } from './relay.ts';
import { shared } from './share.ts';
import { elsewhere, onlyTo } from './elsewhere.ts';
import { Visitors } from './visitors.ts';
import { endWhenStuck } from './watch.ts';

const folder = join(DATA, 'visitors-demo');
mkdirSync(folder, { recursive: true });
// Nothing of the environment but where it stands: no buckets, and one key, which only the relay has.
const { ORIGIN, PORT, ADDRESS_HEADER, UNSPLASH_ACCESS_KEY } = process.env;
const config = configFrom({}, { ORIGIN, PORT });
// Songs, the names of models, what is behind a DOI, and pictures.
let visitors: Visitors | null = null;
onlyTo(['itunes.apple.com', 'models.dev', 'doi.org', 'api.crossref.org', 'data.crosscite.org', 'api.unsplash.com'], elsewhere, async (address) => await visitors?.look(address) ?? null);
visitors = await Visitors.start(folder, config, shared(pagesFrom(join(import.meta.dir, '../dist')), config.origin), { addressIn: ADDRESS_HEADER || null }, Date.now, UNSPLASH_ACCESS_KEY?.trim() ? new Relay(UNSPLASH_ACCESS_KEY.trim()) : null);
const server = visitors.serve(config.port);
setInterval(() => visitors.sweep(), 5 * 60_000);
setInterval(() => void visitors.keepTime(), 1000);
endWhenStuck();
console.log(`The demo is on ${config.origin} (port ${server.port}), with ${visitors.count} visitors`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void server.stop(true); visitors.stop(); process.exit(0); });
