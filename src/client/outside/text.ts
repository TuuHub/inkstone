// The text of a post from elsewhere, made into the blocks of this one.

import type { JSONContent } from '@tiptap/core';
import { DOMParser as ProseMirrorParser, Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import { updateYFragment } from '@tiptap/y-tiptap';
import type * as Y from 'yjs';

import type { Credit, PostFields } from '../../shared/model.ts';
import { checkDirective } from '../../shared/text/directives.ts';
import { embedOf } from '../../shared/text/embeds.ts';
import { markOf, type DirectiveGrammar } from '../../shared/text/grammar.ts';
import { plainText } from '../../shared/text/markdown.ts';
import { musicFromAddress } from '../../shared/text/music-input.ts';
import { bring, settleHeadings } from './bring.ts';
import { settleOffice } from './office.ts';

/** Fields a text itself spoke of, in marks that have a place of their own here. */
export interface Said { fields: Partial<PostFields>; credits: Credit[] }

// A Chinese keyboard's quotes around a value. Ones inside straight quotes are text.
const straight = (text: string) => text.replace(/=\s*[“”]([^“”]*)[“”]/gu, '="$1"').trim();

/**
 * Notes of whatever made the page: Pandoc, kramdown, GitHub, Hugo, Astro, Word.
 * Each has its own names, but in all of them the number leads to the note and
 * the note leads back to the number. Without the way back it is any other link.
 * `taken`: the names of notes there are where it goes.
 */
export function pairedNotes(root: ParentNode, make: Document, taken: Iterable<string> = []): void {
  const used = new Set(taken);
  const free = () => { let at = 1; while (used.has(String(at))) at += 1; return String(at); };
  const places = new Map([...root.querySelectorAll('[id], [name]')].map((element) => [element.id || element.getAttribute('name')!, element]));
  const to = (link: Element) => { const said = link.getAttribute('href')!.slice(1); try { return decodeURIComponent(said); } catch { return said; } };
  const links = [...root.querySelectorAll('a[href^="#"]')].filter((link) => to(link));
  const notes = new Map<Element, string>();
  for (const link of links) {
    const place = places.get(to(link));
    const note = place?.closest('li') ?? place?.closest('p, dd, div');
    if (!place || !note || note.contains(link)) continue;
    if (!notes.has(note)) {
      const from = [link, ...link.querySelectorAll('[id], [name]'), link.closest('sup')].flatMap((element) => [element?.id, element?.getAttribute('name')]).filter(Boolean);
      const back = [...note.querySelectorAll('a[href^="#"]')].filter((other) => from.includes(to(other)));
      const said = link.textContent.trim();
      // Two headings that lead to one another have more to say than a number.
      if (!back.length || said.length > 5) continue;
      const label = (to(link).match(/^(?:user-content-)?fn[:-]?(.+)$/u)?.[1] ?? said).replace(/[\s[\]()^]+/gu, '') || free();
      notes.set(note, used.has(label) ? free() : label);
      used.add(notes.get(note)!);
    }
    (link.closest('sup') ?? link).replaceWith(make.createTextNode(`[^${notes.get(note)}]`));
  }
  for (const [note, label] of notes) {
    note.querySelectorAll('a[href^="#"]').forEach((back) => { if (places.get(to(back)) && !note.contains(places.get(to(back))!)) (back.closest('sup') ?? back).remove(); });
    const line = make.createElement('p');
    line.append(`[^${label}]: `);
    const paragraphs = [...note.querySelectorAll('p')].filter((paragraph) => paragraph.textContent.trim() || paragraph.childElementCount);
    (paragraphs.length ? paragraphs : [note]).forEach((source, index) => {
      if (index) line.append(make.createElement('br'));
      line.append(...source.childNodes);
    });
    // The way back often stood behind a space.
    line.normalize();
    if (line.lastChild?.nodeType === 3) line.lastChild.textContent = line.lastChild.textContent!.trimEnd();
    const list = note.matches('li') ? note.parentElement : null;
    const box = list?.closest('.footnotes, [data-footnotes], [role="doc-endnotes"]');
    if (box?.previousElementSibling?.matches('hr')) box.previousElementSibling.remove();
    (box ?? list ?? note).before(line);
    note.remove();
    if (list && !list.children.length) {
      // What is left of the box is a line, or a title for those who hear the page.
      box?.querySelectorAll('hr, .sr-only').forEach((element) => element.remove());
      list.remove();
    }
  }
}

/** Rendered footnotes, back to the marks they are written with. */
function restoreFootnotes(root: ParentNode, make: Document): void {
  for (const reference of root.querySelectorAll('sup.footnote-ref')) {
    const target = reference.querySelector('a')?.getAttribute('href')?.match(/^#fn(.+)$/u)?.[1]?.replace(/:\d+$/u, '');
    if (target) reference.replaceWith(make.createTextNode(`[^${decodeURIComponent(target)}]`));
  }
  for (const section of root.querySelectorAll('section.footnotes')) {
    const notes = [...section.querySelectorAll('li')].map((item) => {
      item.querySelectorAll('.footnote-backref').forEach((back) => back.remove());
      const line = make.createElement('p');
      line.append(`[^${item.id.replace(/^fn/u, '')}]: `);
      const paragraphs = item.querySelectorAll('p');
      (paragraphs.length ? [...paragraphs] : [item]).forEach((source, index) => {
        if (index) line.append(make.createElement('br'));
        line.append(...source.childNodes);
      });
      return line;
    });
    if (section.previousElementSibling?.matches('hr.footnotes-sep')) section.previousElementSibling.remove();
    section.replaceWith(...notes);
  }
}

/** `a<br><br>b` is two paragraphs to a reader; make it two here. */
function splitParagraphs(root: ParentNode, make: Document): void {
  for (const paragraph of root.querySelectorAll('p')) {
    if (paragraph.closest('blockquote, figure, td, th')) continue;
    const nodes = [...paragraph.childNodes];
    const pieces: ChildNode[][] = [[]];
    const isBreak = (node: ChildNode | undefined) => node?.nodeName === 'BR';
    for (let index = 0; index < nodes.length; index += 1) {
      if (isBreak(nodes[index]) && isBreak(nodes[index + 1])) {
        while (isBreak(nodes[index + 1])) index += 1;
        pieces.push([]);
      } else pieces.at(-1)!.push(nodes[index]!);
    }
    if (pieces.length < 2) continue;
    paragraph.replaceWith(...pieces.filter((piece) => piece.length).map((piece) => {
      const next = make.createElement('p');
      next.append(...piece);
      return next;
    }));
  }
}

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

export function readHtml(html: string, schema: Schema, grammar: DirectiveGrammar): Said & { node: ProseMirrorNode } {
  const page = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  const { body } = page;
  const said = takeMarks(body, grammar);
  settleOffice(body);
  pairedNotes(body, page);
  restoreFootnotes(body, page);
  bring(body, { grammar, keep: true });
  splitParagraphs(body, page);
  // Editors leave empty paragraphs where a card was; they are gaps, not lines.
  for (const paragraph of body.querySelectorAll('p')) if (!paragraph.childElementCount && !paragraph.textContent.replace(/\u00A0/gu, ' ').trim()) paragraph.remove();
  settleHeadings(body, page);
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
const SHELL = /^(?:\s|<!--[\s\S]*?-->|<\/?(?:div|p|center|section|article|main|figure|span|picture|a|table|tbody|tr|td|font)\b[^>]*>)*$/iu;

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
