// Puts into public/ what the film is made of. The pictures and letters are the
// repository's own, so that nothing lies here twice; a fine grain is made.

import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const here = import.meta.dir;
const into = join(here, 'public');
mkdirSync(into, { recursive: true });

const fonts = join(here, '../node_modules/@fontsource-variable');
for (const from of [
  join(here, '../demo/landing/hill-2400.webp'),
  ...['books.jpg', 'cabin.jpg', 'rings.jpg', 'tea.jpg'].map((name) => join(here, '../demo/media', name)),
  ...['normal', 'italic'].map((style) => join(fonts, `inter/files/inter-latin-opsz-${style}.woff2`)),
  ...['day', 'night'].map((name) => join(here, `../src/client/ui/stone/${name}-2048.avif`)),
]) copyFileSync(from, join(into, from.split('/').at(-1)!));

/** A picture of fine chance about the middle grey, the same each time. */
function grain(side: number): Uint8Array {
  let seed = 7;
  const next = () => { seed = (seed * 48_271) % 2_147_483_647; return seed / 2_147_483_647; };
  const rows = new Uint8Array((side + 1) * side);
  for (let y = 0; y < side; y += 1) {
    for (let x = 1; x <= side; x += 1) {
      const far = Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
      rows[y * (side + 1) + x] = Math.max(0, Math.min(255, 128 + Math.round(far * 26)));
    }
  }
  const part = (name: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0);
  head.writeUInt32BE(side, 4);
  head.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(rows)), part('IEND', new Uint8Array())]);
}

writeFileSync(join(into, 'grain.png'), grain(512));
