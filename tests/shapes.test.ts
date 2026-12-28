// How large a picture is, by its first bytes, and that a cover is shown whole.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Files } from '#core/server/files.ts';
import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { Shapes, sizeIn } from '#core/server/shapes.ts';

const folder = mkdtempSync(join(tmpdir(), 'shapes-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));
const origin = 'https://ink.example';
const photo = await Bun.file(join(import.meta.dir, '../demo/media/tomatoes.jpg')).bytes();
const small = () => new Bun.Image(photo).resize(300, 170, { fit: 'fill' });

/** Two pictures that take turns, of one colour each. */
function moving(w: number, h: number): Uint8Array<ArrayBuffer> {
  const size = [w & 255, w >> 8, h & 255, h >> 8];
  const one = [0x21, 0xF9, 4, 0, 10, 0, 0, 0, 0x2C, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
  return new Uint8Array([...Buffer.from('GIF89a'), ...size, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, ...one, ...one, 0x3B]);
}
/** With what a camera held on its side writes into it. */
const turned = (jpeg: Uint8Array): Uint8Array => new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, 0, 34, ...Buffer.from('Exif\0\0MM\0*'), 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, ...jpeg.subarray(2)]);

test('a picture says at its beginning how large it is', async () => {
  const size = { w: 300, h: 170 };
  const jpeg = await small().jpeg().bytes();
  expect(sizeIn(jpeg)).toEqual(size);
  expect(sizeIn(turned(jpeg))).toEqual({ w: 170, h: 300 });
  expect(sizeIn(await small().png().bytes())).toEqual(size);
  expect(sizeIn(await small().webp({ quality: 80 }).bytes())).toEqual(size);
  expect(sizeIn(await small().webp({ lossless: true }).bytes())).toEqual(size);
  expect(sizeIn(moving(1600, 840))).toEqual({ w: 1600, h: 840 });
  // As one that moves begins, or one with a profile.
  expect(sizeIn(new Uint8Array([...Buffer.from('RIFF\0\0\0\0WEBPVP8X'), 10, 0, 0, 0, 2, 0, 0, 0, 0x3F, 6, 0, 0x47, 3, 0]))).toEqual({ w: 1600, h: 840 });
  for (const other of ['', '<svg viewBox="0 0 3 2"/>', 'RIFF....WEBP', 'GIF8', '\xFF\xD8\xFF\xE1\xFF\xFFExif\0\0']) expect(sizeIn(Buffer.from(other, 'latin1'))).toBeNull();
});

test('it is known of what is kept here, asked for once, and never guessed', async () => {
  const files = new Files(openDatabase(':memory:'), new Folder(folder), null, origin);
  const kept = await files.keep(new Response(moving(1600, 840), { headers: { 'content-type': 'image/gif' } })) as { url: string; type: string };
  // One that moves is kept as it is, or it would stand still.
  expect(kept.type).toBe('image/gif');
  let asked = 0;
  const shapes = new Shapes({ begins: (name, most) => { asked += 1; return files.begins(name, most); } }, origin);
  for (let time = 0; time < 2; time += 1) expect(await shapes.of(origin + kept.url)).toBeCloseTo(1600 / 840);
  expect(asked).toBe(1);
  for (const other of ['', 'https://elsewhere.example/a.jpg', `${origin}/media/${'0'.repeat(32)}.png`, 'not an address']) expect(await shapes.of(other)).toBeNull();
  expect(await shapes.of('https://images.unsplash.com/photo-1?rect=0,0,900,1600')).toBeCloseTo(9 / 16);
});

test('a page for readers keeps the room for all of a cover', async () => {
  const port = 4830;
  const home = `http://localhost:${port}`;
  const place = mkdtempSync(join(folder, 'app-'));
  writeFileSync(join(place, 'index.html'), '<!doctype html><title>Inkstone</title>');
  const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: home }, place), { db: openDatabase(':memory:'), dist: place, ground: new Folder(join(place, 'media')) });
  try {
    const { url } = await app.files.keep(new Response(moving(1600, 840), { headers: { 'content-type': 'image/gif' } })) as { url: string };
    for (const [slug, shareImage] of [['whole', home + url], ['unsaid', 'https://pictures.example/a.svg']]) {
      app.store.apply({ id: `make-${slug}`, model: 'post', record: `post-${slug}`, op: 'create', at: new Date().toISOString(), set: { title: slug, slug, lang: 'en', shareImage } }, 'owner');
      app.store.write(`post-${slug}`, app.texts.difference(app.store.doc(`post-${slug}`), app.texts.piece('Words.'))!, 'owner');
      expect(await app.releases.publish(`post-${slug}`, 'owner')).toHaveProperty('release');
    }
    const cover = async (slug: string) => /<figure class="cover">(<img[^>]*>)/u.exec(await (await fetch(`${home}/read/${slug}`)).text())?.[1];
    expect(await cover('whole')).toBe(`<img style="--shape:1.9048" src="${home}${url}" alt="">`);
    expect(await cover('unsaid')).toBe('<img src="https://pictures.example/a.svg" alt="">');
  } finally {
    await server.stop(true);
  }
});
