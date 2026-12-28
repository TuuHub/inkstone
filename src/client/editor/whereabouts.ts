// Where a block is by now. Somebody else may write in it, before it and after it
// while it is in a hand or its menu is open, and each change makes other nodes of
// it. What stands for it in the text as everybody shares it stays the same.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { ySyncPluginKey } from '@tiptap/y-tiptap';

type Mapping = Map<unknown, ProseMirrorNode | ProseMirrorNode[]>;
const mappingOf = (state: EditorState) => (ySyncPluginKey.getState(state) as { binding?: { mapping: Mapping } } | undefined)?.binding?.mapping;

/** What it gives back says where the block that was at `pos` is, or nothing once it is gone. */
export function whereabouts(of: { state: EditorState }, pos: number): () => number | null {
  const node = of.state.doc.nodeAt(pos);
  let shared: unknown;
  if (node) for (const [type, one] of mappingOf(of.state) ?? []) if (one === node) { shared = type; break; }
  let last = pos;
  return () => {
    const { doc } = of.state;
    const now = shared ? mappingOf(of.state)?.get(shared) : node;
    if (!now) return null;
    if (last < doc.content.size && doc.nodeAt(last) === now) return last;
    let found: number | null = null;
    doc.descendants((one, at) => {
      if (one === now) found = at;
      return found === null && !one.inlineContent;
    });
    if (found !== null) last = found;
    return found;
  };
}
