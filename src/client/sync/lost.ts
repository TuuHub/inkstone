// What becomes of writing when two sides that were apart are brought together.
// Letters typed into one paragraph from both sides all survive. A paragraph
// that one side threw out, or turned into a heading, takes along whatever the
// other side was writing in it, without a word. These find that out.

import * as Y from 'yjs';

/** A run of things one browser put in, by its number for them. */
interface Run { client: number; clock: number; length: number }

const structsOf = (doc: Y.Doc): Map<number, (Y.Item | Y.GC)[]> => (doc.store as unknown as { clients: Map<number, (Y.Item | Y.GC)[]> }).clients;

/** What stands in `doc` that a side with this state vector has never seen. */
export function alive(doc: Y.Doc, vector: Uint8Array): Run[] {
  const seen = Y.decodeStateVector(vector);
  const runs: Run[] = [];
  for (const [client, structs] of structsOf(doc)) {
    const from = seen.get(client) ?? 0;
    for (const struct of structs) {
      const { clock } = struct.id;
      const end = clock + struct.length;
      if (end <= from || struct.deleted || !(struct instanceof Y.Item)) continue;
      const start = Math.max(clock, from);
      runs.push({ client, clock: start, length: end - start });
    }
  }
  return runs;
}

/** Whether `doc` has anything a side with this state vector lacks. */
export function ahead(doc: Y.Doc, vector: Uint8Array): boolean {
  const seen = Y.decodeStateVector(vector);
  return [...Y.decodeStateVector(Y.encodeStateVector(doc))].some(([client, clock]) => clock > (seen.get(client) ?? 0));
}

/** Whether something in `runs` is gone from `doc`. */
function hasLost(doc: Y.Doc, runs: Run[]): boolean {
  const all = structsOf(doc);
  return runs.some(({ client, clock, length }) =>
    (all.get(client) ?? []).some((struct) => struct.deleted && struct.id.clock < clock + length && struct.id.clock + struct.length > clock));
}

/**
 * Whether bringing the two together threw out something that one side had just
 * written: `mine`, or what came in `theirs` to a text that stood at `vector`.
 */
export function overruled(doc: Y.Doc, mine: Run[], theirs: Uint8Array, vector: Uint8Array): boolean {
  if (hasLost(doc, mine)) return true;
  const seen = Y.decodeStateVector(vector);
  const { structs, ds } = Y.decodeUpdate(theirs);
  const gone = ds.clients as Map<number, { clock: number; len: number }[]>;
  const theirRuns = structs.filter((struct) => struct instanceof Y.Item && !struct.deleted).flatMap((struct): Run[] => {
    const { client } = struct.id;
    let at = Math.max(struct.id.clock, seen.get(client) ?? 0);
    const end = struct.id.clock + struct.length;
    const runs: Run[] = [];
    // Leaves out what they had thrown out themselves.
    for (const { clock, len } of [...(gone.get(client) ?? [])].sort((a, b) => a.clock - b.clock)) {
      if (clock + len <= at || clock >= end) continue;
      if (clock > at) runs.push({ client, clock: at, length: clock - at });
      at = clock + len;
    }
    if (at < end) runs.push({ client, clock: at, length: end - at });
    return runs;
  });
  return hasLost(doc, theirRuns);
}
