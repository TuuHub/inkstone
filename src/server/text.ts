// Texts on the server: out of Yjs into JSON, HTML and Markdown, and back in as
// the smallest change that makes the difference.

import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { renderToHTMLString } from '@tiptap/static-renderer/pm/html-string';
import { updateYFragment, yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import type { Picture } from '../shared/text/cards.ts';
import { hunks, makeHunk, steps } from '../shared/text/hunks.ts';
import { openingOf, plainText, settle, teachMarkdown, wordsIn } from '../shared/text/markdown.ts';
import type { SongSource } from '../shared/text/music-input.ts';
import { bareNodes } from '../shared/text/nodes.ts';

/** A cell of one line is that line, not a paragraph in a box. */
const cell = (tag: 'td' | 'th') => ({ node, children }: { node: ProseMirrorNode; children?: unknown }) => {
  const { colspan, rowspan, align } = node.attrs as { colspan: number; rowspan: number; align: string | null };
  const inside = [children].flat().join('');
  const line = node.childCount === 1 && node.firstChild!.type.name === 'paragraph' ? inside.replace(/^<p>([\s\S]*)<\/p>$/u, '$1') : inside;
  return `<${tag}${colspan > 1 ? ` colspan="${colspan}"` : ''}${rowspan > 1 ? ` rowspan="${rowspan}"` : ''}${align ? ` style="text-align:${align}"` : ''}>${line}</${tag}>`;
};

/** The name Tiptap's collaboration keeps the text under. */
const FIELD = 'default';
const MOST_STEPS = 60;

export class Texts {
  private extensions;
  readonly schema;
  private markdown: MarkdownManager;

  constructor(private sources: SongSource[]) {
    this.extensions = bareNodes(sources);
    this.schema = getSchema(this.extensions);
    this.markdown = new MarkdownManager({ extensions: this.extensions, markedOptions: { gfm: true, breaks: true } });
    teachMarkdown(this.markdown.instance);
  }

  fragment = (doc: Y.Doc): Y.XmlFragment => doc.getXmlFragment(FIELD);

  read(doc: Y.Doc): ProseMirrorNode {
    const fragment = this.fragment(doc);
    if (!fragment.length) return this.schema.nodes.doc!.createAndFill()!;
    return yXmlFragmentToProseMirrorRootNode(fragment, this.schema);
  }

  html = (node: ProseMirrorNode): string => this.markup((node.toJSON() as JSONContent).content ?? []);

  markup(blocks: JSONContent[]): string {
    const content = [...blocks];
    // The empty lines a text was left with are not part of it.
    while (content.at(-1)?.type === 'paragraph' && !(content.at(-1)!.content ?? []).some((child) => child.type !== 'hardBreak')) content.pop();
    return renderToHTMLString({
      extensions: this.extensions,
      content: { type: 'doc', content },
      options: { nodeMapping: { htmlBlock: ({ node: block }) => String(block.attrs.html), tableCell: cell('td'), tableHeader: cell('th') } },
    });
  }

  /** Marks of our own come out as they are written, not with Markdown's backslashes. */
  private write(json: JSONContent): string {
    // A picture an item begins with goes on the item's own line.
    const markdown = this.markdown.serialize({ type: 'doc', content: [json] }).trim().replace(/^(\s*(?:[-*+]|\d+\.)(?: \[[ x]\])?) *\n+\s+(?=!\[)/gmu, '$1 ');
    if (json.type === 'codeBlock' || json.type === 'htmlBlock' || !markdown.includes('\\[')) return markdown;
    const said = plainText(json);
    if (json.type === 'paragraph' && /^\[!\w[^\n]*\]$/u.test(said) && plainText({ content: this.markdown.parse(said).content }) === said) return said;
    return markdown.replace(/\\\[\^([^\]\\\n]+)\\\]/gu, '[^$1]');
  }

  /** One Markdown block per block of the text. */
  private blocks(node: ProseMirrorNode): { markdown: string; json: JSONContent }[] {
    return ((node.toJSON() as JSONContent).content ?? []).map((json) => ({
      json, markdown: this.write(json),
    }));
  }

  toMarkdown(node: ProseMirrorNode): string {
    return this.blocks(node).map((block) => block.markdown).join('\n\n').trim();
  }

  /**
   * Markdown as a document. A block that still reads as it did in `before` is
   * taken from there whole, so what Markdown cannot say survives an edit
   * somewhere else in the text.
   */
  fromMarkdown(markdown: string, before: ProseMirrorNode): ProseMirrorNode {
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
    const content = settle(this.markdown.parse(markdown).content ?? [], this.sources).map((json) => {
      const text = this.write(json);
      return kept.get(text)?.shift() ?? sized(json);
    });
    const node = ProseMirrorNode.fromJSON(this.schema, { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] });
    node.check();
    return node;
  }

  /** The way from one text to another in small steps, so that each touches no more than it must. */
  private way(was: ProseMirrorNode, node: ProseMirrorNode): ProseMirrorNode[] {
    try {
      let at = was;
      const stops = hunks(was, node).reverse().flatMap((hunk) => steps(was, hunk)).map((step) => (at = makeHunk(at, step)));
      return stops.length > MOST_STEPS ? [node] : [...stops, node];
    } catch {
      // Two blocks that only fit together.
      return [node];
    }
  }

  /** The change that turns `doc` into `node`, or null when it already is. */
  difference(doc: Y.Doc, node: ProseMirrorNode): Uint8Array | null {
    const before = Y.encodeStateVector(doc);
    const fragment = this.fragment(doc);
    const way = this.way(this.read(doc), node);
    let changed = false;
    const mark = () => { changed = true; };
    doc.on('update', mark);
    doc.transact(() => { for (const stop of way) updateYFragment(doc, fragment, stop, { mapping: new Map(), isOMark: new Map() } as never); });
    doc.off('update', mark);
    return changed ? Y.encodeStateAsUpdate(doc, before) : null;
  }

  /** Markdown on its own, with no text it came from. */
  piece = (markdown: string): ProseMirrorNode => this.fromMarkdown(markdown, this.schema.nodes.doc!.createAndFill()!);

  /** One block given as JSON, in Markdown. */
  blockMarkdown(json: JSONContent): string {
    return this.write(json);
  }

  words = wordsIn;
  opening = openingOf;
}
