// A text as HTML, the same in the browser and on the server.

import type { Extensions, JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { renderToHTMLString } from '@tiptap/static-renderer/pm/html-string';

/** A cell of one line is that line, not a paragraph in a box. */
const cell = (tag: 'td' | 'th') => ({ node, children }: { node: ProseMirrorNode; children?: unknown }) => {
  const { colspan, rowspan, align } = node.attrs as { colspan: number; rowspan: number; align: string | null };
  const inside = [children].flat().join('');
  const line = node.childCount === 1 && node.firstChild!.type.name === 'paragraph' ? inside.replace(/^<p>([\s\S]*)<\/p>$/u, '$1') : inside;
  return `<${tag}${colspan > 1 ? ` colspan="${colspan}"` : ''}${rowspan > 1 ? ` rowspan="${rowspan}"` : ''}${align ? ` style="text-align:${align}"` : ''}>${line}</${tag}>`;
};

export type Markup = (blocks: JSONContent[]) => string;

export const markupOf = (extensions: Extensions): Markup => (blocks) => {
  const content = [...blocks];
  // The empty lines a text was left with are not part of it.
  while (content.at(-1)?.type === 'paragraph' && !(content.at(-1)!.content ?? []).some((child) => child.type !== 'hardBreak')) content.pop();
  return renderToHTMLString({
    extensions,
    content: { type: 'doc', content },
    options: { nodeMapping: { htmlBlock: ({ node: block }) => String(block.attrs.html), tableCell: cell('td'), tableHeader: cell('th') } },
  });
};
