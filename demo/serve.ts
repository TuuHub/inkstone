// The demo as a public site. In production it runs from a build of its own that
// lies in this folder too, so that it finds the posts beside it.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { configFrom, unsplashKey } from '#core/server/config.ts';
import { DATA, pagesFrom } from '#core/server/machine.ts';
import { REPORTS } from '#core/shared/version.ts';
import { Relay } from './relay.ts';
import { shared } from './share.ts';
import { elsewhere, onlyTo } from './elsewhere.ts';
import { Visitors } from './visitors.ts';
import { endWhenStuck } from './watch.ts';

const folder = join(DATA, 'visitors-demo');
mkdirSync(folder, { recursive: true });
// Nothing of the environment but where it stands: no buckets, and one key, which only the relay has.
const { ORIGIN, PORT, ADDRESS_HEADER } = process.env;
const key = unsplashKey(process.env);
// Whoever tries a preview of a change reports nothing from it, and is led to GitHub.
const config = configFrom({}, { ORIGIN, PORT, REPORTS: new URL(REPORTS).origin === ORIGIN ? '' : 'off' });
// Songs, films and podcasts, and where their short addresses lead, the names of models, what is behind a DOI, pictures, and what films are called.
let visitors: Visitors | null = null;
onlyTo(['itunes.apple.com', 'models.dev', 'doi.org', 'api.crossref.org', 'data.crosscite.org', 'api.unsplash.com', 'www.youtube.com', 'c.y.qq.com', 'c6.y.qq.com', '163cn.tv', 'b23.tv', 'v.douyin.com', 'vm.tiktok.com', 'vt.tiktok.com', 'xima.tv', 'link.deezer.com', 'www.xiaoyuzhoufm.com', '.bandcamp.com', 'spotify.link', 'on.soundcloud.com', REPORTS], elsewhere, async (address) => await visitors?.look(address) ?? null);
visitors = await Visitors.start(folder, config, shared(pagesFrom(join(import.meta.dir, '../dist')), config.origin), { addressIn: ADDRESS_HEADER || null }, Date.now, key ? new Relay(key) : null);
const server = visitors.serve(config.port);
setInterval(() => visitors.sweep(), 5 * 60_000);
setInterval(() => void visitors.keepTime(), 1000);
endWhenStuck();
console.log(`The demo is on ${config.origin} (port ${server.port}), with ${visitors.count} visitors`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void server.stop(true); visitors.stop(); process.exit(0); });
