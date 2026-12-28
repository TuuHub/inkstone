// What is hidden from readers, and the ways a sentence is not said, stay with
// those who write: by no way out of here does anybody else get a word of it.

import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { findPlace } from '#text/places.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-aside-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { NEW_POST } = await import('#core/shared/model.ts');
const { behindOf, marksOf } = await import('#core/shared/behind.ts');
const { READS, partsOf } = await import('#core/shared/speech.ts');

const port = 4704;
const origin = `http://localhost:${port}`;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: origin }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')) });
afterAll(() => { app.close(); void server.stop(true); });
const cookie = (await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { origin }, body: JSON.stringify({ code: new URL(app.auth.makeLink()).hash.slice(1) }) })).headers.get('set-cookie')!.split(';')[0]!;

const SECRET = /Tuesday|narrow|nowhere/u;
const TEXT = `It rained. <span hidden>Was it Tuesday? See [this](${origin}/p/nowhere).</span> The <span data-alternatives><span data-alternative hidden>narrow</span>long</span> street was empty.

<span hidden>Ask about the narrow one.</span>

Nobody came.`;
const SEEN = 'It rained. The long street was empty.\n\nNobody came.';

app.store.add('post', 'post-aside', { ...NEW_POST, title: 'Rain', slug: 'rain', lang: 'en' });
const doc = () => app.store.doc('post-aside');
app.store.write('post-aside', app.texts.difference(doc(), app.texts.fromMarkdown(TEXT, app.texts.read(doc())))!, 'owner');
const node = () => app.texts.read(doc());

test('both are kept in the text as they were written', () => {
  expect(app.texts.toMarkdown(node())).toBe(TEXT);
});

test('a post goes out without them, in every form of it', async () => {
  // The link that leads nowhere is hidden, so there is nothing wrong with the post.
  expect(await app.releases.publish('post-aside', 'owner')).toHaveProperty('release');
  const out = app.releases.out.whole('post-aside')!;
  expect(out.texts.en).toMatchObject({ markdown: SEEN, words: 9 });
  expect(out.texts.en!.html).toContain('The long street');
  expect(JSON.stringify(out)).not.toMatch(SECRET);
  expect(JSON.stringify(out)).not.toMatch(/data-alternatives|data-hidden|<span hidden/u);
});

test('a file of one post is for others, and one of everything is for oneself', async () => {
  const get = async (path: string) => { const answer = await fetch(`${origin}${path}`, { headers: { cookie } }); expect(answer.status).toBe(200); return answer; };
  const one = await (await get('/api/export/post-aside')).text();
  expect(one).toContain(SEEN);
  expect(one).not.toMatch(SECRET);
  const sheet = await (await get('/api/export/post-aside?as=typst')).text();
  expect(sheet).toContain('The long street');
  expect(sheet).not.toMatch(SECRET);
  const all = await app.exports.entries([app.store.get('post', 'post-aside')!], false, { settings: () => app.store.settings, tags: () => [] });
  expect(all.find(({ path }) => path.endsWith('rain.md'))!.bytes).toContain(TEXT);
  expect(all.find(({ path }) => path === 'inkstone.json')!.bytes).toMatch(SECRET);
});

test('they are not read out, and a translation does not wait for them', () => {
  const reads = Object.fromEntries(READS.map((name) => [name, true])) as Parameters<typeof partsOf>[2];
  expect(partsOf(node(), 'Rain', reads)).toEqual([{ block: -1, source: 'Rain' }, { block: 0, source: 'It rained. The long street was empty.' }, { block: 2, source: 'Nobody came.' }]);
  const made = marksOf('Rain', node());
  const other = (from: string, to: string) => app.texts.fromMarkdown(TEXT.replace(from, to));
  expect(behindOf(made, 'Rain', other('Tuesday', 'Friday'))).toBeNull();
  expect(behindOf(made, 'Rain', other('Nobody', 'Somebody'))).toMatchObject({ changed: [2] });
});

test('a guest gets the text without them, and a comment lands on the words it is about', async () => {
  app.store.add('space', 'space-drawer', { name: 'Drawer', icon: '', kind: 'notes', order: 9, address: '', translation: '' });
  app.store.add('post', 'note-aside', { ...NEW_POST, title: 'Rain', space: 'space-drawer', lang: 'en' });
  const own = app.store.doc('note-aside');
  app.store.write('note-aside', app.texts.difference(own, app.texts.fromMarkdown(TEXT, app.texts.read(own)))!, 'owner');
  const { shared: { key } } = await (await fetch(`${origin}/api/posts/note-aside/share`, { method: 'POST', headers: { origin, cookie }, body: JSON.stringify({ open: true, remarks: true }) })).json() as { shared: { key: string } };
  const read = async () => await (await fetch(`${origin}/api/note/${key}`)).json() as { text: object; remarks: { at: { from: number; to: number }; quote: string }[] };
  const { text } = await read();
  expect(JSON.stringify(text)).not.toMatch(SECRET);
  const seen = app.texts.fromJSON(text);
  expect(app.texts.toMarkdown(seen)).toBe(SEEN);

  const quote = 'street was empty';
  const from = 1 + seen.firstChild!.textContent.indexOf(quote);
  const at = { from, to: from + quote.length };
  expect((await fetch(`${origin}/api/note/${key}/remarks`, { method: 'POST', headers: { origin }, body: JSON.stringify({ id: crypto.randomUUID(), name: 'Mia', text: 'Which one?', quote, at }) })).ok).toBe(true);
  expect((await read()).remarks).toMatchObject([{ at, quote }]);
  // Whoever writes has it on the same words.
  const { from: start, to: end } = findPlace(app.texts.fragment(app.store.doc('note-aside')), app.texts.read(app.store.doc('note-aside')), app.store.list('remark')[0]!)!;
  expect(app.texts.read(app.store.doc('note-aside')).textBetween(start, end)).toBe(quote);
});
