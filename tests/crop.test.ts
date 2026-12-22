import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { cutPng } from '../src/server/png.ts';
import { Files } from '../src/server/files.ts';
import { Folder, openDatabase } from '../src/server/machine.ts';
import { isWhole, largest, moved, pixelsOf, pulled, shapeOf, WHOLE, type Hold } from '../src/shared/crop.ts';
import { cutOf, cutThere, measuresAt, measuresIn } from '../src/shared/pictures.ts';

const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

test('a shape is read from what people write', () => {
  expect(shapeOf('16:9')).toBeCloseTo(16 / 9);
  expect(shapeOf(' 4 / 3 ')).toBeCloseTo(4 / 3);
  expect(shapeOf('1.5')).toBe(1.5);
  for (const wrong of ['', 'wide', '0:1', '1:0', '1:900', '-1:2']) expect(shapeOf(wrong)).toBeNull();
});

test('the largest part of a shape, near a point and never outside', () => {
  expect(largest(1, 2)).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
  expect(largest(1, 2, { x: 1, y: 0 })).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
  expect(largest(2, 1, { x: 0, y: 0.1 })).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
  expect(moved({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 1, -1)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
});

test('however it is pulled, it stays inside, keeps its shape, and the far side stays put', () => {
  const start = { x: 0.2, y: 0.3, w: 0.4, h: 0.3 };
  const least = { w: 0.05, h: 0.05 };
  const whole = 1.5;
  for (const hold of ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'] as Hold[]) {
    for (const [dx, dy] of [[2, 2], [-2, -2], [2, -2], [-2, 2], [0.07, 0.01], [-0.03, 0.09], [0, 0]] as const) {
      for (const shape of [null, 1, 2, 0.5]) {
        const from = shape ? { ...start, h: (start.w * whole) / shape > 0.6 ? 0.3 : (start.w * whole) / shape, ...((start.w * whole) / shape > 0.6 ? { w: (0.3 * shape) / whole } : {}) } : start;
        const part = pulled(from, hold, dx, dy, { shape, whole, least });
        for (const edge of [part.x, part.y]) expect(edge).toBeGreaterThan(-1e-9);
        expect(part.x + part.w).toBeLessThan(1 + 1e-9);
        expect(part.y + part.h).toBeLessThan(1 + 1e-9);
        expect(Math.min(part.w, part.h)).toBeGreaterThan(0.02);
        if (shape) near((part.w * whole) / part.h, shape);
        if (hold.includes('e')) near(part.x, from.x);
        if (hold.includes('w')) near(part.x + part.w, from.x + from.w);
        if (hold.includes('s')) near(part.y, from.y);
        if (hold.includes('n')) near(part.y + part.h, from.y + from.h);
      }
    }
  }
  expect(isWhole(WHOLE)).toBe(true);
});

test('whole pixels, never none and never outside', () => {
  expect(pixelsOf({ x: 0.999, y: 0, w: 0.001, h: 1 }, 10, 7)).toEqual({ x: 9, y: 0, w: 1, h: 7 });
  expect(pixelsOf({ x: 1 / 3, y: 1 / 3, w: 2 / 3, h: 2 / 3 }, 100, 50)).toEqual({ x: 33, y: 17, w: 67, h: 33 });
});

test('Unsplash cuts its own pictures, and gives them back whole', () => {
  const src = 'https://images.unsplash.com/photo-1?ixid=abc&w=1080&fit=max';
  const cut = cutThere(src, { x: 10, y: 20, w: 300, h: 200 })!;
  expect(cut).toContain('rect=10,20,300,200');
  expect(cut).toContain('ixid=abc');
  expect(cutOf(cut)).toEqual({ x: 10, y: 20, w: 300, h: 200 });
  expect(cutThere(cut, null)).toBe(src);
  expect(cutOf(src)).toBeNull();
  expect(cutThere('https://example.com/a.jpg', WHOLE)).toBeNull();
  expect(measuresAt(cut)).toBe('https://images.unsplash.com/photo-1?ixid=abc&fm=json');
  expect(measuresIn({ PixelWidth: 4000, PixelHeight: 3000, Orientation: 6 })).toEqual({ w: 3000, h: 4000 });
  expect(measuresIn({})).toBeNull();
});

// --- The pixels themselves ------------------------------------------------------------

const W = 64;
const H = 48;
const colour = (x: number, y: number) => [x * 4, y * 5, (x * y) % 256, 255 - (x + y)];
/** A picture in which every point says where it is. */
function picture(): Uint8Array<ArrayBuffer> {
  const rows = Buffer.alloc(H * (W * 4 + 1));
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) rows.set(colour(x, y), y * (W * 4 + 1) + 1 + x * 4);
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(Bun.hash.crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W, 0);
  head.writeUInt32BE(H, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', new Uint8Array())]));
}
/** Its points, read by cutting it down to one at a time. */
const pointAt = async (png: Uint8Array, x: number, y: number) => {
  const { inflateSync } = await import('node:zlib');
  const one = Buffer.from(cutPng(png, { x, y, w: 1, h: 1 }));
  const at = one.indexOf('IDAT', 0, 'latin1');
  return [...inflateSync(one.subarray(at + 4, at + 4 + one.readUInt32BE(at - 4)))].slice(1);
};

const folder = mkdtempSync(join(tmpdir(), 'crop-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

test('a part of a picture has the very points it had, whichever way the lines were written', async () => {
  // Bun chooses among the ways to write a line; ours writes only the plainest.
  const written = await new Bun.Image(picture()).png({ compressionLevel: 9 }).bytes();
  for (const png of [picture(), written]) {
    const part = cutPng(png, { x: 5, y: 7, w: 40, h: 30 });
    expect(await new Bun.Image(part).metadata()).toMatchObject({ width: 40, height: 30, format: 'png' });
    for (const [x, y] of [[0, 0], [39, 29], [17, 3], [2, 28]] as const) expect(await pointAt(part, x, y)).toEqual(colour(x + 5, y + 7));
  }
});

test('the server cuts a picture and keeps its kind; what is none is refused', async () => {
  const ground = new Folder(folder);
  const cut = (await ground.cut(picture(), (w, h) => { expect([w, h]).toEqual([W, H]); return { x: 10, y: 10, w: 20, h: 12 }; }))!;
  expect(cut).toMatchObject({ w: 20, h: 12 });
  const back = await new Bun.Image(await cut.picture.bytes()).png().bytes();
  expect(await pointAt(back, 4, 6)).toEqual(colour(14, 16));

  const photo = await new Bun.Image(picture()).jpeg({ quality: 90 }).bytes();
  const small = (await ground.cut(photo as Uint8Array<ArrayBuffer>, () => ({ x: 0, y: 0, w: 32, h: 32 })))!;
  expect(small.picture.headers.get('content-type')).toBe('image/jpeg');
  expect(await new Bun.Image(await small.picture.bytes()).metadata()).toMatchObject({ width: 32, height: 32, format: 'jpeg' });

  expect(await ground.cut(new TextEncoder().encode('not a picture at all'), () => WHOLE)).toBeNull();
});

test('a picture comes in smaller sizes, each made once, and one that moves stays as it is', async () => {
  const ground = new Folder(mkdtempSync(join(folder, 'small-')));
  let read = 0;
  const wide = await new Bun.Image(picture()).resize(1200, 600, { fit: 'fill' }).jpeg().bytes() as Uint8Array<ArrayBuffer>;
  const ask = (width: number, bytes = wide, name = 'a.jpg') => ground.small(name, width, () => { read += 1; return Promise.resolve(bytes); });
  const [one, two] = await Promise.all([ask(480), ask(480)]);
  expect(await new Bun.Image(await one!.bytes()).metadata()).toMatchObject({ width: 480, height: 240, format: 'webp' });
  expect([await two!.bytes(), read]).toEqual([await one!.bytes(), 1]);
  expect(await new Bun.Image(await (await ask(1320))!.bytes()).metadata()).toMatchObject({ width: 1200 });
  const moving = new Uint8Array(40);
  moving.set(new TextEncoder().encode('RIFF....WEBPVP8X'));
  moving[20] = 2;
  expect(await ask(480, moving, 'b.webp')).toBeNull();
  expect(await ask(480, new TextEncoder().encode('no picture'), 'c.png')).toBeNull();
  expect(ground.list()).toEqual([]);
});

test('readers are offered them, and only where there are any', async () => {
  const ground = new Folder(mkdtempSync(join(folder, 'offer-')));
  const origin = 'https://ink.example';
  const files = new Files(openDatabase(':memory:'), ground, null, origin);
  const wide = await new Bun.Image(picture()).resize(1200, 600, { fit: 'fill' }).png().bytes() as Uint8Array<ArrayBuffer>;
  const { url } = await files.keep(new Response(wide, { headers: { 'content-type': 'image/png' } })) as { url: string };
  const at = origin + url;
  const image = (src: string, width: number) => `<img src="${src}" alt="a &quot;b&quot;" class="kg-image" loading="lazy" width="${width}" height="600">`;
  const shown = files.outside({ html: `<p>${image(at, 1200)}</p>` }).html;
  expect(shown).toBe(`<p><img srcset="${at}?w=480 480w, ${at}?w=800 800w, ${at} 1200w" sizes="auto, 100vw" ${image(at, 1200).slice(5)}</p>`);
  expect(files.outside(shown)).toBe(shown);
  for (const same of [image(at, 500), image(`https://else.example${url}`, 1200), image(at.replace('.png', '.gif'), 1200), `![a](${at})`]) expect(files.outside(same)).toBe(same);
  const get = (query: string) => files.serve(url.split('/').at(-1)!, new Request(at + query));
  const small = await get('?w=480');
  expect([small.headers.get('content-type'), small.headers.get('content-length')]).toEqual(['image/webp', String((await small.clone().bytes()).length)]);
  for (const query of ['', '?w=481', '?w=x']) expect((await (await get(query)).bytes()).length).toBe(wide.length);

  // In a bucket that anybody can read from, this server is not asked.
  const lent = new Files(openDatabase(':memory:'), ground, { address: 'https://s3.example/b', region: 'auto', prefix: '', key: 'k', secret: 's', public: 'https://cdn.example' } as never, origin);
  (lent as unknown as { note: (name: string, size: number, place: string) => void }).note(url.split('/').at(-1)!, 1, (lent as unknown as { used: { id: string } }).used.id);
  expect(lent.outside(image(at, 1200))).toBe(image(`https://cdn.example/${url.split('/').at(-1)}`, 1200));
});
