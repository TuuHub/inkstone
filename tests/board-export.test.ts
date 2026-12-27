// A picture on a board goes out with everything else, although no text names it.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-board-export-'));
process.env.DATA_DIR ??= folder;

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { NEW_POST } = await import('#core/shared/model.ts');

const port = 4719;
const origin = `http://localhost:${port}`;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: origin }), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')) });
afterAll(() => { app.close(); void server.stop(true); });

test('the pictures on a board are in what is exported', async () => {
  // The smallest picture there is: one dot.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const kept = await app.files.keep(new Response(png, { headers: { 'content-type': 'image/png', 'content-length': String(png.length) } }));
  if ('error' in kept) throw new Error(kept.error);
  const board = await app.files.keepOwn('text/html', new TextEncoder().encode(`<script>window.__board={"board":1,"items":[{"id":"a","kind":"image","x":0,"y":0,"w":10,"h":10,"text":"${kept.url}"}]}</script>`));
  app.store.add('post', 'with-board', { ...NEW_POST, title: 'Board', slug: 'board', lang: 'en' });
  const doc = app.store.doc('with-board');
  app.store.write('with-board', app.texts.difference(doc, app.texts.fromMarkdown(`<iframe data-widget="${board}"></iframe>`, app.texts.read(doc)))!, 'owner');
  const out = await app.exports.entries([app.store.get('post', 'with-board')!], true, { settings: () => app.store.settings, tags: () => [] });
  expect(out.map(({ path }) => path).filter((path) => path.startsWith('media/'))).toHaveLength(2);
});
