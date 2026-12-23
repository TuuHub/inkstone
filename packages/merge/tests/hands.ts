// What people do to a text, said in a line each.

import * as Y from 'yjs';

/** The words of a text, a line per block. */
export const words = (doc: Y.Doc): string => {
  const say = (node: Y.XmlElement | Y.XmlText | Y.XmlHook | Y.XmlFragment): string =>
    (node instanceof Y.XmlText ? (node.toDelta() as { insert: string }[]).map(({ insert }) => insert).join('') : (node as Y.XmlFragment).toArray().map((child) => say(child as Y.XmlElement)).join('|'));
  return say(doc.getXmlFragment('default'));
};

/** Puts a paragraph at the end. */
export const write = (doc: Y.Doc, line: string): Y.XmlText => {
  const text = new Y.XmlText(line);
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [text]);
  const all = doc.getXmlFragment('default');
  all.insert(all.length, [paragraph]);
  return text;
};
export const line = (doc: Y.Doc, index: number) => (doc.getXmlFragment('default').get(index) as Y.XmlElement).get(0) as Y.XmlText;

/** The words of a line, without its marks. */
export const plain = (text: Y.XmlText) => (text.toDelta() as { insert: string }[]).map(({ insert }) => insert).join('');
/** Something one does to a text. */
export type Hand = (doc: Y.Doc) => void;
/** As one does it in an editor: marks the words, and types. */
export const swap = (was: string, now: string, index = 0): Hand => (doc) => {
  const text = line(doc, index);
  const place = plain(text).indexOf(was);
  if (place < 0) throw new Error(`${was} is not in ${plain(text)}`);
  doc.transact(() => {
    text.delete(place, was.length);
    [...now].forEach((letter, step) => text.insert(place + step, letter));
  });
};
export const add = (after: string, now: string, index = 0): Hand => (doc) => {
  const text = line(doc, index);
  const place = plain(text).indexOf(after) + after.length;
  [...now].forEach((letter, step) => text.insert(place + step, letter));
};
export const all: (...hands: Hand[]) => Hand = (...hands) => (doc) => { for (const hand of hands) hand(doc); };
/** Enter before these words. */
export const part = (before: string, index = 0): Hand => (doc) => doc.transact(() => {
  const text = line(doc, index);
  const place = plain(text).indexOf(before);
  const rest = plain(text).slice(place);
  text.delete(place, text.length - place);
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText(rest)]);
  doc.getXmlFragment('default').insert(index + 1, [paragraph]);
});
/** Another kind of block with the same words. */
export const turn = (kind: string, index = 0): Hand => (doc) => doc.transact(() => {
  const fragment = doc.getXmlFragment('default');
  const said = plain(line(doc, index));
  fragment.delete(index, 1);
  const block = new Y.XmlElement(kind);
  block.insert(0, [new Y.XmlText(said)]);
  fragment.insert(index, [block]);
});
/** Backspace at the beginning of a line. */
export const joinUp = (index: number): Hand => (doc) => doc.transact(() => {
  const said = plain(line(doc, index));
  doc.getXmlFragment('default').delete(index, 1);
  const text = line(doc, index - 1);
  text.insert(text.length, said);
});
export const drop = (index: number): Hand => (doc) => doc.getXmlFragment('default').delete(index, 1);
