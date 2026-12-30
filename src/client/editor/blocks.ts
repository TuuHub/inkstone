// Whole-block edits: putting a block where the caret is, and moving the block
// the caret is in.

import type { Command } from '@tiptap/core';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, TextSelection, type Selection } from '@tiptap/pm/state';

import { LINED } from '#text/cards.ts';
import { PAYWALL } from '#text/paywall.ts';

/** What a block at the caret takes the place of: an empty line, or nothing under the current one. */
export function spotFor({ $from, to: end }: Selection): { from: number; to: number } {
  const block = $from.depth > 0 ? $from.node($from.depth) : null;
  // A table holds lines, not blocks: whatever is put in one goes under it.
  let table = 0;
  for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type.name === 'table') table = depth;
  // A picture without a caption is not an empty line.
  const blank = !table && Boolean(block?.isTextblock && block.content.size === 0 && !LINED.has(block.type.name));
  const from = table ? $from.after(table) : $from.depth > 0 ? (blank ? $from.before() : $from.after()) : end;
  return { from, to: blank ? $from.after() : from };
}

/**
 * Puts `node` at the caret: in place of an empty line, otherwise under the
 * current one. A node that can be selected ends up selected, so a block that
 * asks for something (a song) opens straight into asking.
 */
export function insertBlock(node: ProseMirrorNode): Command {
  return ({ tr, dispatch }) => {
    const { from, to } = spotFor(tr.selection);
    if (!dispatch) return true;

    tr.replaceRangeWith(from, to, node);
    let at: number | null = null;
    const start = Math.max(0, from - 2);
    const end = Math.min(tr.doc.content.size, from + node.nodeSize + 2);
    tr.doc.nodesBetween(start, end, (candidate, pos) => {
      // The neighbour may be the very same.
      if (candidate.eq(node) && (at === null || Math.abs(pos - from) < Math.abs(at - from))) at = pos;
      return true;
    });
    if (at !== null) {
      const after = at + node.nodeSize;
      // Somewhere to go on writing, also when the block is the last thing.
      if (after >= tr.doc.content.size) {
        const paragraph = tr.doc.type.schema.nodes.paragraph?.create();
        if (paragraph) tr.insert(after, paragraph);
      }
      tr.setSelection(node.isAtom
        ? NodeSelection.create(tr.doc, at)
        : TextSelection.near(tr.doc.resolve(at + 1)));
    }
    tr.scrollIntoView();
    return true;
  };
}

/** Puts it under the line with the caret, never inside another block, and takes away the one there was: a text stops only once. */
export const insertPaywall: Command = ({ tr, dispatch }) => {
  const { nodes } = tr.doc.type.schema;
  const { $from } = tr.selection;
  const { from, to } = $from.depth > 1 ? { from: $from.after(1), to: $from.after(1) } : spotFor(tr.selection);
  if (!dispatch) return true;
  const old: number[] = [];
  tr.doc.descendants(({ type }, pos) => { if (type.name === PAYWALL) old.push(pos); });
  tr.replaceWith(from, to, nodes[PAYWALL]!.create());
  const steps = tr.steps.length;
  for (const pos of old.toReversed()) { const at = tr.mapping.map(pos, 1); if (tr.doc.nodeAt(at)?.type.name === PAYWALL && tr.doc.childCount > 1) tr.delete(at, at + 1); }
  const after = tr.mapping.slice(steps).map(from) + 1;
  // Somewhere to go on writing.
  if (!tr.doc.nodeAt(after)?.isTextblock) tr.insert(after, nodes.paragraph!.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1), 1)).scrollIntoView();
  return true;
};

export const HOLDERS = new Set(['doc', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'toggle']);

/** The same once more. One that is there twice could not be told from the other, and neither could what is in it. */
export const twinOf = (node: ProseMirrorNode): ProseMirrorNode => ProseMirrorNode.fromJSON(node.type.schema, node.toJSON());

/** Swaps the selected block (or list item) with its neighbour, caret and all. */
export function moveBlock(direction: -1 | 1): Command {
  return ({ tr, dispatch }) => {
    const { $from, $to } = tr.selection;
    for (let depth = $from.sharedDepth($to.pos); depth >= 0; depth -= 1) {
      const parent = $from.node(depth);
      // The only line of a quote or list has nowhere to go inside it: move the whole.
      if (!HOLDERS.has(parent.type.name) || (depth > 0 && parent.childCount === 1)) continue;

      const first = $from.index(depth);
      const last = $to.indexAfter(depth);
      const neighbour = direction < 0
        ? (first > 0 ? parent.child(first - 1) : null)
        : (last < parent.childCount ? parent.child(last) : null);
      if (!neighbour) return false;
      // The empty line kept under the last block is not a block to trade places with.
      if (direction > 0 && depth === 0 && last === parent.childCount - 1
        && neighbour.isTextblock && neighbour.content.size === 0) return false;
      if (!dispatch) return true;

      const start = $from.posAtIndex(first, depth);
      const end = $from.posAtIndex(last, depth);
      if (direction < 0) {
        tr.delete(start - neighbour.nodeSize, start);
        tr.insert(end - neighbour.nodeSize, neighbour);
      } else {
        tr.delete(end, end + neighbour.nodeSize);
        tr.insert(start, neighbour);
      }
      tr.scrollIntoView();
      return true;
    }
    return false;
  };
}
