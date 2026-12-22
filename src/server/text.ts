// Texts on the server: out of Yjs into JSON, HTML and Markdown, and back in as
// the smallest change that makes the difference.

import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { renderToHTMLString } from '@tiptap/static-renderer/pm/html-string';
import { updateYFragment, yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import { countWords, plainText, settle, teachChineseBold } from '../shared/text/markdown.ts';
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
    teachChineseBold(this.markdown.instance);
  }

  read(doc: Y.Doc): ProseMirrorNode {
    const fragment = doc.getXmlFragment(FIELD);
    if (!fragment.length) return this.schema.nodes.doc!.createAndFill()!;
    return yXmlFragmentToProseMirrorRootNode(fragment, this.schema);
  }

  html(node: ProseMirrorNode): string {
    return renderToHTMLString({
      extensions: this.extensions,
      content: node.toJSON() as JSONContent,
      options: { nodeMapping: { htmlBlock: ({ node: block }) => String(block.attrs.html) } },
    });
  }

  /** One Markdown block per block of the text. */
  private blocks(node: ProseMirrorNode): { markdown: string; json: JSONContent }[] {
    return ((node.toJSON() as JSONContent).content ?? []).map((json) => ({
      json, markdown: this.markdown.serialize({ type: 'doc', content: [json] }).trim(),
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
    const content = settle(this.markdown.parse(markdown).content ?? [], this.sources).map((json) => {
      const text = this.markdown.serialize({ type: 'doc', content: [json] }).trim();
      return kept.get(text)?.shift() ?? json;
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

  words(node: ProseMirrorNode): number {
    return countWords(node.textBetween(0, node.content.size, '\n', ''));
  }

  /** The first lines a reader gets, for lists and search. */
  opening(node: ProseMirrorNode, length = 120): string {
    let text = '';
    node.forEach((block) => {
      if (text.length < length && block.type.name === 'paragraph') text += `${plainText(block.toJSON() as JSONContent)} `;
    });
    text = text.replace(/\s+/gu, ' ').trim();
    return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
  }
}
