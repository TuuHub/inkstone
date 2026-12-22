// Reads a zip in the browser. It has the tools for it but no door.

export async function unzip(blob: Blob): Promise<Map<string, Blob>> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  // The list of what is inside is at the end, before a comment of any length.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054B50) end -= 1;
  if (end < 0) throw new Error('not a zip');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = new Map<string, Blob>();
  for (let index = 0; index < count && view.getUint32(at, true) === 0x02014B50; index += 1) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const [name, extra, comment] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)];
    const start = view.getUint32(at + 42, true);
    const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)).normalize('NFC');
    at += 46 + name + extra + comment;
    if (path.endsWith('/') || /(?:^|\/)(?:__MACOSX\/|\.)/u.test(path) || (method !== 0 && method !== 8)) continue;
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    const packed = new Blob([bytes.subarray(from, from + size)]);
    files.set(path, method ? await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob() : packed);
  }
  return files;
}
