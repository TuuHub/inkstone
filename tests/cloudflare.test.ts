// Which version the button on Cloudflare brings, and that it can stand by itself there.

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// @ts-expect-error It runs by itself, without a build.
import { fitting } from '../cloudflare/get.js';
import its from '../cloudflare/wrangler.jsonc';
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
