// A text as Markdown for whoever has never heard of the blocks here, such as an
// agent that reads a post. What only the writing knows, a name for a figure or
// the width of a picture, is gone; what it stands for is written out: the
// number, the work that is cited, the words under a picture.

import type { JSONContent } from '@tiptap/core';

import { pageOf } from '../../import/src/embeds.ts';
import { nameAt } from '../../import/src/names.ts';
import { bareUrl, type FileFace, type FileOptions, type Picture } from './cards.ts';
import { writeAddress, writePicture } from './containers.ts';
import { aboutFile } from './files.ts';
import { untrailed } from './html.ts';
import type { Paper } from './paper.ts';
import { lineOf } from './works.ts';

/** What stands for a block, of the blocks known here. `go` makes what lies in it ready. Null to leave the block to what is known here. */
export type Instead = (block: JSONContent, go: (blocks: JSONContent[]) => JSONContent[]) => JSONContent[] | null;

type Attrs = Record<string, unknown>;
const said = (value: unknown) => (typeof value === 'string' ? value : '');
export const words = (text: string, ...marks: NonNullable<JSONContent['marks']>): JSONContent[] => (text ? [{ type: 'text', text, ...(marks.length ? { marks } : {}) }] : []);
export const linked = (text: string, href: string): JSONContent[] => words(text, ...(href ? [{ type: 'link', attrs: { href } }] : []));
export const paragraph = (content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });
const BREAK: JSONContent = { type: 'hardBreak' };
/** With a line of its own for each that says something. */
const lines = (...all: JSONContent[][]): JSONContent[] => all.filter((line) => line.length).flatMap((line, index) => (index ? [BREAK, ...line] : line));
const plain = (node: JSONContent): string => node.text ?? (node.content ?? []).map(plain).join('');

/** Colours and lines under words, which Markdown has only as tags. */
const LEFT_OUT = new Set(['underline', 'highlight']);

/** Cells that reach over others leave them empty, so that each row has as many as the next. */
function squared(rows: JSONContent[]): JSONContent[] {
  const empty = (like: JSONContent): JSONContent => ({ type: like.type!, attrs: { ...like.attrs, colspan: 1, rowspan: 1 }, content: [paragraph([])] });
  const down = new Map<number, number>();
  return rows.map((row) => {
    const cells: JSONContent[] = [];
    const given = [...row.content ?? []];
    const like = given[0] ?? { type: 'tableCell' };
    for (let at = 0; given.length || (down.get(at) ?? 0) > 0; at += 1) {
      const left = down.get(at) ?? 0;
      if (left > 0) { down.set(at, left - 1); cells.push(empty(like)); continue; }
      const cell = given.shift()!;
      const { colspan = 1, rowspan = 1 } = (cell.attrs ?? {}) as { colspan?: number; rowspan?: number };
      cells.push({ ...cell, attrs: { ...cell.attrs, colspan: 1, rowspan: 1 } });
      if (rowspan > 1) down.set(at, rowspan - 1);
      for (let more = 1; more < colspan; more += 1) { at += 1; cells.push(empty(cell)); if (rowspan > 1) down.set(at, rowspan - 1); }
    }
    return { ...row, content: cells };
  });
}

const [HELD, END] = ['\uE018', '\uE019'];
/** Signs that whoever writes Markdown here puts as `&lt;`. Most of the time they can stand as they are, which reads better. */
const SIGNS: Record<string, string> = { '&': '\uE01A', '<': '\uE01B', '>': '\uE01C' };
const signed = (nodes: JSONContent[]): JSONContent[] => nodes.map((node) => {
  if (node.type === 'codeBlock') return node;
  const marks = node.marks?.map((mark) => (mark.type === 'link' ? { ...mark, attrs: { ...mark.attrs, href: said(mark.attrs?.href).replace(/[\s<>]/gu, encodeURIComponent) } } : mark));
  const isCode = marks?.some(({ type }) => type === 'code');
  return { ...node, ...(marks ? { marks } : {}), ...(node.text && !isCode ? { text: node.text.replace(/[&<>]/gu, (sign) => SIGNS[sign]!) } : {}), ...(node.content ? { content: signed(node.content) } : {}) };
});
const unsigned = (markdown: string): string => markdown
  .replace(/\uE01A(#?\w+;)?/gu, (_, name = '') => `${name ? '&amp;' : '&'}${name}`)
  .replace(/\uE01B(?=([a-z/!?])?)/giu, (_, next?: string) => (next ? '\\<' : '<'))
  .replace(/^([ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)*)\uE01C/gmu, '$1\\>').replace(/\uE01C/gu, '>');

/** The same text of nothing but what any Markdown has, and `written`, which puts in what must not be escaped. */
export function cleaned(content: JSONContent[], paper: Paper, { files, instead }: { files?: Partial<FileOptions>; instead?: Instead } = {}): { blocks: JSONContent[]; written: (markdown: string) => string } {
  const held: string[] = [];
  const raw = (markdown: string): JSONContent[] => words(`${HELD}${held.push(markdown) - 1}${END}`);
  const picture = ({ src, alt }: { src: string; alt: string }, href = '') => raw(href ? `[${writePicture(src, alt)}](${writeAddress(href)})` : writePicture(src, alt));
  /** What stands under a figure, with its number. */
  const under = (attrs: Attrs, content: JSONContent[] = []): JSONContent[] => {
    const number = paper.numberOf(attrs.label);
    return [...(number ? words(number, { type: 'bold' }) : []), ...(number && content.length ? words(' ') : []), ...inline(content)];
  };
  const inline = (nodes: JSONContent[]): JSONContent[] => nodes.flatMap((node): JSONContent[] => {
    if (node.type === 'cite') return raw(paper.said(node.attrs?.to));
    const marks = node.marks?.filter(({ type }) => !LEFT_OUT.has(type));
    // An address that is its own words.
    if (marks?.length === 1 && marks[0]!.type === 'link' && marks[0]!.attrs?.href === node.text && /^https?:[^\s<>]+$/u.test(node.text!)) return raw(`<${node.text!}>`);
    return [node.marks ? { ...node, marks } : node];
  });

  type Go = (blocks: JSONContent[]) => JSONContent[];
  const known = (node: JSONContent, go: Go): JSONContent[] => {
    const attrs = (node.attrs ?? {}) as Attrs;
    const inside = node.content ?? [];
    const src = said(attrs.src);
    switch (node.type) {
      case 'figure': return [paragraph(lines(picture({ src, alt: said(attrs.alt) }, said(attrs.href)), under(attrs, inside)))];
      case 'gallery': return [paragraph(lines(...(attrs.pictures as Picture[] ?? []).flatMap((one) => [picture(one), words(one.said ?? '')]), under(attrs, inside)))];
      case 'video': return [paragraph(lines(linked('Video', src), under(attrs, inside)))];
      case 'audio': return [paragraph(linked(plain(node).trim() || 'Audio', src))];
      case 'file': {
        const face = attrs as unknown as FileFace;
        const name = face.name || nameAt(src);
        const about = aboutFile(face);
        const title = plain(node).trim() || name;
        return [paragraph([...linked(title, files?.link?.(src, name) ?? src), ...(about && about !== title ? words(` (${about})`) : [])])];
      }
      case 'bookmark': {
        const url = said(attrs.url);
        return [paragraph(lines(linked(said(attrs.title) || bareUrl(url), url), words(said(attrs.description)), inline(inside)))];
      }
      case 'embed': return [paragraph(lines(linked(said(attrs.title) || bareUrl(pageOf(src)), pageOf(src)), under(attrs, inside)))];
      case 'callout': return [{ type: 'blockquote', content: [paragraph([...words(said(attrs.emoji) && `${said(attrs.emoji)} `), ...inline(inside)])] }];
      case 'toggle': return [...(said(attrs.summary) ? [paragraph(words(said(attrs.summary), { type: 'bold' }))] : []), ...go(inside)];
      case 'button': return [paragraph(linked(plain(node).trim() || bareUrl(said(attrs.href)), said(attrs.href)))];
      case 'equation': {
        const place = paper.places.get(said(attrs.label));
        const tex = said(attrs.tex);
        return [{ type: 'equation', attrs: { tex: place && !tex.includes('\\tag') ? `${tex} \\tag{${place.n}}` : tex, label: '' } }];
      }
      case 'references': return paper.list.length ? [{
        type: paper.style === 'numbers' ? 'orderedList' : 'bulletList',
        content: paper.list.map((work) => {
          const { before, title, href, venue, after } = lineOf(work);
          const rest = venue || !after ? after : ` ${after.replace(/^[, ]+/u, '')}`;
          return { type: 'listItem', content: [paragraph([...words(before), ...linked(title, href), ...words(venue ? '. ' : '.'), ...words(venue, { type: 'italic' }), ...words(rest), ...words(venue || after ? '.' : '')])] };
        }),
      }] : [];
      case 'table': {
        const number = paper.numberOf(attrs.label);
        const over = [...words(number, { type: 'bold' }), ...words(number && said(attrs.caption) ? ' ' : ''), ...words(said(attrs.caption))];
        const from = held.length;
        const rows = squared(inside.map((row) => ({ ...row, content: (row.content ?? []).map((cell) => ({ ...cell, content: go(cell.content ?? []) })) })));
        // A bar would end the cell.
        for (let at = from; at < held.length; at += 1) held[at] = held[at]!.replace(/(?<!\\)\|/gu, '\\|');
        return [...(over.length ? [paragraph(over)] : []), { ...node, attrs: { ...attrs, caption: '', label: '' }, content: rows }];
      }
      case 'htmlBlock': return [paragraph(raw(said(attrs.html)))];
      case 'codeBlock': case 'horizontalRule': return [node];
      case 'paragraph': case 'heading': return [{ ...node, attrs: { ...attrs, align: null, label: '' }, content: inline(inside) }];
      case 'listItem': case 'taskItem': {
        // An item has to begin with a line. One that began with a picture has that now.
        const [first, ...rest] = go(inside);
        return [{ ...node, content: first?.type === 'paragraph' && !first.content?.length && rest[0]?.type === 'paragraph' ? rest : [first ?? paragraph([]), ...rest] }];
      }
      // A song nobody told of, and whatever else says all it is by itself.
      default: return [node.content ? { ...node, content: go(inside) } : node];
    }
  };
  // Words that a block came out as are words, also where they look like another block.
  const made: Go = (blocks) => blocks.flatMap((node) => known(node, made));
  const all: Go = (blocks) => blocks.flatMap((node) => { const other = instead?.(node, all); return other ? made(other) : known(node, all); });

  const heads = paper.heads.values();
  const blocks = untrailed(content).flatMap((node) => {
    const done = all([node]);
    if (node.type !== 'heading') return done;
    const number = heads.next().value?.number;
    return number ? done.map((one) => ({ ...one, content: [...words(`${number} `), ...one.content ?? []] })) : done;
  });
  return { blocks: signed(blocks), written: (markdown) => unsigned(markdown).replace(new RegExp(`${HELD}(\\d+)${END}`, 'gu'), (_, at: string) => held[Number(at)]!) };
}
