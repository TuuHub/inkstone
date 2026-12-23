// The key for Unsplash that the owner enters in the app.

import * as sqlite from 'bun:sqlite';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { Backups } from '#core/server/backup.ts';
import { configFrom, unsplashKey } from '#core/server/config.ts';
import { Photos } from '#core/server/photos.ts';
import { lockWith } from '#core/server/lock.ts';
import type { PhotoKey, PhotosAnswer } from '#core/shared/outside.ts';
import { Place } from './fakes.ts';

const KEY = 'a-key-from-unsplash';
let there = true;
const unsplash = Bun.serve({ port: 0, fetch: (request) => (there ? request.headers.get('authorization') === `Client-ID ${KEY}` ? Response.json([]) : new Response(null, { status: 401 }) : new Response(null, { status: 503 })) });
const at = new Place();
at.env = { UNSPLASH_ADDRESS: unsplash.url.origin };
const ask = async <T = unknown>(method: string, path: string, body?: unknown, cookie = at.cookie) => {
  const answer = await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: answer.status, data: await answer.json() as T };
};
const search = async () => (await ask<PhotosAnswer>('GET', 'photos?q=')).data;
beforeAll(() => at.start());
afterAll(() => { at.stop(); void unsplash.stop(true); });

test('an installation uses the release key until the owner supplies one', () => {
  const env = { INKSTONE_UNSPLASH_DEFAULT_BASE64: btoa('release-key'), UNSPLASH_ACCESS_KEY: '', UNSPLASH_ACCESS_KEY_BASE64: '' };
  const config = configFrom({}, env);
  expect(new Photos(config).ready).toBe(true);
  expect(config.unsplash.key).toBe('release-key');
  expect(unsplashKey({ ...env, UNSPLASH_ADDRESS: unsplash.url.origin })).toBe('');
  expect(unsplashKey({ ...env, UNSPLASH_ACCESS_KEY: KEY })).toBe(KEY);
  expect(unsplashKey({ ...env, UNSPLASH_ACCESS_KEY_BASE64: btoa(KEY) })).toBe(KEY);
});

test('the server decodes a Base64 key only when the plain key is absent', async () => {
  const env = { UNSPLASH_ADDRESS: unsplash.url.origin, UNSPLASH_ACCESS_KEY_BASE64: btoa(KEY) };
  expect(await new Photos(configFrom({}, env)).search('')).toMatchObject({ ok: true });
  expect(unsplashKey({ ...env, UNSPLASH_ACCESS_KEY: ' plain ' })).toBe('plain');
  for (const value of ['!', btoa('two words'), btoa('bad\0key')]) {
    expect(unsplashKey({ UNSPLASH_ACCESS_KEY_BASE64: value })).toBe('');
  }
});

test('a key is tried, locked, used, and never said again', async () => {
  expect((await ask('GET', 'photos/key')).data).toEqual({ from: null, enters: true });
  expect(await search()).toEqual({ ok: false, reason: 'key' });
  expect(await ask<unknown>('PUT', 'photos/key', { key: 'wrong' })).toEqual({ status: 400, data: { error: 'refused' } });
  expect((await ask('PUT', 'photos/key', { key: 'two words' })).data).toEqual({ error: 'key' });
  expect((await ask('GET', 'photos/key')).data).toEqual({ from: null, enters: true });

  expect(await ask<PhotoKey>('PUT', 'photos/key', { key: ` ${KEY} ` })).toEqual({ status: 200, data: { from: 'app', enters: true } });
  expect(await search()).toMatchObject({ ok: true });

  // The database has it locked, and what opens it is for the server alone.
  const db = at.up!.app.store.db;
  const [{ key }] = db.query('SELECT key FROM locked_keys').all();
  expect(key).not.toContain(KEY);
  for (const end of ['', '-wal']) expect(readFileSync(at.file + end).includes(KEY)).toBe(false);
  expect(statSync(join(at.folder, 'lock.key')).mode & 0o777).toBe(0o600);
  const copy = new Backups(db, join(at.folder, 'backups')).run()!;
  expect(new sqlite.Database(copy, { readonly: true }).query('SELECT * FROM locked_keys').all()).toEqual([]);

  const { cookie } = await at.invite({ may: 'publish' });
  expect((await ask('GET', 'photos/key', undefined, cookie)).status).toBe(403);
  expect((await ask('PUT', 'photos/key', { key: KEY }, cookie)).status).toBe(403);
});

test('it is there after a start, and gone once deleted or without what opens it', async () => {
  at.stop();
  await at.start();
  expect(await search()).toMatchObject({ ok: true });
  expect((await ask('PUT', 'photos/key', { key: '' })).data).toEqual({ from: null, enters: true });
  expect(await search()).toEqual({ ok: false, reason: 'key' });

  // While Unsplash cannot say, it is taken on trust.
  there = false;
  expect((await ask('PUT', 'photos/key', { key: KEY })).data).toEqual({ from: 'app', enters: true });
  there = true;
  rmSync(join(at.folder, 'lock.key'));
  expect((await ask('GET', 'photos/key')).data).toEqual({ from: null, enters: true });
});

test('what was changed or locked with another does not open', () => {
  const [one, two] = [1, 2].map((fill) => lockWith(() => new Uint8Array(32).fill(fill)));
  const sealed = one!.seal(KEY);
  expect(one!.open(sealed)).toBe(KEY);
  expect(one!.seal(KEY)).not.toBe(sealed);
  expect(two!.open(sealed)).toBeNull();
  const bytes = Buffer.from(sealed, 'base64url');
  bytes[bytes.length - 1]! ^= 1;
  expect(one!.open(bytes.toString('base64url'))).toBeNull();
  expect(one!.open('')).toBeNull();
});
