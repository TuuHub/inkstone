// A part of a PNG as a PNG, or its points. Only for those the server just made itself
// out of another picture: 8 bits for each of red, green, blue and see-through.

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

/** Its points line by line, and what it says of their colours. `lines`: how many from the top are wanted. */
export function openPng(png: Uint8Array, lines = Infinity): { width: number; height: number; points: Uint8Array<ArrayBuffer>; between: Map<string, Uint8Array> } {
  const all = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  const [width, height] = [all.readUInt32BE(16), Math.min(lines, all.readUInt32BE(20))];
  if (all[24] !== 8 || all[25] !== 6 || all[28] !== 0) throw new Error('not a PNG of ours');
  const packed: Uint8Array[] = [];
  /** The colours it is to be read by. */
  const between = new Map<string, Uint8Array>();
  for (let at = BEGIN; at < all.length;) {
    const size = all.readUInt32BE(at);
    const type = all.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') packed.push(all.subarray(at + 8, at + 8 + size));
    else if (['iCCP', 'sRGB', 'gAMA', 'cHRM'].includes(type)) between.set(type, all.subarray(at + 8, at + 8 + size));
    at += 12 + size;
  }
  const rows = inflateSync(Buffer.concat(packed));
  const line = width * EACH;
  const points = new Uint8Array(line * height);
  // Every line is written as what differs from the one above and the point before.
  let above = new Uint8Array(line);
  for (let y = 0; y < height; y += 1) {
    const filter = rows[y * (line + 1)]!;
    const now = points.subarray(y * line, (y + 1) * line);
    now.set(rows.subarray(y * (line + 1) + 1, (y + 1) * (line + 1)));
    for (let i = filter === 0 ? line : 0; i < line; i += 1) {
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
    above = now;
  }
  return { width, height, points, between };
}

/** `part` in pixels. */
export function cutPng(png: Uint8Array, part: Part): Uint8Array<ArrayBuffer> {
  const { width, points, between } = openPng(png, part.y + part.h);
  const [line, wide] = [width * EACH, part.w * EACH];
  const out = Buffer.alloc(part.h * (wide + 1));
  for (let y = 0; y < part.h; y += 1) {
    const from = (part.y + y) * line + part.x * EACH;
    out.set(points.subarray(from, from + wide), y * (wide + 1) + 1);
  }
  const all = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  const head = Buffer.from(all.subarray(16, 29));
  head.writeUInt32BE(part.w, 0);
  head.writeUInt32BE(part.h, 4);
  return new Uint8Array(Buffer.concat([all.subarray(0, BEGIN), chunk('IHDR', head), ...[...between].map(([type, data]) => chunk(type, data)), chunk('IDAT', deflateSync(out, { level: 1 })), chunk('IEND', new Uint8Array())]));
}

/** The profile that says which red is meant, as a photo of a phone has one. */
export function profileIn(between: Map<string, Uint8Array>): Uint8Array | null {
  const kept = between.get('iCCP');
  // Its name, a zero, a zero for how it is packed.
  return kept ? inflateSync(kept.subarray(kept.indexOf(0) + 2)) : null;
}
