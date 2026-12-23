// A WOFF2 file as the font that is in it. Built on its own and fetched with the
// letters (`src/parts/letters.ts`), since only pages have a use for it.

// @ts-expect-error: it says nothing of its types.
import woff2 from 'wawoff2/build/decompress_binding.js';

const ready = new Promise<void>((then) => { woff2.onRuntimeInitialized = then; });

export async function unpack(packed: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  await ready;
  const font = woff2.decompress(packed) as Uint8Array<ArrayBuffer> | false;
  if (!font) throw new Error('Not a WOFF2 file');
  // The next one is unpacked into the same room.
  return font.slice();
}
