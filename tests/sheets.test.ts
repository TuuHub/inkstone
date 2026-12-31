// A post as a file to hand on: a Word document, and pages to print.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { unzip } from '#import/zip.ts';
import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { measure } from '#core/server/sheets/measure.ts';
import { PRINT } from '#core/server/sheets/print.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const port = 4792;
const origin = `http://localhost:${port}`;
const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin }, folder), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')) });
afterAll(() => void server.stop(true));
let cookie = '';

const opened = async (answer: Response) => new Map(await Promise.all([...await unzip(await answer.blob())].map(async ([path, blob]) => [path, await blob.text()] as const)));
const get = (path: string, as = cookie) => fetch(`${origin}${path}`, { headers: { cookie: as } });
const wordsOf = (xml: string) => xml.replace(/<\/w:p>/gu, '\n').replace(/<[^>]+>/gu, '').replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&amp;/gu, '&');

const PAPER = (picture: string) => `Rain is $m = \\rho V$, see [@eq:a] and [@ada].[^1] <3 & more.

## Above

- one
- two
  1. inside

| Layer | Cost |
| --- | --- |
| roof | 3 |

$$
E = mc^2
$$ {#eq:a}

![Sea](${picture} "At dusk")

\`\`\`js
const wet = 1 < 2;
\`\`\`

:::video {src="https://example.com/a.mp4"}
The tide
:::

\`\`\`bibtex references
@article{ada, title = {On Rain}, author = {Lovelace, Ada}, journal = {Weather}, year = 1843}
\`\`\`

:::center
## In the middle
:::

:::right
Ada,
in the rain
:::

[^1]: A small note.`;

beforeAll(async () => {
  cookie = (await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { origin }, body: JSON.stringify({ code: new URL(app.auth.makeLink()).hash.slice(1) }) })).headers.get('set-cookie')!.split(';')[0]!;
  // One dot, as PNG.
  const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const kept = await app.files.keep(new Response(dot, { headers: { 'Content-Type': 'image/png' } })) as { url: string };
  expect(kept.url).toStartWith('/media/');
  app.store.apply({ id: 'change-1', model: 'post', record: 'post-rain', op: 'create', at: new Date().toISOString(), set: { title: 'Rain: a study', slug: 'rain', lang: 'en', langs: ['zh'], 'title:zh': '雨' } }, 'owner');
  for (const [body, words] of [['post-rain', PAPER(`${origin}${kept.url}`)], ['post-rain:zh', '下雨了。']] as const) app.store.write(body, app.texts.difference(app.store.doc(body), app.texts.piece(words))!, 'owner');
});

test('a Word document has the parts of a text as its own', async () => {
  const answer = await get('/api/export/post-rain?as=word');
  expect(answer.status).toBe(200);
  expect(answer.headers.get('content-type')).toContain('wordprocessingml');
  expect(decodeURIComponent(answer.headers.get('content-disposition')!)).toContain('Rain a study.docx');
  const files = await opened(answer);
  const all = files.get('word/document.xml')!;
  const words = wordsOf(all);
  for (const said of ['Rain: a study', '<3 & more.', 'const wet = 1 < 2;', 'At dusk', 'On Rain', '(1)', 'The tide']) expect(words).toContain(said);
  expect(all).toMatch(/<w:pStyle w:val="Heading1"\/>(?:(?!<\/w:p>).)*Above/su);
  for (const [said, side] of [['In the middle', 'center'], ['in the rain', 'right']]) expect(all.match(/<w:p>.*?<\/w:p>/gsu)!.find((line) => line.includes(said!))).toContain(`<w:jc w:val="${side}"/>`);
  expect(all.match(/<m:oMath>/gu)!.length).toBeGreaterThanOrEqual(2);
  expect(all).toContain('<w:footnoteReference');
  expect(files.get('word/footnotes.xml')).toContain('A small note.');
  expect(all).toContain('<w:numPr>');
  expect(all).toContain('<w:tblHeader');
  expect(all).toContain('<w:drawing>');
  expect([...files.keys()].some((name) => /^word\/media\/.+\.png$/u.test(name))).toBe(true);
  expect(files.get('word/_rels/document.xml.rels')).toContain('https://example.com/a.mp4');
});

test('its pages are set up as somebody chose', async () => {
  const set = (sheet: object | null, numbering = '') => app.store.apply({ id: crypto.randomUUID(), model: 'post', record: 'post-rain', op: 'update', at: new Date().toISOString(), set: { sheet, numbering } }, 'owner');
  set({ paper: 'a5', margins: 'narrow', size: 12, columns: 2, contents: true, header: 'Lab | {title}', footer: '{page} / {pages}' }, 'sections');
  const files = await opened(await get('/api/export/post-rain?as=word'));
  const all = files.get('word/document.xml')!;
  expect(all).toContain('w:w="8391" w:h="11906"');
  expect(all).toContain('<w:cols w:space="360" w:num="2"');
  expect(all).toContain('TOC \\');
  expect(wordsOf(all)).toContain('\n1\u2002Above');
  const edges = [...files].filter(([path]) => /^word\/(?:header|footer)\d\.xml$/u.test(path)).map(([, xml]) => xml).join('');
  for (const said of ['Lab', 'Rain: a study', 'NUMPAGES']) expect(edges).toContain(said);
  const print = await (await get('/api/export/post-rain?as=pdf')).text();
  expect(print).toContain('@page{size:148mm 210mm;margin:17mm 15mm}');
  set(null);
  expect((await opened(await get('/api/export/post-rain?as=word'))).get('word/document.xml')).toContain('w:w="11906" w:h="16838"');
});

test('it is in the language that was asked for, and the letters fit it', async () => {
  const files = await opened(await get('/api/export/post-rain?as=word&lang=zh'));
  expect(wordsOf(files.get('word/document.xml')!)).toContain('下雨了。');
  expect(wordsOf(files.get('word/document.xml')!)).not.toContain('Above');
  expect(files.get('word/styles.xml')).toContain('w:eastAsia="Microsoft YaHei"');
});

test('pages to print ask for it, and nothing else in them runs', async () => {
  const answer = await get('/api/export/post-rain?as=pdf');
  const page = await answer.text();
  expect(answer.headers.get('content-type')).toContain('text/html');
  expect(answer.headers.get('content-security-policy')).toContain(createHash('sha256').update(PRINT).digest('base64'));
  expect(answer.headers.get('content-security-policy')).toContain("default-src 'none'");
  expect(page).toContain('<title>Rain: a study</title>');
  expect(page).toContain(`>${PRINT}</script>`);
  expect(page).toContain('<thead><tr>');
  expect(page).toContain('<math');
  expect(page).not.toContain('loading="lazy"');
  expect(page).not.toContain('<video');
  expect(page).toContain('href="https://example.com/a.mp4"');
});

test('only who may read a post gets it, or who was given the address', async () => {
  for (const as of ['word', 'pdf']) expect((await get(`/api/export/post-rain?as=${as}`, '')).status).toBe(401);
  expect((await get('/api/export/post-none?as=word')).status).toBe(404);
  for (const as of ['word', 'pdf'] as const) {
    const address = app.drafts.file('post-rain', 'zh', as);
    const answer = await fetch(address);
    expect(answer.status).toBe(200);
    if (as === 'pdf') expect(await answer.text()).toContain('下雨了。');
    expect((await fetch(address.replace(/draft\/[^/]+/u, 'draft/made-up'))).status).toBe(404);
  }
  expect((await get('/api/export/post-rain')).headers.get('content-type')).toContain('zip');
});

test('every draft of the same name leaves in a file of its own, in each language', async () => {
  const ids = ['letter-one', 'letter-two', 'letter-three', 'letter-four'];
  for (const id of ids) {
    const set = { title: id === 'letter-four' ? 'Cafe\u0301' : 'Café', lang: 'en', langs: ['fr'], 'title:fr': id };
    app.store.apply({ id: `change-${id}`, model: 'post', record: id, op: 'create', at: new Date().toISOString(), set }, 'owner');
  }
  const files = await opened(await get('/api/export'));
  const letters = [...files].filter(([name]) => name.startsWith('posts/Café'));
  expect(letters).toHaveLength(2 * ids.length);
  for (const id of ids) {
    expect(letters.some(([, text]) => text.includes(`id: "${id}"`))).toBe(true);
    expect(letters.some(([name, text]) => name.endsWith('.fr.md') && text.includes(`title: "${id}"`))).toBe(true);
  }
});

test('two titles cut in the middle of different letters still get separate files in the zip', async () => {
  const beginning = 'a'.repeat(59);
  for (const [id, sign] of [['letter-note', '🎵'], ['letter-clef', '𝄞']] as const) {
    app.store.apply({ id: `change-${id}`, model: 'post', record: id, op: 'create', at: new Date().toISOString(), set: { title: beginning + sign } }, 'owner');
  }
  const files = await opened(await get('/api/export'));
  const texts = [...files].filter(([name]) => name.startsWith(`posts/${beginning}`)).map(([, text]) => text);
  expect(texts).toHaveLength(2);
  expect(texts.some((text) => text.includes('🎵'))).toBe(true);
  expect(texts.some((text) => text.includes('𝄞'))).toBe(true);
});

test('a picture is measured by its first bytes', () => {
  expect(measure(Buffer.from('GIF89a\x02\x00\x03\x00'.padEnd(24, '\0'), 'latin1'))).toEqual({ w: 2, h: 3 });
  const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC0, 0, 11, 8, 0, 7, 0, 9]), Buffer.alloc(12)]);
  expect(measure(jpeg)).toEqual({ w: 9, h: 7 });
  expect(measure(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  expect(measure(new Uint8Array(3))).toBeNull();
});
