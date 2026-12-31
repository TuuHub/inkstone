// The text of a post from elsewhere, made into the blocks of this one.

import type { JSONContent } from '@tiptap/core';
import { DOMParser as ProseMirrorParser, Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import { updateYFragment } from '@tiptap/y-tiptap';
import type * as Y from 'yjs';

import type { Credit, PostFields } from '#core/shared/model.ts';
import { checkDirective } from '#core/shared/text/directives.ts';
import { markOf, type DirectiveGrammar } from '#core/shared/text/grammar.ts';
import { plainText } from '#text/markdown.ts';
import { musicFromAddress } from '#text/songs.ts';
import { embedOf } from '#import/embeds.ts';
import { settle } from '#import/settle.ts';

/** Fields a text itself spoke of, in marks that have a place of their own here. */
export interface Said { fields: Partial<PostFields>; credits: Credit[] }

// A Chinese keyboard's quotes around a value. Ones inside straight quotes are text.
const straight = (text: string) => text.replace(/=\s*[“”]([^“”]*)[“”]/gu, '="$1"').trim();

/** Marks that said something about the whole post, taken out of the text. */
function takeMarks(root: ParentNode, grammar: DirectiveGrammar): Said {
  const fields: Record<string, string> = {};
  const credits: Credit[] = [];
  // A mark may sit in a paragraph or, to keep an editor off its quotes, in a code block.
  for (const element of root.querySelectorAll('p, pre')) {
    const check = checkDirective(straight(element.textContent ?? ''), grammar);
    const moves = check.status === 'ok' ? grammar[check.directive.name]?.moves : undefined;
    if (check.status !== 'ok' || !moves) continue;
    const credit: Credit = { ai: '', note: '' };
    for (const [attribute, to] of Object.entries(moves)) {
      const value = check.directive.attributes[attribute] ?? '';
      if (to === 'credit.ai') credit.ai = value;
      else if (to === 'credit.note') credit.note = value;
      else if (value) fields[to] = value;
    }
    if (credit.ai) credits.push(credit);
    element.remove();
  }
  return { fields: fields as Partial<PostFields>, credits };
}

export function readHtml(html: string, schema: Schema, grammar: DirectiveGrammar, from?: { base: string; link: (address: string) => string }): Said & { node: ProseMirrorNode } {
  const { body } = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  if (from) for (const tag of body.querySelectorAll('[href], [src]')) {
    for (const key of ['href', 'src']) {
      const value = tag.getAttribute(key)?.trim();
      if (!value || /^(?:[a-z][\w+.-]*:|#)/iu.test(value)) continue;
      const url = URL.parse(value, from.base);
      if (url && /^https?:$/u.test(url.protocol)) tag.setAttribute(key, key === 'href' && !url.search ? from.link(url.href) : url.href);
    }
  }
  const said = takeMarks(body, grammar);
  settle(body, { mark: (address) => markOf(address, grammar), keep: true });
  return { ...said, node: ProseMirrorParser.fromSchema(schema).parse(body) };
}

/** Puts `node` in place of what a text holds. */
export const write = (doc: Y.Doc, node: ProseMirrorNode, origin: unknown = 'import') =>
  doc.transact(() => updateYFragment(doc, doc.getXmlFragment('default'), node, { mapping: new Map(), isOMark: new Map() } as never), origin);

/** What an address has to show when it stands on a line of its own. */
export function shownAs(address: string, grammar: DirectiveGrammar, songs = true): JSONContent | null {
  if (!/^https?:\/\/\S+$/iu.test(address.trim())) return null;
  const song = songs ? musicFromAddress(address) : null;
  if (song) return { type: 'music', attrs: { ...song } };
  const mark = markOf(address, grammar);
  if (mark) return { type: 'paragraph', content: [{ type: 'text', text: mark }] };
  const known = embedOf(address);
  return known ? { type: 'embed', attrs: { ...known } } : null;
}

/** Markdown that was read, with the markup and the bare addresses in it as blocks. */
export function settleMarkdown(content: JSONContent[], schema: Schema, grammar: DirectiveGrammar, songs = true): JSONContent[] {
  const shown = content.map((node) => (node.type === 'paragraph' ? shownAs(plainText(node), grammar, songs) ?? node : node));
  if (!shown.some((node) => JSON.stringify(node).includes('"htmlBlock"'))) return shown;
  const doc = ProseMirrorNode.fromJSON(schema, { type: 'doc', content: shown });
  return ((withoutMarkup(doc, schema, grammar) ?? doc).toJSON() as JSONContent).content!;
}

// Boxes opened in one piece of markup and closed in another hold nothing themselves.
const SHELL = /^(?:\s|<!--(?:(?!-->)[\s\S])*-->|<\/?(?:div|p|center|section|article|main|figure|span|picture|a|table|tbody|tr|td|font)\b[^>]*>)*$/iu;

/**
 * The same text with the markup it kept from an earlier import as blocks, or
 * null when there is nothing left to turn. What a block still cannot hold stays.
 */
export function withoutMarkup(node: ProseMirrorNode, schema: Schema, grammar: DirectiveGrammar): ProseMirrorNode | null {
  let turned = false;
  const turn = (json: JSONContent): JSONContent[] => {
    if (json.type === 'htmlBlock') {
      const html = String(json.attrs?.html ?? '');
      const { node: read } = readHtml(html, schema, grammar);
      const blocks = (read.toJSON() as JSONContent).content ?? [];
      const said = blocks.some((block) => block.type !== 'htmlBlock' && (block.type !== 'paragraph' || block.content?.length));
      if (!said && !SHELL.test(html)) return [json];
      turned = true;
      if (!said) return [];
      return blocks;
    }
    return [json.content ? { ...json, content: json.content.flatMap(turn) } : json];
  };
  const next = turn(node.toJSON() as JSONContent)[0]!;
  if (!turned) return null;
  if (!next.content?.length) next.content = [{ type: 'paragraph' }];
  const made = ProseMirrorNode.fromJSON(schema, next);
  made.check();
  return made;
}
