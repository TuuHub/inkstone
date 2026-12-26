// A text as JSON, HTML and Markdown, and from Markdown back.

import { getSchema, type Extensions, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';

import type { Picture } from './cards.ts';
import { cleaned, type Instead } from './clean.ts';
import { withFootnotes } from './footnotes.ts';
import { markupOf, untrailed, type Markup } from './html.ts';
import { openingOf, plainText, settle, teachMarkdown, wordsIn } from './markdown.ts';
import { bringMaths } from './maths.ts';
import { postNodes, type PostOptions } from './nodes.ts';
import type { Numbering } from './numbering.ts';
import { readPaper } from './paper.ts';
import { keepWords } from './spell.ts';
import { byTemml } from './temml.ts';

bringMaths(byTemml);

/** What stands around a block. Wide spaces are a paragraph set in, as Chinese is, and belong to it. */
const strip = (text: string): string => {
  let [from, to] = [0, text.length];
  while (from < to && ' \t\r\n'.includes(text[from]!)) from += 1;
  while (to > from && ' \t\r\n'.includes(text[to - 1]!)) to -= 1;
  return text.slice(from, to);
};

export interface HtmlOptions {
  /** The language the text is in, which its numbers follow: Figure 1, 图 1. */
  lang?: string;
  /** How headings are counted: `sections`, `questions`, or words of your own with `{n}` in them. Not at all without it. */
  numbering?: Numbering;
  /** `[^1]` as links to notes at the end. True unless said otherwise. */
  footnotes?: boolean;
}

export interface CleanOptions extends Pick<HtmlOptions, 'lang' | 'numbering'> {
  /** What stands for a block that is drawn by something else, such as one of your own. */
  instead?: Instead;
}

export class Texts {
  /** For an editor, or whatever else is made with Tiptap. */
  readonly extensions: Extensions;
  readonly schema: Schema;
  /** Some blocks as HTML, and what the rest of their text counts. */
  readonly markup: Markup;
  private markdown: MarkdownManager;

  constructor(private options: PostOptions = {}) {
    this.extensions = postNodes(options);
    this.schema = getSchema(this.extensions);
    this.markup = markupOf(this.extensions);
    this.markdown = new MarkdownManager({ extensions: this.extensions, markedOptions: { gfm: true, breaks: true } });
    teachMarkdown(this.markdown.instance);
    keepWords(this.markdown);
  }

  /** One with nothing in it. */
  blank = (): ProseMirrorNode => this.schema.nodes.doc!.createAndFill()!;

  fromJSON = (json: JSONContent): ProseMirrorNode => ProseMirrorNode.fromJSON(this.schema, json);

  /** A whole text. */
  html(node: ProseMirrorNode, { lang, numbering, footnotes = true }: HtmlOptions = {}): string {
    const { content = [] } = node.toJSON() as JSONContent;
    const html = this.markup(content, readPaper(content, lang, numbering), true);
    return footnotes ? withFootnotes(html) : html;
  }

  /** Marks of our own come out as they are written, not with Markdown's backslashes. */
  private write(json: JSONContent): string {
    // A picture an item begins with goes on the item's own line.
    const markdown = strip(this.markdown.serialize({ type: 'doc', content: [json] })).replace(/^([ \t]*(?:[-*+]|\d+\.)(?: \[[ x]\])?) *\n+\s+(?=!\[)/gmu, '$1 ');
    if (json.type === 'codeBlock' || json.type === 'htmlBlock' || !markdown.includes('\\[')) return markdown;
    const said = plainText(json);
    if (json.type === 'paragraph' && /^\[!\w[^]*\]$/u.test(said) && plainText({ content: this.markdown.parse(said).content }) === said) return said;
    return markdown.replace(/\\\[\^([^\]\\\n]+)\\\](?!\()/gu, '[^$1]');
  }

  /** One Markdown block per block of the text. */
  private blocks(node: ProseMirrorNode): { markdown: string; json: JSONContent }[] {
    return ((node.toJSON() as JSONContent).content ?? []).map((json) => ({
      json, markdown: this.write(json),
    }));
  }

  toMarkdown(node: ProseMirrorNode): string {
    return strip(this.blocks(node).map((block) => block.markdown).join('\n\n'));
  }

  /**
   * Markdown for whoever reads the text and does not write in it, such as an
   * agent: what GitHub reads and formulas, with every number, caption and work
   * written out. There is no way back from it.
   */
  toCleanMarkdown(node: ProseMirrorNode, { lang, numbering, instead }: CleanOptions = {}): string {
    const { content = [] } = node.toJSON() as JSONContent;
    const { blocks, written } = cleaned(content, readPaper(untrailed(content), lang, numbering), { files: this.options.files, instead });
    // Columns of the same width are for whoever looks at the source, and a hundred spaces are a hundred spaces to read.
    const write = (json: JSONContent) => (json.type === 'table' ? this.write(json).replace(/ {2,}/gu, (gap, at: number, row: string) => (row[at + gap.length] === '|' ? ' ' : gap)).replace(/^.*\n.*$/mu, (top) => top.replace(/-{4,}/gu, '---')) : json.type === 'codeBlock' ? this.write(json) : this.write(json).replace(/^[ \t]+$/gmu, ''));
    return written(strip(blocks.map(write).filter((markdown) => markdown.trim()).join('\n\n')));
  }

  /** Each block by itself, but for those that say nothing. */
  inBlocks = (node: ProseMirrorNode): string[] => this.blocks(node).map(({ markdown }) => (markdown.trim() ? markdown : '')).filter(Boolean);

  /**
   * Markdown as a document. A block that still reads as it did in `before` is
   * taken from there whole, so what Markdown cannot say survives an edit
   * somewhere else in the text.
   */
  fromMarkdown(markdown: string, before = this.blank()): ProseMirrorNode {
    const kept = new Map<string, JSONContent[]>();
    for (const { markdown: text, json } of this.blocks(before)) if (text) kept.set(text, [...(kept.get(text) ?? []), json]);
    // Markdown has no place for a picture's size. The picture has not changed.
    const sizes = new Map<string, { w: unknown; h: unknown }>();
    const see = ({ src, w, h }: Record<string, unknown>) => { if (src && w && h) sizes.set(String(src), { w, h }); };
    before.descendants((node) => { see(node.attrs); if (node.type.name === 'gallery') (node.attrs.pictures as Picture[]).forEach((picture) => see({ ...picture })); });
    const sized = (json: JSONContent): JSONContent => ({
      ...json,
      ...(json.content ? { content: json.content.map(sized) } : {}),
      ...(json.type === 'figure' || json.type === 'video' ? { attrs: { ...json.attrs, ...sizes.get(String(json.attrs?.src)) } } : {}),
      ...(json.type === 'gallery' ? { attrs: { ...json.attrs, pictures: (json.attrs!.pictures as Picture[]).map((picture) => ({ ...picture, ...sizes.get(picture.src) })) } } : {}),
    });
    const content = settle(this.markdown.parse(markdown).content ?? [], this.options.songs ?? []).map((json) => {
      const text = this.write(json);
      return kept.get(text)?.shift() ?? sized(json);
    });
    const node = this.fromJSON({ type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] });
    node.check();
    return node;
  }

  /** One block given as JSON, in Markdown. */
  blockMarkdown(json: JSONContent): string {
    return this.write(json);
  }

  words = wordsIn;
  opening = openingOf;
}
