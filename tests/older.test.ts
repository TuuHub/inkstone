// A library an older version filled, opened by this one. All that was in it is
// still there, and nobody has to do anything for that. The libraries themselves
// lie in `older`, see make.ts there.

import { afterEach, expect, setSystemTime, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { readAll, type Said } from './older/read.ts';

const HERE = join(import.meta.dir, 'older');
const names = readdirSync(HERE).filter((file) => file.endsWith('.db.gz')).map((file) => file.slice(0, -'.db.gz'.length));
const unpack = (file: string) => Bun.gunzipSync(readFileSync(join(HERE, file)));

afterEach(() => { setSystemTime(); });

test.each(names)('all of the library of %s is there', async (name) => {
  const data = mkdtempSync(join(tmpdir(), 'inkstone-older-'));
  const path = join(data, 'inkstone.db');
  try {
    writeFileSync(path, unpack(`${name}.db.gz`));
    const before = JSON.parse(new TextDecoder().decode(unpack(`${name}.json.gz`))) as Said;
    // The day it was made, however long ago that is: what lies in the trash goes after a month, and posts wait for their hour.
    const made = Math.max(...Object.values(before.records).map(({ updatedAt }) => Date.parse(updatedAt) || 0));
    setSystemTime(new Date(made + 60_000));
    // Opened twice: what the first time turned into something newer is left alone by the second.
    for (const time of ['first', 'second']) {
      const db = openDatabase(path);
      const { app, server } = start(readConfig({ ORIGIN: 'http://localhost:4681' }, data), { db, port: 0 });
      try {
        const now = readAll(app, db, Y);
        for (const kind of ['records', 'texts', 'versions', 'published'] as const) {
          expect([time, kind, Object.keys(before[kind]).filter((id) => !(id in now[kind]))]).toEqual([time, kind, []]);
          // Fields may have come since. None of those there were is another.
          for (const [id, one] of Object.entries(before[kind])) expect({ id, ...now[kind][id] }).toMatchObject({ id, ...one, ...(kind === 'records' ? { updatedAt: expect.any(String) } : {}) });
        }
        expect(now.trash).toEqual(before.trash);

        // And it is of use: the owner, whom the demo has called by two names, comes in, readers find what was published, and links that were given out still lead somewhere.
        const at = `http://localhost:${server.port}`;
        const code = app.auth.makeLink().split('#')[1];
        const cookie = (await fetch(`${at}/api/login/link`, { method: 'POST', body: JSON.stringify({ code }), headers: { origin: 'http://localhost:4681' } })).headers.get('set-cookie')!.split(';')[0]!;
        expect(await (await fetch(`${at}/api/me`, { headers: { cookie } })).json()).toMatchObject({ in: true, owner: true, person: { name: expect.stringMatching(/^(?:阿檐|林妍)$/u) } });
        for (const { key } of app.store.list('post').flatMap(({ shared }) => shared ?? [])) expect([key, (await fetch(`${at}/api/note/${key}`)).status]).toEqual([key, 200]);
        for (const id of now.trash) {
          expect(app.store.restore(id, 'owner')).toBeTruthy();
          expect(app.store.get('post', id)).toBeTruthy();
          app.store.apply({ id: `change-${time}-${id}`, model: 'post', record: id, op: 'delete', set: {}, at: new Date().toISOString() }, 'owner');
        }
      } finally { await server.stop(true); db.close(); }
    }
  } finally { rmSync(data, { recursive: true, force: true }); }
}, 20_000);

test('there is an older library to try', () => { expect(names.length).toBeGreaterThan(1); });
