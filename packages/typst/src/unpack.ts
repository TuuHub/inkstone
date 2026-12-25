// A WOFF2 file as the font that is in it. A file of its own, which lies with the
// letters and comes with the first of them (`../unpacker.ts`).

// @ts-expect-error: it says nothing of its types.
import woff2 from 'wawoff2/build/decompress_binding.js';

// It may have started before this line is read, and then it says nothing more.
const ready = new Promise<void>((then) => { if (woff2.calledRun) then(); else woff2.onRuntimeInitialized = then; });

export async function unpack(packed: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  await ready;
  const font = woff2.decompress(packed) as Uint8Array<ArrayBuffer> | false;
  if (!font) throw new Error('Not a WOFF2 file');
  // The next one is unpacked into the same room.
  return font.slice();
}
