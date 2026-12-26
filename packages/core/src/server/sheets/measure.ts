/** How large a picture is, from the first of its bytes. Null for what Word does not show. */
export function measure(bytes: Uint8Array): { w: number; h: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length < 24) return null;
  if (at(1, 4) === 'PNG') return { w: view.getUint32(16), h: view.getUint32(20) };
  if (at(0, 3) === 'GIF') return { w: view.getUint16(6, true), h: view.getUint16(8, true) };
  if (view.getUint16(0) !== 0xFFD8) return null;
  for (let from = 2; from + 9 < bytes.length;) {
    if (bytes[from] !== 0xFF) return null;
    const mark = bytes[from + 1]!;
    if (mark >= 0xC0 && mark <= 0xCF && mark !== 0xC4 && mark !== 0xC8 && mark !== 0xCC) return { w: view.getUint16(from + 7), h: view.getUint16(from + 5) };
    from += 2 + view.getUint16(from + 2);
  }
  return null;
}
