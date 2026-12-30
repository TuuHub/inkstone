// A picture that an agent gave a board in SVG, as things to put on it.

import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

import { fromSvg, type Tag } from '../svg.ts';
import { BoardError, type Node } from '../board.ts';

/** Longer than this, no hand wrote it and none will change it: it is a picture, and goes in as one. */
const LONGEST = 500_000;

/** Tags within tags deeper than this are not gone into: thousands of them end the stack of whoever does. */
const DEEPEST = 200;

const tagOf = (node: DefaultTreeAdapterTypes.Element, deep = 0): Tag => deep > DEEPEST ? tooDeep() : ({
  name: node.tagName,
  at: Object.fromEntries(node.attrs.map(({ name, value, prefix }) => [prefix ? `${prefix}:${name}` : name, value])),
  inside: node.childNodes.flatMap((one): (Tag | string)[] => ('tagName' in one ? [tagOf(one, deep + 1)] : one.nodeName === '#text' ? [(one as DefaultTreeAdapterTypes.TextNode).value] : [])),
});

function tooDeep(): never {
  throw new BoardError('This SVG is nested too deep to be taken apart. Put it in as a picture');
}

export function pieces(svg: string, where: { y: number; taken: ReadonlySet<string> }): { items: Node[]; notes: string[] } {
  if (svg.length > LONGEST) throw new BoardError('This SVG is too long to be taken apart. Put it in as a picture');
  const root = parseFragment(svg.replace(/^\s*(?:<\?xml[^>]*\?>|<!DOCTYPE[^>]*>)\s*/iu, '')).childNodes.find((node): node is DefaultTreeAdapterTypes.Element => 'tagName' in node && node.tagName === 'svg');
  if (!root) throw new BoardError('"svg" is one <svg> element with what is drawn in it');
  const { items, notes } = fromSvg(tagOf(root), where);
  if (!items.length) throw new BoardError('Nothing in this SVG can be drawn');
  return { items, notes };
}
