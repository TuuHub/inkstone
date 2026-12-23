// Where the lines of a paragraph or a heading stand. The usual place is said by
// saying nothing. A cell of a table has a place of its own: see `nodes.ts`.

import { Extension, type JSONContent, type MarkdownToken } from '@tiptap/core';

import { containerTokenizer } from './containers.ts';

export const ALIGNS = ['center', 'right'] as const;
export type Align = (typeof ALIGNS)[number];
export const isAlign = (value: unknown): value is Align => ALIGNS.includes(value as Align);

/** What has a place: the lines themselves, and not a box around them. */
export const ALIGNED = new Set(['paragraph', 'heading']);

/** As pages, WordPress and older markup say it. */
export const alignOf = (element: HTMLElement): Align | null => {
  const said = element.style.textAlign || element.getAttribute('align')?.toLowerCase() || element.className.match(/has-text-align-(\w+)/u)?.[1];
  return isAlign(said) ? said : null;
};

export const alignAttribute = {
  align: {
    default: null as Align | null,
    // In a cell it is the cell's.
    parseHTML: (element: HTMLElement) => (element.closest('td, th') ? null : alignOf(element)),
    renderHTML: ({ align }: { align?: unknown }) => (isAlign(align) ? { style: `text-align:${align}` } : {}),
  },
};

const bare = (json: JSONContent): JSONContent => ({ ...json, attrs: { ...json.attrs, align: null } });
/** The line an item of a list begins with stands beside its mark. */
export const besideMark = (json: JSONContent): JSONContent => {
  const [first, ...rest] = json.content ?? [];
  return (json.type === 'listItem' || json.type === 'taskItem') && isAlign(first?.attrs?.align) ? { ...json, content: [bare(first), ...rest] } : json;
};
/** In a table a cell is one line, with a place of its own. */
export const inCell = (json: JSONContent): JSONContent => (ALIGNED.has(json.type ?? '') && isAlign(json.attrs?.align) ? bare(json) : json);

/** Markdown has no signs for it, so it is a container around the lines. */
export const writeAlign = ({ type, attrs }: JSONContent, markdown: string): string =>
  (ALIGNED.has(type ?? '') && isAlign(attrs?.align) && markdown.trim() ? `:::${attrs.align}\n${markdown.trim()}\n:::` : markdown);

/** `:::center` … `:::` around as many paragraphs and headings as there are. */
export const alignContainers = () => ALIGNS.map((align) => Extension.create({
  name: `align-${align}`,
  markdownTokenName: `container-${align}`,
  markdownTokenizer: containerTokenizer(align, 'blocks'),
  parseMarkdown: (token: MarkdownToken, helpers) =>
    helpers.parseChildren(token.tokens ?? []).map((node) => (ALIGNED.has(node.type ?? '') ? { ...node, attrs: { ...node.attrs, align } } : node)),
}));
