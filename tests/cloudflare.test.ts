// Which version the button on Cloudflare brings, and that it can stand by itself there.

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// @ts-expect-error It runs by itself, without a build.
import { fitting } from '../cloudflare/get.js';
import button from '../cloudflare/package.json';
import its from '../cloudflare/wrangler.jsonc';
import app from '../package.json';
import ours from '../wrangler.jsonc';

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
  expect(lines).toEqual(expect.arrayContaining(['/assets/*', 'Cache-Control: public, max-age=31536000, immutable', 'X-Content-Type-Options: nosniff', 'Referrer-Policy: no-referrer']));
});

test('what is missing comes to the app, which lets nobody keep that', () => {
  // A path after a "!" is only looked for among the files.
  expect(ours.assets.run_worker_first.filter((path: string) => path.startsWith('!') || path === '/*' || path.startsWith('/assets'))).toEqual([]);
});
