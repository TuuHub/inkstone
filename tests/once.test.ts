// What a key of a script's own stands for, past the one run of a server.
// That it counts once at the door is in scripts.test.ts.

import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Auth } from '#core/server/auth.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Once } from '#core/server/once.ts';
import type { Done } from '#core/server/tool.ts';

/** What was done, counted. */
function counted(said: Done | (() => never) = { value: 'made' }) {
  const all = { times: 0, run: async (): Promise<Done> => { all.times += 1; return typeof said === 'function' ? said() : said; } };
  return all;
}

test('what was done under a key is not done again after a restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'once-'));
  const path = join(folder, 'inkstone.db');
  const first = counted();
  const before = openDatabase(path);
  expect(await new Once(before).do('wren', 'a', 'create_post', { title: 'Rain' }, first.run)).toEqual({ value: 'made' });
  before.close();
  const db = openDatabase(path);
  const after = counted({ value: 'made again' });
  expect(await new Once(db).do('wren', 'a', 'create_post', { title: 'Rain' }, after.run)).toEqual({ value: 'made' });
  expect(await new Once(db).do('wren', 'a', 'create_post', { title: 'Sun' }, after.run)).toBe('other');
  expect([first.times, after.times]).toEqual([1, 0]);
  db.close();
  rmSync(folder, { recursive: true });
});

test('a key is free again when what it was for did not happen, or still waits for the owner', async () => {
  const db = openDatabase(':memory:');
  const once = new Once(db);
  const breaks = counted(() => { throw new Error('broke'); });
  await expect(once.do('wren', 'a', 'x', {}, breaks.run)).rejects.toThrow('broke');
  for (const not of [counted({ wrong: 'no', why: 'invalid' }), counted({ value: {}, waits: true })]) await once.do('wren', 'a', 'x', {}, not.run);
  const works = counted();
  expect(await once.do('wren', 'a', 'x', {}, works.run)).toEqual({ value: 'made' });
  expect(works.times).toBe(1);
  db.close();
});

test('a key is remembered for a day, and goes with its agent', async () => {
  const db = openDatabase(':memory:');
  const auth = new Auth(db, 'http://localhost');
  const { agent } = auth.addAgent('Wren', 'write')!;
  const once = new Once(db);
  const work = counted();
  const send = () => once.do(agent.id, 'a', 'x', {}, work.run);
  await send();
  const age = (hours: number) => db.query('UPDATE once SET at = at - ?').run(hours * 60 * 60_000);
  age(23);
  await send();
  expect(work.times).toBe(1);
  age(2);
  await send();
  expect(work.times).toBe(2);
  auth.removeAgent(agent.id);
  expect(db.query('SELECT * FROM once').all()).toEqual([]);
  db.close();
});
