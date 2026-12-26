// The texts of one post are found by their names, and by nothing that only
// looks like them: an `_` in an id stands for itself, a capital is another
// letter, and an id of any length will do at the edge, where LIKE takes no more
// than 50 bytes.

import { Database } from 'bun:sqlite';
import { expect, spyOn, test } from 'bun:test';
import * as Y from 'yjs';

import { openDatabase } from '#core/server/machine.ts';
import { Store, TEXTS_OF } from '#core/server/store.ts';
import { Texts } from '#core/server/text.ts';
import { AT_ONCE, Words } from '#core/server/words.ts';
import type { Op, Tx } from '#core/shared/protocol.ts';
import { write } from './fakes.ts';

type Any = Record<string, any>;
const letters = (...lines: string[]) => { const doc = new Y.Doc(); for (const line of lines) write(doc, line); return Y.encodeStateAsUpdate(doc); };

function library() {
  const clock = { now: Date.parse('2026-05-01T08:00:00Z') };
  const store = new Store(openDatabase(':memory:'), () => new Date(clock.now));
  const go = (op: Op, record: string, set: Any = {}) => {
    const tx: Tx = { id: crypto.randomUUID(), model: 'post', record, op, set, at: new Date(clock.now).toISOString() };
    const done = store.apply(tx);
    if ('refused' in done) throw new Error(done.refused);
  };
  /** One in English and German. */
  const both = (id: string) => {
    go('create', id, { title: 'Garden', lang: 'en', langs: ['de'] });
    store.write(id, letters('Rain.'), 'owner');
    store.write(`${id}:de`, letters('Regen.'), 'owner');
  };
  const bodies = () => store.db.query<{ body: string }, []>('SELECT body FROM bodies UNION SELECT body FROM body_updates').all().map(({ body }) => body).sort();
  return { clock, store, go, both, bodies };
}

test('an id made of _ takes nothing of other posts with it', () => {
  const { go, both, bodies } = library();
  const others = [crypto.randomUUID(), crypto.randomUUID()];
  others.forEach(both);
  const before = bodies();
  go('create', '_'.repeat(36));
  go('delete', '_'.repeat(36));
  expect(bodies()).toEqual(before);
});

test('an id that differs in capitals takes nothing of the other with it', () => {
  const { go, both, bodies } = library();
  both('abcdefgh');
  go('create', 'ABCDEFGH');
  go('delete', 'ABCDEFGH');
  expect(bodies()).toEqual(['abcdefgh', 'abcdefgh:de']);
});

test('the texts of a post are its own and those named after it, whatever letters its id has', () => {
  const db = new Database(':memory:');
  db.run('CREATE TABLE bodies (body TEXT PRIMARY KEY)');
  const ids = ['abcdef', 'ABCDEF', 'abc_ef', 'ab%def', 'abcdefg', 'abcde', '______', 'a-b-c-', 'z'.repeat(64)];
  const names = ids.flatMap((id) => [id, `${id}:de`, `${id}:pt-BR`, `${id}-`, `${id}0`, `${id};`, `x${id}`]);
  const insert = db.query('INSERT OR IGNORE INTO bodies VALUES (?)');
  for (const name of names) insert.run(name);
  for (const id of ids) {
    const found = db.query<{ body: string }, [string]>(`SELECT body FROM bodies WHERE ${TEXTS_OF}`).all(id).map(({ body }) => body).sort();
    expect(found).toEqual([...new Set(names.filter((name) => name === id || name.startsWith(`${id}:`)))].sort());
  }
});

test('the texts of a post are looked up in the index, not by going through all of them', () => {
  const { store } = library();
  for (const table of ['bodies', 'body_updates', 'versions', 'words', 'leads']) {
    const plan = store.db.query<{ detail: string }, [string]>(`EXPLAIN QUERY PLAN SELECT * FROM ${table} WHERE ${TEXTS_OF}`).all('abcdefgh').map(({ detail }) => detail);
    expect(plan.filter((step) => step.startsWith('SCAN'))).toEqual([]);
  }
});

test('nothing asks for a pattern made of what it is given, which the edge takes only so long', async () => {
  const asked: string[] = [];
  for await (const file of new Bun.Glob('**/*.ts').scan(`${import.meta.dir}/../packages/core/src/server`)) {
    const code = await Bun.file(`${import.meta.dir}/../packages/core/src/server/${file}`).text();
    for (const [found] of code.matchAll(/(?:LIKE|GLOB)\s+\?.*/gu)) asked.push(`${file}: ${found}`);
  }
  expect(asked).toEqual([]);
});

test('a search reads only so many changed texts, also where the clock stands still', () => {
  const { store, go } = library();
  const ids = Array.from({ length: AT_ONCE + 1 }, (_, index) => `post-${String(index).padStart(6, '0')}`);
  const words = new Words(store, new Texts([]), 'https://write.example.com');
  store.db.transaction(() => { for (const id of ids) { go('create', id); store.write(id, letters('old'), 'owner'); } })();
  expect(words.holding('old').size).toBe(ids.length);
  store.db.transaction(() => { for (const id of ids) store.write(id, letters('new'), 'owner'); })();
  const clock = spyOn(performance, 'now').mockReturnValue(0);
  try {
    expect(words.holding('new').size).toBe(AT_ONCE);
    // And the rest at the next.
    expect(words.holding('new').size).toBe(ids.length);
  } finally { clock.mockRestore(); }
}, 30_000);
