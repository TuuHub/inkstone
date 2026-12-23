// Texts on the server: out of Yjs into JSON, HTML and Markdown, and back in as
// the smallest change that makes the difference.

import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { updateYFragment, yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import type { Picture } from '../shared/text/cards.ts';
import { markupOf, type Markup } from '../shared/text/html.ts';
import { applyHunk, diff, splitHunk } from '../../../tiptap/src/diff.ts';
import { openingOf, plainText, settle, teachMarkdown, wordsIn } from '../shared/text/markdown.ts';
import type { SongSource } from '../shared/text/music-input.ts';
import { bareNodes } from '../shared/text/nodes.ts';
import { keepWords } from '../shared/text/spell.ts';
import '../shared/text/temml.ts';

/** What stands around a block. Wide spaces are a paragraph set in, as Chinese is, and belong to it. */
const strip = (text: string): string => {
  let [from, to] = [0, text.length];
  while (from < to && ' \t\r\n'.includes(text[from]!)) from += 1;
  while (to > from && ' \t\r\n'.includes(text[to - 1]!)) to -= 1;
  return text.slice(from, to);
};

/** The name Tiptap's collaboration keeps the text under. */
const FIELD = 'default';
const MOST_STEPS = 60;

export class Texts {
  private extensions;
  readonly schema;
  readonly markup: Markup;
  private markdown: MarkdownManager;

  constructor(private sources: SongSource[]) {
    this.extensions = bareNodes(sources);
    this.schema = getSchema(this.extensions);
    this.markup = markupOf(this.extensions);
    this.markdown = new MarkdownManager({ extensions: this.extensions, markedOptions: { gfm: true, breaks: true } });
    teachMarkdown(this.markdown.instance);
    keepWords(this.markdown);
  }

  fragment = (doc: Y.Doc): Y.XmlFragment => doc.getXmlFragment(FIELD);

  read(doc: Y.Doc): ProseMirrorNode {
    const fragment = this.fragment(doc);
    if (!fragment.length) return this.schema.nodes.doc!.createAndFill()!;
    return yXmlFragmentToProseMirrorRootNode(fragment, this.schema);
  }

  html = (node: ProseMirrorNode): string => this.markup((node.toJSON() as JSONContent).content ?? []);

  /** Marks of our own come out as they are written, not with Markdown's backslashes. */
  private write(json: JSONContent): string {
    // A picture an item begins with goes on the item's own line.
    const markdown = strip(this.markdown.serialize({ type: 'doc', content: [json] })).replace(/^(\s*(?:[-*+]|\d+\.)(?: \[[ x]\])?) *\n+\s+(?=!\[)/gmu, '$1 ');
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

  /** Each block by itself, but for those that say nothing. */
  inBlocks = (node: ProseMirrorNode): string[] => this.blocks(node).map(({ markdown }) => (markdown.trim() ? markdown : '')).filter(Boolean);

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
      const stops = diff(was, node).reverse().flatMap((hunk) => splitHunk(was, hunk)).map((step) => (at = applyHunk(at, step)));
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
