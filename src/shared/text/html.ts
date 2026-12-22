// A text as HTML, the same in the browser and on the server.

import { getSchema, type Extensions, type JSONContent } from '@tiptap/core';
import { Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import { renderToHTMLString } from '@tiptap/static-renderer/pm/html-string';

/** A cell of one line is that line, not a paragraph in a box. */
const cell = (tag: 'td' | 'th') => ({ node, children }: { node: ProseMirrorNode; children?: unknown }) => {
  const { colspan, rowspan, align } = node.attrs as { colspan: number; rowspan: number; align: string | null };
  const inside = [children].flat().join('');
  const line = node.childCount === 1 && node.firstChild!.type.name === 'paragraph' ? inside.replace(/^<p>([\s\S]*)<\/p>$/u, '$1') : inside;
  return `<${tag}${colspan > 1 ? ` colspan="${colspan}"` : ''}${rowspan > 1 ? ` rowspan="${rowspan}"` : ''}${align ? ` style="text-align:${align}"` : ''}>${line}</${tag}>`;
};

/** `paper`: what the whole text counts, where the blocks are only a part of it. */
import { drawMaths } from './maths.ts';
import { citeHtml, listHtml, numbered, numberHtml, readPaper, type Paper } from './paper.ts';

const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);

export type Markup = (blocks: JSONContent[], paper?: Paper) => string;

/** Without the empty lines a text was left with, which are not part of it. */
export function untrailed(blocks: JSONContent[]): JSONContent[] {
  const content = [...blocks];
  while (content.at(-1)?.type === 'paragraph' && !(content.at(-1)!.content ?? []).some((child) => child.type !== 'hardBreak')) content.pop();
  return content;
}

export const markupOf = (extensions: Extensions): Markup => {
  // The renderer would make one for each part of a text.
  let schema: Schema | undefined;
  return (blocks, paper = readPaper(blocks)) => rendered(extensions, ProseMirrorNode.fromJSON(schema ??= getSchema(extensions), { type: 'doc', content: untrailed(blocks) }), paper);
};

const rendered = (extensions: Extensions, content: ProseMirrorNode, paper: Paper): string => (
  numbered(renderToHTMLString({
    extensions,
    content,
    options: { nodeMapping: { htmlBlock: ({ node: block }) => String(block.attrs.html), tableCell: cell('td'), tableHeader: cell('th'),
      table: ({ node: table, children }) => {
        const { caption, label } = table.attrs as { caption: string; label: string };
        const number = paper.numberOf(label);
        const said = [number && numberHtml(number), escape(caption)].filter(Boolean).join(' ');
        return `<table${number ? ` id="${escape(label)}"` : ''}>${said ? `<caption>${said}</caption>` : ''}<tbody>${[children].flat().join('')}</tbody></table>`;
      },
      math: ({ node: { attrs } }) => `<span class="math">${drawMaths(String(attrs.tex), false)}</span>`,
      equation: ({ node: { attrs } }) => {
        const place = paper.places.get(String(attrs.label));
        return `<div class="math"${place ? ` id="${escape(String(attrs.label))}"` : ''}><span class="math-box">${drawMaths(String(attrs.tex), true)}</span>${place ? `<span class="math-number">(${place.n})</span>` : ''}</div>`;
      },
      cite: ({ node: { attrs } }) => citeHtml(paper, attrs.to),
      references: () => listHtml(paper) } },
  }), paper)
);
