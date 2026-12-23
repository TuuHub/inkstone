// A post on pages: that Typst takes what the server makes of it.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readFields } from '#core/shared/model.ts';
import { unzip } from '#import/zip.ts';
import { habitIn } from '../src/client/paper/habit.ts';
import { against, start } from '../packages/typst/tests/engine.ts';
import { Place } from './fakes.ts';

const root = join(import.meta.dir, '..');
const at = new Place();
beforeAll(async () => { await start(); await at.start(); }, 30_000);
afterAll(() => at.stop());

test('every kind of content in the demo is taken, and comes as a folder with its pictures', async () => {
  const words = readFileSync(join(root, 'demo/bench/one-of-everything.md'), 'utf8').replace(/^---[\s\S]*?\n---\n/u, '').replaceAll('../media/', 'http://localhost:9/media/');
  const { app } = at.up!;
  app.store.apply({ id: 'change-1', model: 'post', record: 'post-all', op: 'create', at: new Date().toISOString(), set: { title: 'All', lang: 'en' } }, 'owner');
  app.store.write('post-all', app.texts.difference(app.store.doc('post-all'), app.texts.piece(words))!, 'owner');
  const { main, pictures } = await app.sheets.typst(app.store.get('post', 'post-all')!, 'en');
  expect(against(main)).toEqual([]);
  for (const part of ['#footnote[', '#ref(<tbl:', '<eq:', '#task(done: true)', '#card(', 'table.header(', '#work(', '```ts', '#quote(', 'grid(columns:']) expect(main).toContain(part);
  expect(Object.values(pictures as Record<string, string>).some((src) => src.startsWith('data:image/svg+xml,'))).toBe(true);

  const answer = await fetch(`${at.origin}/api/export/post-all?as=typst`, { headers: { cookie: at.cookie } });
  expect(answer.headers.get('content-type')).toBe('application/zip');
  const files = await unzip(await answer.blob());
  const source = await files.get('main.typ')!.text();
  for (const [, name] of source.matchAll(/image\("([^"]+)"/gu)) expect([...files.keys()]).toContain(name!);
  // A page of the app asks here for what lies elsewhere, and only for what is in the text.
  const near = await (await fetch(`${at.origin}/api/pages/post-all`, { headers: { cookie: at.cookie } })).json() as { pictures: Record<string, string> };
  expect(Object.values(near.pictures).every((src) => /^(?:\/|data:)/u.test(src))).toBe(true);
  expect((await fetch(`${at.origin}/api/pages/post-all/picture?of=${encodeURIComponent('http://localhost:9/else')}`, { headers: { cookie: at.cookie } })).status).toBe(404);
  expect((await fetch(`${at.origin}/api/pages/post-all`)).status).toBe(401);
}, 30_000);

test('a widget the text names by its number has one on paper too', async () => {
  const { app } = at.up!;
  app.store.apply({ id: 'change-w', model: 'post', record: 'post-widget', op: 'create', at: new Date().toISOString(), set: { title: 'One', lang: 'en' } }, 'owner');
  app.store.write('post-widget', app.texts.difference(app.store.doc('post-widget'), app.texts.piece(`See [@fig:tide].\n\n:::widget {src="${at.origin}/widget/${'a'.repeat(32)}.html" title="The tide" label="fig:tide"}\nTwice a day\n:::`))!, 'owner');
  const { main } = await app.sheets.typst(app.store.get('post', 'post-widget')!, 'en');
  expect(main).toContain('caption: [Twice a day], kind: image) <fig:tide>');
  expect(against(main)).toEqual([]);
});

test('pages are set up with a post, and the next one begins the same way', () => {
  for (const good of [null, {}, { paper: 'b5' }]) expect(readFields('post', { sheet: good })).toHaveProperty('fields');
  for (const bad of [[], { paper: 'a1' }]) expect(readFields('post', { sheet: bad })).toEqual({ bad: 'sheet' });
  // But for what was about this one alone.
  expect(habitIn({ look: 'book', paper: 'a5', columns: 2, cover: true, header: 'Week 3' })).toEqual({ look: 'book', paper: 'a5' });
  expect([habitIn({ contents: true }), habitIn(null)]).toEqual([null, null]);
});
