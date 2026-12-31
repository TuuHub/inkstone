// A picture on its way in, and what readers get of it.

import { afterAll, expect, spyOn, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AvifWriter } from '#core/server/avif.ts';
import { Files, WIDTHS } from '#core/server/files.ts';
import { Folder, openDatabase } from '#core/server/machine.ts';
import { openPng, profileIn } from '#core/server/png.ts';

const folder = mkdtempSync(join(tmpdir(), 'avif-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const origin = 'https://ink.example';
const BROWSER = { accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5' };
let rooms = 0;
function room() {
  const at = join(folder, String(rooms += 1));
  const ground = new Folder(at);
  const files = new Files(openDatabase(':memory:'), ground, null, origin);
  const get = (url: string, headers: Record<string, string> = {}) => files.serve(new URL(url, origin).pathname.split('/').at(-1)!, new Request(new URL(url, origin), { headers }));
  /** Until it is there. */
  const got = async (url: string) => { for (;;) { const answer = await get(url, BROWSER); if (answer.headers.get('content-type') === 'image/avif') return answer; await Bun.sleep(20); } };
  return { at, files, get, got };
}
const keep = async (files: Files, bytes: Uint8Array, type = 'image/jpeg') => await files.keep(new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { 'content-type': type } })) as { url: string; type: string; size: number };
const photo = await Bun.file(join(import.meta.dir, '../demo/media/tomatoes.jpg')).bytes();
/** As a camera leaves it. */
const large = await new Bun.Image(photo).resize(3200).jpeg({ quality: 95 }).bytes();
const boxesOf = (avif: Uint8Array) => Buffer.from(avif).toString('latin1');

test('a photo comes in as a WebP that a page has a use for, and a small one as it is', async () => {
  const { files, get } = room();
  expect(large.length).toBeGreaterThan(800_000);
  const kept = await keep(files, large);
  expect(kept.type).toBe('image/webp');
  expect(kept.url).toEndWith('.webp');
  expect(kept.size).toBeLessThan(large.length * 0.8);
  const { width, height, format } = await new Bun.Image(await (await get(kept.url)).bytes()).metadata();
  expect([Math.max(width, height), format]).toEqual([2400, 'webp']);
  expect(files.heavy()).toEqual([]);
  // The same one again is the same file.
  expect(await keep(files, large)).toEqual(kept);
  expect(files.storage().files).toBe(1);

  // As Safari sends it, which writes no WebP.
  const sent = await new Bun.Image(photo).resize(1600).jpeg({ quality: 92 }).bytes();
  expect(sent.length).toBeGreaterThan(200_000);
  expect(sent.length).toBeLessThan(800_000);
  expect((await keep(files, sent)).type).toBe('image/webp');

  const small = await new Bun.Image(photo).resize(600).jpeg({ quality: 80 }).bytes();
  expect(await keep(files, small)).toMatchObject({ type: 'image/jpeg', size: small.length });
  // What only says that it is a picture is kept as it came.
  expect(await keep(files, new Uint8Array(900_000).fill(7))).toMatchObject({ type: 'image/jpeg', size: 900_000 });
});

test('whoever can open an AVIF gets one once it is made, and nobody waits for it', async () => {
  const { at, files, get, got } = room();
  const { url } = await keep(files, photo);
  const first = await get(`${url}?w=480`, BROWSER);
  expect([first.headers.get('content-type'), first.headers.get('cache-control'), first.headers.get('vary')]).toEqual(['image/webp', 'public, max-age=60', 'Accept']);
  const webp = await first.bytes();
  const finer = await got(`${url}?w=480`);
  // One that a cache gives to everybody would be broken for some.
  expect([finer.headers.get('cache-control'), finer.headers.get('vary')]).toEqual(['private, max-age=31536000, immutable', 'Accept']);
  const avif = await finer.bytes();
  expect(boxesOf(avif).slice(4, 12)).toBe('ftypavif');
  expect(Number(finer.headers.get('content-length'))).toBe(avif.length);
  expect(avif.length).toBeLessThan(webp.length);
  // A program that says nothing of it is given what there was.
  for (const headers of [undefined, { accept: '*/*' }, { accept: 'image/webp,*/*' }]) {
    const answer = await get(`${url}?w=480`, headers);
    expect([answer.headers.get('content-type'), answer.headers.get('cache-control'), answer.headers.get('vary')]).toEqual(['image/webp', 'public, max-age=31536000, immutable', 'Accept']);
    expect((await get(url, headers)).headers.get('content-type')).toBe('image/jpeg');
  }
  expect(files.storage().files).toBe(1);

  await files.drop([url.split('/').at(-1)!]);
  expect(readdirSync(join(at, '.small'))).toEqual([]);
});

test('a picture smaller than every size is written as AVIF only once', async () => {
  const { at, files, get } = room();
  const { url } = await keep(files, await new Bun.Image(photo).resize(300).jpeg().bytes());
  const name = url.split('/').at(-1)!;
  const all = ['whole', ...WIDTHS].map((size) => join(at, '.small', `${name}.${size}.avif`));
  const write = spyOn(AvifWriter.prototype, 'write');
  try {
    files.prepare(url);
    while (!all.every(existsSync)) await Bun.sleep(20);
    expect(write).toHaveBeenCalledTimes(1);
    const whole = await (await get(url, BROWSER)).bytes();
    expect(boxesOf(whole).slice(4, 12)).toBe('ftypavif');
    for (const width of WIDTHS) expect(await (await get(`${url}?w=${width}`, BROWSER)).bytes()).toEqual(whole);
  } finally { write.mockRestore(); }
});

test('all sizes are made ahead of a picture that just came in', async () => {
  const { at, files } = room();
  const { url } = await keep(files, await new Bun.Image(photo).resize(500).jpeg().bytes());
  files.prepare(url);
  const name = url.split('/').at(-1)!;
  const all = ['480.avif', '800.avif', '1320.avif', 'whole.avif'].map((end) => join(at, '.small', `${name}.${end}`));
  while (!all.every((path) => existsSync(path))) await Bun.sleep(20);
  // One that goes before its turn leaves nothing.
  const other = (await keep(files, await new Bun.Image(photo).resize(520).jpeg().bytes())).url;
  files.prepare(other);
  await Bun.sleep(1);
  await files.drop([other.split('/').at(-1)!]);
  const { url: last } = await keep(files, await new Bun.Image(photo).resize(300).jpeg().bytes());
  files.prepare(last);
  while (!existsSync(join(at, '.small', `${last.split('/').at(-1)}.whole.avif`))) await Bun.sleep(20);
  expect(readdirSync(join(at, '.small')).filter((one) => one.startsWith(other.split('/').at(-1)!) && one.endsWith('.avif'))).toEqual([]);
});

test('while the place it lies in does not answer nothing is decided, and a very long one stays as it is', async () => {
  const ground = new Folder(join(folder, 'long'));
  const ask = async (name: string, whole: () => Promise<Uint8Array<ArrayBuffer>>) => { for (;;) { const got = await ground.finer(name, null, whole); if (got !== 'later') return got; await Bun.sleep(5); } };
  let tries = 0;
  const small = await new Bun.Image(photo).resize(200).jpeg().bytes() as Uint8Array<ArrayBuffer>;
  expect(await ask('away.jpg', () => ((tries += 1) < 3 ? Promise.reject(new Error('away')) : Promise.resolve(small)))).toBeInstanceOf(Blob);
  const long = await new Bun.Image(photo).resize(2300, 2300, { fit: 'fill' }).jpeg().bytes() as Uint8Array<ArrayBuffer>;
  expect(await ask('long.jpg', () => Promise.resolve(long))).toBe('never');
});

test('what cannot be one is tried once and then given as it is for good', async () => {
  const { files, get } = room();
  const moving = new Uint8Array(40);
  moving.set(new TextEncoder().encode('RIFF....WEBPVP8X'));
  moving[20] = 2;
  for (const [bytes, type] of [[moving, 'image/webp'], [new TextEncoder().encode('no picture'), 'image/png']] as const) {
    const { url } = await keep(files, bytes, type);
    while ((await get(url, BROWSER)).headers.get('cache-control') === 'public, max-age=60') await Bun.sleep(5);
    const answer = await get(url, BROWSER);
    expect([answer.headers.get('content-type'), answer.headers.get('cache-control'), await answer.bytes()]).toEqual([type, 'public, max-age=31536000, immutable', await (await get(url)).bytes()]);
  }
  // A drawing is small as it is, and no kind of picture that this is about.
  const { url } = await keep(files, new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml');
  expect((await get(url, BROWSER)).headers.get('vary')).toBeNull();
});

test('the colours stay those of the photo, also of a phone that sees more of them', async () => {
  // Made with another profile than the usual one.
  const wide = await Bun.file(join(import.meta.dir, 'display-p3.jpg')).bytes();
  const png = await new Bun.Image(wide).png().bytes();
  const profile = profileIn(openPng(png).between)!;
  expect(profile.length).toBeGreaterThan(100);
  const avif = boxesOf(await new AvifWriter().write(png));
  const at = avif.indexOf('colrprof');
  expect(avif.slice(at + 8, at + 8 + profile.length)).toBe(Buffer.from(profile).toString('latin1'));
  expect(avif).not.toContain('colrnclx');
  // Where it says that the picture begins, it does.
  const list = avif.indexOf('iloc') + 4;
  const [begin, length] = [14, 18].map((more) => Buffer.from(avif, 'latin1').readUInt32BE(list + more)) as [number, number];
  expect([avif.slice(begin - 4, begin), begin + length]).toEqual(['mdat', avif.length]);
});
