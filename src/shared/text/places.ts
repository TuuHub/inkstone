// A place in a text that stays where it was put while the text around it is
// written on. A number would not: it holds on to the letters themselves.
//
// The editor's document and the shared one have the same shape, block for
// block, so a place is found by walking both at once.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { fromBase64, toBase64 } from 'lib0/buffer';
import * as Y from 'yjs';

type Box = Y.XmlFragment | Y.XmlElement;
export interface Place { start: string; end: string }
/** With the words it was put on, to look for when nothing else is left of it. */
export interface Quoted extends Place { quote?: string }
export interface Range { from: number; to: number }

interface Child { type: Y.XmlText | Y.XmlElement; node: ProseMirrorNode | null; offset: number; size: number; index: number }

/** What is in a box, each with where it begins in the editor's count. */
function children(box: Box, node: ProseMirrorNode): Child[] {
  const all: Child[] = [];
  let offset = 0;
  for (const [index, type] of (box.toArray() as Child['type'][]).entries()) {
    const inside = type instanceof Y.XmlText ? null : node.childAfter(offset).node;
    if (!inside && !(type instanceof Y.XmlText)) break;
    const size = inside ? inside.nodeSize : (type as Y.XmlText).length;
    all.push({ type, node: inside, offset, size, index });
    offset += size;
  }
  return all;
}

/** `side` is the neighbour it holds on to: the letter after it, or the one before. */
function hold(box: Box, node: ProseMirrorNode, pos: number, side: 'after' | 'before'): Y.RelativePosition {
  const assoc = side === 'after' ? 0 : -1;
  const all = children(box, node);
  for (const { type, node: inside, offset, size } of all) {
    const within = pos - offset;
    if (within < 0 || within > size) continue;
    if (type instanceof Y.XmlText) {
      if (side === 'after' ? within < size : within > 0) return Y.createRelativePositionFromTypeIndex(type, within, assoc);
    } else if (within > 0 && within < size) return hold(type, inside!, within - 1, side);
  }
  const index = all.filter(({ offset, size }) => offset + size <= pos).length;
  return Y.createRelativePositionFromTypeIndex(box, index, assoc);
}

const write = (place: Y.RelativePosition) => toBase64(Y.encodeRelativePosition(place));

export function makePlace(fragment: Y.XmlFragment, doc: ProseMirrorNode, { from, to }: Range): Place {
  // Nothing wide: it stays behind what it follows, whatever is put after that.
  const start = from === to && from > 0 ? 'before' : 'after';
  return { start: write(hold(fragment, doc, from, start)), end: write(hold(fragment, doc, to, from === to && from === 0 ? 'after' : 'before')) };
}

function find(fragment: Y.XmlFragment, doc: ProseMirrorNode, place: string): number | null {
  const at = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(fromBase64(place)), fragment.doc!);
  if (!at) return null;
  const way: Y.AbstractType<unknown>[] = [];
  for (let type: Y.AbstractType<unknown> | null = at.type; type !== fragment; type = type.parent as Y.AbstractType<unknown> | null) {
    if (!type || type._item?.deleted) return null;
    way.unshift(type);
  }
  let box: Box = fragment;
  let node = doc;
  let pos = 0;
  for (const type of way) {
    const child: Child | undefined = children(box, node).find((entry) => entry.type === type);
    if (!child) return null;
    pos += child.offset;
    if (child.type instanceof Y.XmlText) return pos + Math.min(at.index, child.size);
    pos += 1;
    box = child.type;
    node = child.node!;
  }
  return pos + children(box, node).filter(({ index }) => index < at.index).reduce((sum, { size }) => sum + size, 0);
}

/** The letters of a text and where each stands, a line break between its lines. */
export function letters(node: ProseMirrorNode): { text: string; at: number[] } {
  let text = '';
  const at: number[] = [];
  node.descendants((child, pos) => {
    if (child.isTextblock && text) { text += '\n'; at.push(pos); }
    if (!child.isText) return;
    for (let i = 0; i < child.text!.length; i += 1) at.push(pos + i);
    text += child.text!;
  });
  return { text, at };
}

/** Words that stand in the text once, and where. */
export function findWords(doc: ProseMirrorNode, words: string): Range | null {
  const { text, at } = letters(doc);
  const from = words ? text.indexOf(words) : -1;
  if (from < 0 || text.includes(words, from + 1)) return null;
  return { from: at[from]!, to: at[from + words.length - 1]! + 1 };
}

/** Where it is now, or null when what it held on to is gone. */
export function findPlace(fragment: Y.XmlFragment, doc: ProseMirrorNode, { start, end, quote = '' }: Quoted): Range | null {
  if (!start || !end) return null;
  let found: Range | null = null;
  try {
    const from = find(fragment, doc, start);
    const to = find(fragment, doc, end);
    if (from !== null && to !== null && to >= from && to <= doc.content.size) found = { from, to };
  } catch { /* not a place in this text */ }
  if (found && (found.to > found.from || !quote)) return found;
  // Cut and put somewhere else, or written over in one go.
  return quote.length > 1 ? findWords(doc, quote) : null;
}
