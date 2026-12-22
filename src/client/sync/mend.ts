// Two people can each make a change that is fine alone and not with the other:
// one empties a list item while the other puts something under it, and what is
// left is an item with no first line. An editor that meets such a thing throws
// it out whole, with the words in it. Here it is given what it lacks instead.

import { Fragment, type Node as ProseMirrorNode, type NodeType, type Schema } from '@tiptap/pm/model';
import * as Y from 'yjs';

import type { Mend } from './sync.ts';

const FIELD = 'default';
/** Marks that may overlap carry a hash after their name. */
const markName = (name: string) => /^(.*)--[a-zA-Z0-9+/=]{8}$/u.exec(name)?.[1] ?? name;
type Child = Y.XmlElement | Y.XmlText | Y.XmlHook;
const childrenOf = (of: Y.XmlFragment) => of.toArray() as Child[];
const marksIn = (text: Y.XmlText) => (text.toDelta() as { insert: unknown; attributes?: object }[]).flatMap(({ attributes }) => Object.keys(attributes ?? {}).map(markName));

/** Whether this page knows everything a text is made of. If not, it must not touch it. */
export function knows(schema: Schema, doc: Y.Doc): boolean {
  const known = (child: Child): boolean => {
    if (child instanceof Y.XmlText) return marksIn(child).every((name) => name in schema.marks);
    if (!(child instanceof Y.XmlElement)) return false;
    return child.nodeName in schema.nodes && childrenOf(child).every(known);
  };
  return childrenOf(doc.getXmlFragment(FIELD)).every(known);
}

const shared = (node: ProseMirrorNode): Y.XmlElement => {
  const element = new Y.XmlElement(node.type.name);
  for (const [name, value] of Object.entries(node.attrs)) if (value !== null) element.setAttribute(name, value as string);
  element.insert(0, node.content.content.map(shared));
  return element;
};

/** Puts in what a block needs to stand, and says whether it stands. */
function fill(schema: Schema, type: NodeType, of: Y.XmlFragment): { mended: boolean; lost: boolean } {
  const done = { mended: false, lost: false };
  if (type.isTextblock || type.isLeaf) return done;
  for (const child of childrenOf(of)) {
    if (!(child instanceof Y.XmlElement)) continue;
    const inside = fill(schema, schema.nodes[child.nodeName]!, child);
    done.mended ||= inside.mended;
    done.lost ||= inside.lost;
  }
  // With nothing in it, nothing is lost with it.
  if (!of.length) return done;
  let match = type.contentMatch;
  for (let index = 0; index < of.length; index += 1) {
    const child = of.get(index) as Child;
    if (!(child instanceof Y.XmlElement)) return { ...done, lost: true };
    const next = schema.nodes[child.nodeName]!;
    if (!match.matchType(next)) {
      const lacks = match.fillBefore(Fragment.from(next.create()));
      if (!lacks) return { ...done, lost: true };
      of.insert(index, lacks.content.map(shared));
      done.mended = true;
      index += lacks.childCount;
      match = match.matchFragment(lacks)!;
    }
    match = match.matchType(next)!;
  }
  const lacks = match.fillBefore(Fragment.empty, true);
  if (!lacks) return { ...done, lost: true };
  if (lacks.childCount) {
    of.insert(of.length, lacks.content.map(shared));
    done.mended = true;
  }
  return done;
}

export const mender = (schema: Schema): Mend => (doc) => {
  const text = doc.getXmlFragment(FIELD);
  if (!knows(schema, doc)) return { mended: false, lost: false };
  return fill(schema, schema.topNodeType, text);
};
