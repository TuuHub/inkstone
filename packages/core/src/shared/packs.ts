// Many texts in one answer, for a browser that has none of them yet. Which
// pack a post is in follows from its id, so both sides know, and it stays there
// when others come and go.

import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';

/** A text as it stood at a revision. */
export interface Packed { body: string; rev: number; state: Uint8Array }

/** So many posts are in one of them, or half as many. */
const POSTS = 128;
export const packsFor = (posts: number): number => 2 ** Math.max(0, Math.ceil(Math.log2(posts / POSTS)));

/** Which of so many packs a post is in. */
export function packOf(post: string, packs: number): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < post.length; at += 1) hash = Math.imul(hash ^ post.charCodeAt(at), 0x01000193);
  // The last letters alone would decide otherwise, as there are always two times two times two of them.
  return ((hash ^ (hash >>> 15)) >>> 0) % packs;
}

export function writePack(texts: Packed[]): Uint8Array<ArrayBuffer> {
  const out = encoding.createEncoder();
  encoding.writeVarUint(out, texts.length);
  for (const { body, rev, state } of texts) {
    encoding.writeVarString(out, body);
    encoding.writeVarUint(out, rev);
    encoding.writeVarUint8Array(out, state);
  }
  return encoding.toUint8Array(out) as Uint8Array<ArrayBuffer>;
}

export function readPack(bytes: Uint8Array): Packed[] {
  const input = decoding.createDecoder(bytes);
  // Copies, or each of them would hold on to the whole.
  return Array.from({ length: decoding.readVarUint(input) }, () => ({ body: decoding.readVarString(input), rev: decoding.readVarUint(input), state: decoding.readVarUint8Array(input).slice() }));
}
