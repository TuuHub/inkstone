// A text that several people write in at once, kept in a Yjs document: out of it
// and back in as the smallest change that makes the difference.

import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model';
import { updateYFragment, yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import { applyHunk, diff, splitHunk } from '../../tiptap/src/diff.ts';

export { findPlace, findWords, letters, makePlace, type Place, type Quoted, type Range } from './places.ts';

/** The name Tiptap's collaboration keeps the text under. */
const FIELD = 'default';
const MOST_STEPS = 60;

export const textIn = (doc: Y.Doc, field = FIELD): Y.XmlFragment => doc.getXmlFragment(field);

export function readShared(fragment: Y.XmlFragment, schema: Schema): ProseMirrorNode {
  return fragment.length ? yXmlFragmentToProseMirrorRootNode(fragment, schema) : schema.nodes.doc!.createAndFill()!;
}

/** The way from one text to another in small steps, so that each touches no more than it must. */
function way(was: ProseMirrorNode, node: ProseMirrorNode): ProseMirrorNode[] {
  try {
    let at = was;
    const stops = diff(was, node).reverse().flatMap((hunk) => splitHunk(was, hunk)).map((step) => (at = applyHunk(at, step)));
    return stops.length > MOST_STEPS ? [node] : [...stops, node];
  } catch {
    // Two blocks that only fit together.
    return [node];
  }
}

/** Makes the shared text say what `node` does. The change it took, or null when it already did. */
export function writeShared(fragment: Y.XmlFragment, node: ProseMirrorNode): Uint8Array | null {
  const doc = fragment.doc!;
  const before = Y.encodeStateVector(doc);
  const stops = way(readShared(fragment, node.type.schema), node);
  let changed = false;
  const mark = () => { changed = true; };
  doc.on('update', mark);
  doc.transact(() => { for (const stop of stops) updateYFragment(doc, fragment, stop, { mapping: new Map(), isOMark: new Map() } as never); });
  doc.off('update', mark);
  return changed ? Y.encodeStateAsUpdate(doc, before) : null;
}
