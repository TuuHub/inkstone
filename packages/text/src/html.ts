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

import { isAlign } from './align.ts';
import { isMark } from './directives.ts';
import { plainText } from './markdown.ts';
import { drawMaths } from './maths.ts';
import { citeHtml, countHtml, listHtml, numbered, numberHtml, readPaper, type Paper } from './paper.ts';
import { PAYWALL_SIGN } from './paywall-sign.ts';

const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);

/** `paper`: what the whole text counts, where the blocks are only a part of it. `whole`: they are all of it, so its headings have their numbers. */
export type Markup = (blocks: JSONContent[], paper?: Paper, whole?: boolean) => string;

/** Without the empty lines a text was left with, which are not part of it. */
export function untrailed(blocks: JSONContent[]): JSONContent[] {
  const content = [...blocks];
  while (content.at(-1)?.type === 'paragraph' && !(content.at(-1)!.content ?? []).some((child) => child.type !== 'hardBreak')) content.pop();
  return content;
}

/**
 * A mark is read letter by letter, so the letters are all that goes out: a link
 * left on its number, or bold, would come between them. In code it is there to be seen.
 */
const lettersOfMarks = (blocks: JSONContent[]): JSONContent[] => blocks.map((block) => {
  const { type, content } = block;
  if (!content) return block;
  if (type !== 'paragraph') return { ...block, content: lettersOfMarks(content) };
  if (!content.some(({ marks }) => marks?.length) || content.some((child) => child.marks?.some((mark) => mark.type === 'code')) || !isMark(plainText(block))) return block;
  return { ...block, content: content.map(({ marks: _, ...child }) => child) };
});

export const markupOf = (extensions: Extensions): Markup => {
  // The renderer would make one for each part of a text.
  let schema: Schema | undefined;
  return (blocks, paper = readPaper(blocks), whole = false) => rendered(extensions, ProseMirrorNode.fromJSON(schema ??= getSchema(extensions), { type: 'doc', content: lettersOfMarks(untrailed(blocks)) }), paper, whole);
};

const rendered = (extensions: Extensions, content: ProseMirrorNode, paper: Paper, whole: boolean): string => {
  const heads = new Map(whole ? content.children.filter(({ type }) => type.name === 'heading').map((node, index) => [node, paper.heads[index]!]) : []);
  return numbered(renderToHTMLString({
    extensions,
    content,
    options: { nodeMapping: { htmlBlock: ({ node: block }) => String(block.attrs.html), paywall: () => PAYWALL_SIGN, tableCell: cell('td'), tableHeader: cell('th'),
      table: ({ node: table, children }) => {
        const { caption, label } = table.attrs as { caption: string; label: string };
        const number = paper.numberOf(label);
        const said = [number && numberHtml(number), escape(caption)].filter(Boolean).join(' ');
        return `<table${number ? ` id="${escape(label)}"` : ''}>${said ? `<caption>${said}</caption>` : ''}<tbody>${[children].flat().join('')}</tbody></table>`;
      },
      heading: ({ node, children }) => {
        const { level, align, label } = node.attrs as { level: number; align: unknown; label: string };
        const inside = [children].flat().join('');
        const head = heads.get(node);
        return `<h${level}${label ? ` id="${escape(label)}"` : ''}${isAlign(align) ? ` style="text-align:${align}"` : ''}>${head ? countHtml(head, Boolean(inside)) : ''}${inside}</h${level}>`;
      },
      math: ({ node: { attrs } }) => `<span class="math">${drawMaths(String(attrs.tex), false)}</span>`,
      equation: ({ node: { attrs } }) => {
        const place = paper.places.get(String(attrs.label));
        return `<div class="math"${place ? ` id="${escape(String(attrs.label))}"` : ''}><span class="math-box">${drawMaths(String(attrs.tex), true)}</span>${place ? `<span class="math-number">(${place.n})</span>` : ''}</div>`;
      },
      cite: ({ node: { attrs } }) => citeHtml(paper, attrs.to),
      references: () => listHtml(paper) } },
  }), paper);
};
