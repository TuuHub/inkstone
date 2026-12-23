// A part of a PNG as a PNG. Only for those the server just made itself out of
// another picture: 8 bits for each of red, green, blue and see-through.

import { deflateSync, inflateSync } from 'node:zlib';

import type { Part } from '../shared/crop.ts';

const BEGIN = 8;
const EACH = 4;

const crcs = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i += 1) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (bytes: Uint8Array) => { let sum = 0xffffffff; for (const byte of bytes) sum = crcs[(sum ^ byte) & 255]! ^ (sum >>> 8); return (sum ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Uint8Array): Buffer {
  const whole = Buffer.alloc(12 + data.length);
  whole.writeUInt32BE(data.length, 0);
  whole.write(type, 4, 'latin1');
  whole.set(data, 8);
  whole.writeUInt32BE(crc(whole.subarray(4, 8 + data.length)), 8 + data.length);
  return whole;
}

/** `part` in pixels. */
export function cutPng(png: Uint8Array, part: Part): Uint8Array<ArrayBuffer> {
  const all = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  const width = all.readUInt32BE(16);
  if (all[24] !== 8 || all[25] !== 6 || all[28] !== 0) throw new Error('not a PNG of ours');
  const packed: Uint8Array[] = [];
  /** Among them the colours it is to be read by. */
  const between: Uint8Array[] = [];
  for (let at = BEGIN; at < all.length;) {
    const size = all.readUInt32BE(at);
    const type = all.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') packed.push(all.subarray(at + 8, at + 8 + size));
    else if (['iCCP', 'sRGB', 'gAMA', 'cHRM'].includes(type)) between.push(all.subarray(at, at + 12 + size));
    at += 12 + size;
  }
  const rows = inflateSync(Buffer.concat(packed));
  const line = width * EACH;
  // Every line is written as what differs from the one above and the point before.
  let above = new Uint8Array(line);
  const out = Buffer.alloc(part.h * (part.w * EACH + 1));
  for (let y = 0; y < part.y + part.h; y += 1) {
    const filter = rows[y * (line + 1)]!;
    const now = new Uint8Array(rows.buffer, rows.byteOffset + y * (line + 1) + 1, line);
    for (let i = filter === 2 ? 0 : filter === 0 ? line : 0; i < line; i += 1) {
      const a = i >= EACH ? now[i - EACH]! : 0;
      const b = above[i]!;
      if (filter === 1) now[i]! += a;
      else if (filter === 2) now[i]! += b;
      else if (filter === 3) now[i]! += (a + b) >> 1;
      else {
        const c = i >= EACH ? above[i - EACH]! : 0;
        const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
        now[i]! += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    if (y >= part.y) out.set(now.subarray(part.x * EACH, (part.x + part.w) * EACH), (y - part.y) * (part.w * EACH + 1) + 1);
    above = now;
  }
  const head = Buffer.from(all.subarray(16, 29));
  head.writeUInt32BE(part.w, 0);
  head.writeUInt32BE(part.h, 4);
  return new Uint8Array(Buffer.concat([all.subarray(0, BEGIN), chunk('IHDR', head), ...between, chunk('IDAT', deflateSync(out, { level: 1 })), chunk('IEND', new Uint8Array())]));
}
