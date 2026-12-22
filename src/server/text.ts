// Texts on the server: out of Yjs into JSON, HTML and Markdown, and back in as
// the smallest change that makes the difference.

import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { renderToHTMLString } from '@tiptap/static-renderer/pm/html-string';
import { updateYFragment, yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import { openingOf, plainText, settle, teachMarkdown, wordsIn } from '../shared/text/markdown.ts';
import type { SongSource } from '../shared/text/music-input.ts';
import { bareNodes } from '../shared/text/nodes.ts';

/** The name Tiptap's collaboration keeps the text under. */
const FIELD = 'default';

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

  read(doc: Y.Doc): ProseMirrorNode {
    const fragment = doc.getXmlFragment(FIELD);
    if (!fragment.length) return this.schema.nodes.doc!.createAndFill()!;
    return yXmlFragmentToProseMirrorRootNode(fragment, this.schema);
  }

  html(node: ProseMirrorNode): string {
    const { content = [], ...doc } = node.toJSON() as JSONContent;
    // The empty lines a text was left with are not part of it.
    while (content.at(-1)?.type === 'paragraph' && !(content.at(-1)!.content ?? []).some((child) => child.type !== 'hardBreak')) content.pop();
    return renderToHTMLString({
      extensions: this.extensions,
      content: { ...doc, content },
      options: { nodeMapping: { htmlBlock: ({ node: block }) => String(block.attrs.html) } },
    });
  }

  /** Marks of our own come out as they are written, not with Markdown's backslashes. */
  private write(json: JSONContent): string {
    const markdown = this.markdown.serialize({ type: 'doc', content: [json] }).trim();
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
    const pictures = new Map<string, Record<string, unknown>>();
    before.descendants((node) => { if (node.type.name === 'figure') pictures.set(String(node.attrs.src), node.attrs); });
    const content = settle(this.markdown.parse(markdown).content ?? [], this.sources).map((json) => {
      const text = this.write(json);
      const whole = kept.get(text)?.shift();
      if (whole) return whole;
      // Markdown has no place for a picture's size. The picture has not changed.
      const picture = json.type === 'figure' && pictures.get(String(json.attrs?.src));
      return picture ? { ...json, attrs: { ...json.attrs, w: picture.w, h: picture.h } } : json;
    });
    const node = ProseMirrorNode.fromJSON(this.schema, { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] });
    node.check();
    return node;
  }

  /** The change that turns `doc` into `node`, or null when it already is. */
  difference(doc: Y.Doc, node: ProseMirrorNode): Uint8Array | null {
    const before = Y.encodeStateVector(doc);
    const fragment = doc.getXmlFragment(FIELD);
    let changed = false;
    const mark = () => { changed = true; };
    doc.on('update', mark);
    doc.transact(() => updateYFragment(doc, fragment, node, { mapping: new Map(), isOMark: new Map() } as never));
    doc.off('update', mark);
    return changed ? Y.encodeStateAsUpdate(doc, before) : null;
  }

  /** One block given as JSON, in Markdown. */
  blockMarkdown(json: JSONContent): string {
    return this.write(json);
  }

  words = wordsIn;
  opening = openingOf;
}
