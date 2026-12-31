// Three pictures are waiting, each one green or grey. All are the same size.
// The writer stands in for AVIF by keeping the four bytes of the one pixel.
// Two equal pictures in a row take one turn. Nobody gets the other colour.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AvifWriter } from '#core/server/avif.ts';
import { Folder } from '#core/server/machine.ts';
import { openPng } from '#core/server/png.ts';
import { until } from '../fakes.ts';

const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const pictures = await Promise.all([0, 1].map((saturation) => new Bun.Image(dot).modulate({ saturation }).png().bytes()));
const wrong = new Set<string>();
const real = AvifWriter.prototype.write;
for (let sequence = 0; sequence < 8; sequence += 1) {
  const dir = mkdtempSync(join(tmpdir(), 'pictures-'));
  const folder = new Folder(dir);
  const given = [0, 1, 2].map((i) => pictures[(sequence >> i) & 1]!);
  const paths = given.map((_, i) => join(dir, '.small', `${i}.png.whole.avif`));
  let last: Uint8Array | undefined;
  AvifWriter.prototype.write = async (png) => {
    const { points } = openPng(png);
    if (last && !Buffer.compare(last, points)) wrong.add('written-twice');
    last = points;
    return points;
  };
  try {
    const ready = Promise.withResolvers<void>();
    for (const [i, picture] of given.entries()) await folder.finer(`${i}.png`, null, async () => { await ready.promise; return picture.slice(); });
    ready.resolve();
    await until(() => paths.every(existsSync), 'the three pictures');
    for (const [i, path] of paths.entries()) if (!readFileSync(path).equals(openPng(given[i]!).points)) wrong.add('wrong-picture');
  } finally { AvifWriter.prototype.write = real; rmSync(dir, { recursive: true, force: true }); }
}
console.log(`8 orders of pictures, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
