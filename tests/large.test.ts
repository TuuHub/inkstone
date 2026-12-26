// At the edge a row holds 8 MB. A database that refuses more stands in for it
// here: what goes out on a machine goes out there as well, and what will not
// fit is refused before any of it is done.

import { expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

import { createApp, NO_PAGES } from '#core/server/app.ts';
import type { Database } from '#core/server/db.ts';
import { Mistake } from '#core/server/mistake.ts';
import { Folder, openDatabase, readConfig } from '#core/server/machine.ts';
import { Out, PIECE } from '#core/server/out.ts';
import { write } from './fakes.ts';

const ROW = 8 * 1024 * 1024;

function atTheEdge(db: Database): Database {
  const fits = (given: unknown[]) => {
    const bytes = given.reduce<number>((sum, one) => sum + (typeof one === 'string' ? Buffer.byteLength(one) : one instanceof Uint8Array ? one.length : 8), 0);
    if (bytes > ROW) throw new Error('string or blob too big: SQLITE_TOOBIG');
  };
  return {
    most: ROW,
    query: <Row, Given extends unknown[]>(sql: string) => {
      const query = db.query<Row, Given>(sql);
      return { all: (...given: Given) => { fits(given); return query.all(...given); }, get: (...given: Given) => { fits(given); return query.get(...given); }, run: (...given: Given) => { fits(given); return query.run(...given); } };
    },
    transaction: (work) => db.transaction(work),
    exec: (sql) => db.exec(sql),
  };
}

function place() {
  const folder = mkdtempSync(join(tmpdir(), 'inkstone-large-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html>');
  const app = createApp(readConfig({ ORIGIN: 'https://write.example.com' }, folder), { db: atTheEdge(openDatabase(':memory:')), ground: new Folder(join(folder, 'media')), pages: NO_PAGES, room: ROW });
  const create = (record: string, set: Record<string, unknown>) => expect(app.store.apply({ id: crypto.randomUUID(), model: 'post', record, op: 'create', set, at: new Date().toISOString() })).not.toHaveProperty('refused');
  const say = (body: string, markdown: string) => app.store.write(body, app.texts.difference(app.store.doc(body), app.texts.piece(markdown))!, 'owner');
  return { app, create, say };
}

/** Paragraphs of letters of one, three and four bytes, so long in all. */
const long = (letters: number, word: string) => Array.from({ length: Math.ceil(letters / 1000) }, (_, index) => `${word} ${index} ${'雨 🌧 rain '.repeat(95)}`).join('\n\n');

test('a post too long for one row goes out, and is read as it was written', async () => {
  const { app, create, say } = place();
  create('post-long', { title: 'Long', slug: 'long', lang: 'en' });
  say('post-long', long(2_700_000, 'first'));
  expect(await app.releases.publish('post-long', 'owner')).toHaveProperty('release');
  const out = app.releases.publishedAs('long')!;
  expect(out.texts.en!.markdown).toContain('first 2699 ');
  expect(out.texts.en!.html.length + out.texts.en!.markdown.length).toBeGreaterThan(PIECE * 2);
  // Read anew, as by an object that has just woken up.
  const again = new Out(app.store.db, 'https://write.example.com');
  expect<unknown>({ ...again.whole('post-long'), former: [] }).toEqual(out);
  // What a version from before reads in its row is a post of this name, without its words.
  const row = app.store.db.query<{ content: string }, []>('SELECT content FROM published').get()!;
  expect(JSON.parse(row.content)).toMatchObject({ slug: 'long', texts: { en: { title: 'Long', html: '' } } });

  app.releases.unpublish('post-long', 'owner');
  expect(app.store.db.query('SELECT 1 FROM published_pieces').get()).toBeNull();
  // Taking that back gives readers the whole of it again, and leaves nothing beside.
  expect(app.releases.putBack('post-long', 'owner')).toHaveProperty('release');
  expect(app.releases.publishedAs('long')!.texts).toEqual(out.texts);
  expect(app.store.db.query('SELECT 1 FROM taken_pieces').get()).toBeNull();
  app.close();
}, 60_000);

test('a change too large to be put by is refused in words, and nothing is done', () => {
  const { app, create, say } = place();
  create('post-huge', { title: 'Huge', lang: 'en' });
  say('post-huge', 'Short.');
  const doc = app.store.doc('post-huge');
  const before = Y.encodeStateVector(doc);
  write(doc, 'x'.repeat(ROW));
  const rev = app.store.revOf('post-huge');
  expect(() => app.store.write('post-huge', Y.encodeStateAsUpdate(doc, before), 'owner')).toThrow(Mistake);
  expect(app.store.revOf('post-huge')).toBe(rev);
  app.close();
});

test('a text whose words are too many for a row is still searched', () => {
  const { app, create } = place();
  create('post-vast', { title: 'Vast', lang: 'en' });
  // In two changes, each of which fits.
  for (const last of ['needle', 'thread']) {
    const doc = app.store.doc('post-vast');
    const before = Y.encodeStateVector(doc);
    write(doc, `${'rain on the leaves '.repeat(250_000)}${last}`);
    app.store.write('post-vast', Y.encodeStateAsUpdate(doc, before), 'owner');
  }
  for (const word of ['eaves', 'needle', 'thread']) expect([...app.words.holding(word)]).toEqual(['post-vast']);
  app.close();
}, 60_000);
