// Where a text stops being for everybody. It is written as Ghost writes it,
// `<!--members-only-->`, so that whatever knows that sign cuts at the same place.
// Whatever goes out to everybody is `freePart`.

import { Node, type JSONContent, type MarkdownToken } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { NOTE, noted } from './aside.ts';
import { keysOf } from './paper.ts';
import { PAYWALL_MARK, PAYWALL_SIGN } from './paywall-sign.ts';
import { asBibtex, readBibtex } from './works.ts';

export const PAYWALL = 'paywall';

export const PaywallNode = Node.create({
  name: PAYWALL,
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  // For the clipboard, since a browser passes over a comment when it reads a page. The sign itself is written by `markupOf`.
  parseHTML: () => [{ tag: 'div[data-paywall]', priority: 100 }],
  renderHTML: () => ['div', { 'data-paywall': '' }],
  renderText: () => '',

  markdownTokenName: PAYWALL,
  parseMarkdown: (_token: MarkdownToken, helpers) => helpers.createNode(PAYWALL),
  renderMarkdown: () => PAYWALL_SIGN,
});

/** Also where somebody wrote the sign into markup of their own. */
const stops = ({ type, attrs }: ProseMirrorNode): boolean => type.name === PAYWALL || (type.name === 'htmlBlock' && PAYWALL_MARK.test(String(attrs.html)));

/** The first block that is not for everybody, or -1. One that has the sign somewhere in it counts whole. */
export const paywallIn = (doc: ProseMirrorNode): number => doc.children.findIndex((block) => {
  let found = stops(block);
  if (!found) block.descendants((node) => { found ||= stops(node); return !found; });
  return found;
});

/**
 * What everybody gets of a text, or null where that is all of it. Notes and
 * works stand at the end of a text, so those that this part speaks of come
 * with it, and no others.
 */
export function freePart(doc: ProseMirrorNode): ProseMirrorNode | null {
  const at = paywallIn(doc);
  if (at < 0) return null;
  const { schema } = doc.type;
  const make = (blocks: ProseMirrorNode[]) => doc.copy(doc.type.create(null, blocks.length ? blocks : [schema.nodes.paragraph!.create()]).content);
  const names = noted(make(doc.children.slice(0, at)));
  const blocks = doc.children.filter((block, index) => index < at || block.type.name === 'references'
    || (block.type.name === 'paragraph' && names.has(block.textContent.match(NOTE)?.[1]?.trim() ?? '')));
  const cited = new Set<string>();
  make(blocks).descendants(({ type, attrs }) => { if (type.name === 'cite') for (const key of keysOf(attrs.to)) cited.add(key); });
  return make(blocks.flatMap((block) => {
    if (block.type.name !== 'references') return [block];
    const works = readBibtex(String(block.attrs.bibtex)).filter(({ key }) => cited.has(key));
    return works.length ? [block.type.create({ ...block.attrs, bibtex: works.map(asBibtex).join('\n\n') })] : [];
  }));
}

/** One that came in the middle of a line stands between the two halves of it. */
export function liftPaywall(node: JSONContent): JSONContent[] {
  const content = node.content ?? [];
  const at = content.findIndex(({ type }) => type === PAYWALL);
  if (at < 0) return [node];
  const isBlank = ({ type, text }: JSONContent) => type === 'hardBreak' || text?.trim() === '';
  const half = (part: JSONContent[]): JSONContent[] => {
    const line = part.slice(part.findIndex((one) => !isBlank(one)), part.findLastIndex((one) => !isBlank(one)) + 1);
    if (!line.length) return [];
    const [first, last] = [line[0]!, line.at(-1)!];
    if (first.text) line[0] = { ...first, text: first.text.trimStart() };
    if (last.text) line[line.length - 1] = { ...line.at(-1)!, text: line.at(-1)!.text!.trimEnd() };
    return [{ ...node, content: line }];
  };
  return [...half(content.slice(0, at)), { type: PAYWALL }, ...half(content.slice(at + 1).filter(({ type }) => type !== PAYWALL))];
}
