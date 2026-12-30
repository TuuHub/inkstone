// Which version the button on Cloudflare brings, and that it can stand by itself there.

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// @ts-expect-error It runs by itself, without a build.
import { first, fitting, settled } from '../cloudflare/get.js';
import button from '../cloudflare/package.json';
import its from '../cloudflare/wrangler.jsonc';
import app from '../package.json';
import ours from '../wrangler.jsonc';
import { ELSEWHERE } from '#core/server/edge.ts';
import { typeOf } from '#core/server/files.ts';
import { isNewer } from '#core/shared/version.ts';

const trials = ['1.0.0-beta.4', '1.0.0-beta.10', '1.0.0-beta.9'];
const all = [...trials, '1.0.0', '1.2.10', '1.2.9', '1.10.0', '1.11.0-beta.1', '2.0.0'];

test('the newest one of those that were asked for', () => {
  expect(fitting(all, '1')).toEqual(['1.10.0', '1.2.10', '1.2.9', '1.0.0']);
  expect(fitting(all, '1.2')).toEqual(['1.2.10', '1.2.9']);
  expect(fitting(all, '1.2.9')).toEqual(['1.2.9']);
  expect(fitting(all, '3')).toEqual([]);
});

test('one on trial only by its name, or while there is no other', () => {
  expect(fitting(trials, '1')).toEqual(['1.0.0-beta.10', '1.0.0-beta.9', '1.0.0-beta.4']);
  expect(fitting(all, '1.0.0-beta.4')).toEqual(['1.0.0-beta.4']);
});

test('the order is the one the app has, also for one on trial without a number', () => {
  const some = ['1.0.0-beta', '1.0.0-beta.1', '1.0.0-beta.x', '1.0.0-1', '1.0.0-rc', '1.0.0-alpha.10', '1.0.0-alpha.9'];
  const sorted: string[] = fitting(some, '1');
  expect(sorted).toEqual(['1.0.0-rc', '1.0.0-beta.x', '1.0.0-beta.1', '1.0.0-beta', '1.0.0-alpha.10', '1.0.0-alpha.9', '1.0.0-1']);
  expect(fitting([...some].reverse(), '1')).toEqual(sorted);
  for (let at = 1; at < sorted.length; at += 1) expect(isNewer(sorted[at - 1]!, sorted[at]!)).toBe(true);
});

test('a newer one without its files is passed over, and said', async () => {
  const ask = async (address: string) => new Response(null, { status: address.includes('v1.1.0') ? 404 : 200 });
  expect(await first(['1.1.0', '1.0.0'], ask)).toMatchObject({ version: '1.0.0', passed: ['1.1.0'] });
  expect(await first(['1.0.0'], ask)).toMatchObject({ version: '1.0.0', passed: [] });
  expect(await first(['1.1.0'], ask)).toMatchObject({ version: null, passed: ['1.1.0'] });
});

/** As the folder `cloudflare` comes. */
const asItComes = () => structuredClone(its) as Record<string, unknown>;

test('what is yours stays where the version does not hang on it', () => {
  const release = { main: 'edge.js', compatibility_flags: ['nodejs_compat'], observability: { enabled: true }, durable_objects: ours.durable_objects };
  const plain = settled(asItComes(), release, '1');
  expect(plain.dropped).toEqual([]);
  expect(plain.config).toMatchObject({ main: 'edge.js', observability: { enabled: true }, vars: { INKSTONE_VERSION: '1' } });
  const other = { name: 'MINE', class_name: 'Mine', script_name: 'mine' };
  const { config, dropped } = settled({ ...asItComes(), observability: { enabled: false }, compatibility_flags: ['mine'], vars: { A: 'a' }, durable_objects: { bindings: [...ours.durable_objects.bindings, other] } }, release, '1.2');
  expect(config).toMatchObject({ observability: { enabled: false }, compatibility_flags: ['nodejs_compat'], vars: { A: 'a', INKSTONE_VERSION: '1.2' }, durable_objects: { bindings: [...ours.durable_objects.bindings, other] } });
  expect(dropped).toEqual(['compatibility_flags']);
  // One under the name the version binds is the version's.
  expect(settled({ durable_objects: { bindings: [{ name: 'INKSTONE', class_name: 'Other' }] } }, release, '1').dropped).toEqual(['durable_objects']);
});

test('it holds the same things under the same names as one from the source', () => {
  const { durable_objects, migrations, r2_buckets, compatibility_date } = ours;
  expect(its).toMatchObject({ durable_objects, migrations, r2_buckets, compatibility_date });
  // Nobody may be handed a key that everybody knows.
  expect(readFileSync(join(import.meta.dir, '../cloudflare/.dev.vars.example'), 'utf8')).toBe('LINK_KEY=\n');
});

test('a deploy from the source leaves alone what was set at Cloudflare', () => {
  expect(ours).toMatchObject({ keep_vars: true });
  expect(ours).not.toHaveProperty('vars');
});

test('it asks for its own pages as anybody would, and not past the network', () => {
  expect(ours.compatibility_flags).toContain('global_fetch_strictly_public');
});

test('every way to deploy takes the same wrangler', () => {
  const [, tried] = /'wrangler@([\d.]+)'/u.exec(readFileSync(join(import.meta.dir, '../src/parts/edge.ts'), 'utf8'))!;
  expect(app.scripts.deploy).toContain(`wrangler@${tried} deploy`);
  expect(button.dependencies.wrangler).toBe(`^${tried}`);
});

test('what never reaches the app says for itself what the app would', () => {
  const lines = readFileSync(join(import.meta.dir, '../public/_headers'), 'utf8').split('\n').map((line) => line.trim());
  expect(lines).toEqual(expect.arrayContaining(['/assets/*', 'Cache-Control: public, max-age=31536000, immutable', 'Access-Control-Allow-Origin: *', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer']));
});

test('what is missing comes to the app, which lets nobody keep that', () => {
  // A path after a "!" is only looked for among the files. So nothing stands there but what the app says is nowhere here either.
  const never = ours.assets.run_worker_first.filter((path: string) => path.startsWith('!')).map((path: string) => path.slice(1));
  expect(never.filter((glob: string) => !['', 'a', 'a/b.txt'].every((some) => ELSEWHERE.test(glob.replaceAll('*', some))))).toEqual([]);
  // And nothing that would be told to keep it.
  expect(never.filter((glob: string) => /^\/(?:assets|faces|parts|media|api|\*$)/u.test(glob))).toEqual([]);
  // One with a star at its front is about ours as well, so nothing that is kept, or made here, ends like that.
  expect(never.filter((glob: string) => glob.startsWith('/*') && !/^\/\*\.\w+$/u.test(glob))).toEqual([]);
  expect(never.filter((glob: string) => glob.startsWith('/*') && (typeOf('a'.repeat(32) + glob.slice(2)) || /\.(?:js|css|woff2?|svg|png|webp|html|json|xml|txt|md|db|jsx|zip|webmanifest)$/u.test(glob)))).toEqual([]);
  expect(ours.assets.run_worker_first.filter((path: string) => path === '/*' || path.startsWith('/assets'))).toEqual([]);
});

test('only the page itself wakes the Worker, as each time it does counts', () => {
  // All else that is built lies there for nothing. The page says what it says of a space, so it cannot.
  expect(ours.assets.run_worker_first.filter((path: string) => !path.startsWith('!'))).toEqual(['/index.html']);
});
