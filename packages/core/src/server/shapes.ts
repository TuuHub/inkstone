// How wide a cover is for its height. A page that knows keeps the room for it,
// and nothing moves once the picture is there.

import { cutOf, cutThere, measuresAt, measuresIn } from '../shared/pictures.ts';
import { fetchOut } from './face.ts';
import { MEDIA_NAME, type Files } from './files.ts';
import { measure } from './sheets/measure.ts';

/** What a picture says of itself stands at its beginning. */
const BEGIN = 65_536;
/** Longer than that no page waits for somebody else's answer. */
const MOST_MS = 1000;
const MOST = 10_000;

interface Size { w: number; h: number }

/** Whether a camera held on its side took it, as the picture itself says. */
function isTurned(jpeg: Uint8Array): boolean {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  for (let from = 2; from + 4 < jpeg.length && jpeg[from] === 0xFF && jpeg[from + 1] !== 0xDA; from += 2 + view.getUint16(from + 2)) {
    const at = from + 10;
    if (jpeg[from + 1] !== 0xE1 || at + 8 > jpeg.length || view.getUint32(from + 4) !== 0x4578_6966) continue;
    const little = view.getUint16(at) === 0x4949;
    const list = at + view.getUint32(at + 4, little);
    if (list + 2 > jpeg.length) return false;
    for (let entry = list + 2, left = view.getUint16(list, little); left > 0 && entry + 12 <= jpeg.length; entry += 12, left -= 1) {
      if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little) > 4;
    }
    return false;
  }
  return false;
}

/** From the first bytes of a picture, as it is shown. Null for a drawing, and for what cannot be read. */
export function sizeIn(bytes: Uint8Array): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 4096)).toString('latin1');
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP' && bytes.length >= 30) {
    const kind = text.slice(12, 16);
    if (kind === 'VP8X') return { w: 1 + (view.getUint32(24, true) & 0xFF_FFFF), h: 1 + (view.getUint32(26, true) >>> 8) };
    if (kind === 'VP8L') { const said = view.getUint32(21, true); return { w: 1 + (said & 0x3FFF), h: 1 + ((said >>> 14) & 0x3FFF) }; }
    return kind === 'VP8 ' ? { w: view.getUint16(26, true) & 0x3FFF, h: view.getUint16(28, true) & 0x3FFF } : null;
  }
  if (/^ftypavi[fs]$/u.test(text.slice(4, 12))) {
    // It says so of each of its parts too. The whole is the largest.
    return [...text.matchAll(/ispe/gu)].filter(({ index }) => index + 16 <= bytes.length).map(({ index }) => ({ w: view.getUint32(index + 8), h: view.getUint32(index + 12) })).sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null;
  }
  const size = measure(bytes);
  return size && text.startsWith('\xFF\xD8') && isTurned(bytes) ? { w: size.h, h: size.w } : size;
}

export class Shapes {
  private known = new Map<string, number | null>();

  constructor(private files: Pick<Files, 'begins'>, private origin: string) {}

  /** Null while nobody knows, and for one that does not say. */
  async of(src: string): Promise<number | null> {
    if (!src) return null;
    const known = this.known.get(src);
    if (known !== undefined) return known;
    const size = await this.look(src).catch(() => null);
    const shape = size && size.w > 0 && size.h > 0 ? size.w / size.h : null;
    if (this.known.size >= MOST) this.known.clear();
    this.known.set(src, shape);
    return shape;
  }

  private async look(src: string): Promise<Size | null> {
    if (cutThere(src, null)) {
      const cut = cutOf(src);
      if (cut) return cut;
      const answer = await fetchOut(measuresAt(src), AbortSignal.timeout(MOST_MS), { Accept: 'application/json' });
      return answer?.response.ok ? measuresIn(await answer.response.json() as object) : null;
    }
    const name = src.startsWith(`${this.origin}/media/`) ? src.slice(this.origin.length + 7) : '';
    const bytes = MEDIA_NAME.test(name) ? await this.files.begins(name, BEGIN) : null;
    return bytes && sizeIn(bytes);
  }
}
