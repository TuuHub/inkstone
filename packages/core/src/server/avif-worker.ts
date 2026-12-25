// Writes a picture as AVIF, in a thread of its own: that takes seconds, and nobody
// else may wait for it. Runs from a copy of this very file, wherever the server was
// built to, so it can import nothing. `avif.ts` says where the rest lies.

/** What takes part, by its address. */
export interface Tools { png: string; writer: string; engine: string }

interface Writer { encode(points: Uint8Array, width: number, height: number, options: object): Uint8Array | null }
/** As small as it gets while a page is not told apart from the WebP. Slower ones win little, faster ones lose a fifth. */
const OPTIONS = { quality: 60, qualityAlpha: -1, speed: 6, subsample: 1, bitDepth: 8, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, lossless: false };

/** The writer knows of no profiles. The one of the picture takes the place of the few numbers it says instead. */
function withProfile(avif: Uint8Array, profile: Uint8Array): Uint8Array {
  const from = Buffer.from(avif.buffer, avif.byteOffset, avif.byteLength);
  const box = Buffer.concat([Buffer.alloc(4), Buffer.from('colrprof'), profile]);
  box.writeUInt32BE(box.length, 0);
  let out = from;
  let grown = 0;
  /** Boxes in boxes, each with its length in front. */
  const visit = (at: number, end: number): void => {
    while (at < end) {
      const size = from.readUInt32BE(at);
      const type = from.toString('latin1', at + 4, at + 8);
      if (type === 'meta') visit(at + 12, at + size);
      else if (type === 'iprp' || type === 'ipco') visit(at + 8, at + size);
      else if (type === 'colr' && from.toString('latin1', at + 8, at + 12) === 'nclx' && !grown) {
        grown = box.length - size;
        out = Buffer.concat([from.subarray(0, at), box, from.subarray(at + size)]);
      }
      if (grown && ['meta', 'iprp', 'ipco'].includes(type)) out.writeUInt32BE(size + grown, at);
      at += size;
    }
  };
  visit(0, from.length);
  if (!grown) throw new Error('no place for the profile');
  // Where the picture itself begins is counted from the start of the file. The list of that stands before the profile.
  const list = out.indexOf('iloc', 0, 'latin1') + 4;
  if (out[list] !== 0 || out[list + 4] !== 0x44 || out[list + 5] !== 0) throw new Error('not an AVIF of ours');
  let at = list + 8;
  for (let left = out.readUInt16BE(list + 6); left > 0; left -= 1) {
    const parts = out.readUInt16BE(at + 4);
    at += 6;
    for (let part = 0; part < parts; part += 1, at += 8) out.writeUInt32BE(out.readUInt32BE(at) + grown, at);
  }
  return out;
}

let ready: Promise<{ png: typeof import('./png.ts'); writer: Writer }> | undefined;
async function start({ png, writer, engine }: Tools) {
  const make = (await import(writer) as { default(options: object): Promise<Writer> }).default;
  return { png: await import(png) as typeof import('./png.ts'), writer: await make({ noInitialRun: true, wasmBinary: await Bun.file(new URL(engine)).arrayBuffer() }) };
}

self.onmessage = async ({ data }: MessageEvent<{ tools: Tools; picture: Uint8Array }>) => {
  try {
    const { png, writer } = await (ready ??= start(data.tools));
    const { width, height, points, between } = png.openPng(data.picture);
    const profile = png.profileIn(between);
    const made = writer.encode(points, width, height, OPTIONS);
    if (!made) throw new Error('nothing came of it');
    self.postMessage({ made: profile ? withProfile(made, profile) : made });
  } catch (error) {
    self.postMessage({ trouble: error instanceof Error ? error.message : String(error) });
  }
};
