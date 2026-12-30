// Where a block is by now. Somebody else may write in it, before it and after it
// while it is in a hand or its menu is open, and each change makes other nodes of
// it. What stands for it in the text as everybody shares it stays the same.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';
import { ySyncPluginKey } from '@tiptap/y-tiptap';

type Mapping = Map<unknown, ProseMirrorNode | ProseMirrorNode[]>;
const mappingOf = (state: EditorState) => (ySyncPluginKey.getState(state) as { binding?: { mapping: Mapping } } | undefined)?.binding?.mapping;

/** What is said of it and of what is in it, words aside. */
function factsOf(node: ProseMirrorNode): Set<string> {
  const facts = new Set<string>();
  const add = ({ type, attrs }: ProseMirrorNode) => { for (const [name, value] of Object.entries(attrs)) if (value !== null) facts.add(`${type.name} ${name} ${JSON.stringify(value)}`); };
  add(node);
  node.descendants(add);
  return facts;
}
/** How much of the one is in the other: what is said of both, and the words from both ends. */
function alike(one: ProseMirrorNode, other: ProseMirrorNode): number {
  const facts = factsOf(other);
  const said = [...factsOf(one)].reduce((sum, fact) => sum + (facts.has(fact) ? fact.length : 0), 0);
  const [a, b] = [one.textContent, other.textContent];
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a[start] === b[start]) start++;
  let end = 0;
  while (end < most - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return said + start + end;
}

/** What it gives back says where the block that was at `pos` is, or nothing once it is gone or cannot be told from another. */
export function whereabouts(of: { state: EditorState }, pos: number): () => number | null {
  let node = of.state.doc.nodeAt(pos);
  let beside = of.state.doc.resolve(pos).parent.children;
  let shared: unknown;
  if (node) for (const [type, one] of mappingOf(of.state) ?? []) if (one === node) { shared = type; break; }
  let last = pos;
  return () => {
    const { doc } = of.state;
    const now = shared ? mappingOf(of.state)?.get(shared) : node;
    if (!node || !now || Array.isArray(now)) return null;
    let found: number | null = last < doc.content.size && doc.nodeAt(last) === now ? last : null;
    if (found === null) {
      doc.descendants((one, at) => {
        if (one === now) found = at;
        return found === null && !one.inlineContent;
      });
    }
    if (found === null) return null;
    const { children } = doc.resolve(found).parent;
    if (now !== node) {
      // Who writes in one and puts in or takes out another in a single step may leave what stood for the one to the other.
      const [was, kept] = [node, alike(node, now)];
      const [before, after] = [new Set(beside), new Set(children)];
      if (children.some((one) => one !== now && one.type === was.type && !before.has(one) && alike(was, one) >= kept)) return null;
      if (beside.some((one) => one !== was && one.type === was.type && !after.has(one) && alike(one, now) >= kept)) return null;
    }
    [node, beside, last] = [now, children, found];
    return found;
  };
}
