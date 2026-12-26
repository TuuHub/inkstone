// Markdown for whoever reads and knows nothing of the blocks here, such as an
// agent. A text says most of it by itself (text/clean.ts). A block that somebody
// defined says it with what it gives to feeds: plain words, pictures and links,
// which are read here as the text they are.

import type { JSONContent } from '@tiptap/core';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

import { linked, paragraph, words, type Instead } from '../../../text/src/clean.ts';
import { blockIn, drawFound, type Blocks } from '../shared/blocks/draw.ts';
import type { Song } from '../shared/outside.ts';
import { widgetPage } from '../shared/text/widgets.ts';

type Tree = DefaultTreeAdapterMap['childNode'];
type Marks = NonNullable<JSONContent['marks']>;

const MARK: Record<string, string> = { b: 'bold', strong: 'bold', i: 'italic', em: 'italic', cite: 'italic', s: 'strike', del: 'strike', code: 'code', kbd: 'code', samp: 'code' };
/** Nothing of these is said. */
const SILENT = new Set(['script', 'style', 'template', 'noscript', 'head', 'title', 'colgroup']);
const HOLDS = new Set(['address', 'article', 'aside', 'body', 'caption', 'center', 'dd', 'details', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'header', 'li', 'main', 'nav', 'p', 'section', 'summary']);

/** Where the text inside a block stands in its markup. */
const HERE = '\uE002';

/** Markup as blocks of a text, as far as Markdown has something for it. `here`: what stands where `HERE` is. */
export function blocksIn(html: string, here: () => JSONContent[] = () => []): JSONContent[] {
  const read = (nodes: Tree[]): JSONContent[] => {
    const blocks: JSONContent[] = [];
    let line: JSONContent[] = [];
    const end = () => {
      while (line[0]?.type === 'hardBreak') line.shift();
      while (line.at(-1)?.type === 'hardBreak') line.pop();
      if (line[0]?.text) line[0] = { ...line[0], text: line[0].text.trimStart() };
      const last = line.length - 1;
      if (line[last]?.text) line[last] = { ...line[last], text: line[last]!.text!.trimEnd() };
      line = line.filter((one) => one.type !== 'text' || one.text);
      if (line.length) blocks.push(paragraph(line));
      line = [];
    };
    const put = (...more: JSONContent[]) => { end(); blocks.push(...more); };
    const walk = (node: Tree, marks: Marks): void => {
      if (node.nodeName === '#text') {
        const [before = '', ...after] = (node as DefaultTreeAdapterMap['textNode']).value.replace(/[^\S\u00a0\u3000]+/gu, ' ').split(HERE);
        const say = (text: string) => line.push(...words(line.at(-1)?.text?.endsWith(' ') ? text.trimStart() : text, ...marks));
        say(before);
        for (const text of after) { put(...here()); say(text); }
        return;
      }
      if (!('tagName' in node)) return;
      const { tagName: tag, childNodes } = node;
      const has = (name: string) => node.attrs.find((one) => one.name === name)?.value.trim() ?? '';
      const inside = (more: Marks = marks) => { for (const child of childNodes) walk(child, more); };
      if (SILENT.has(tag)) return;
      if (tag === 'br') { line.push({ type: 'hardBreak' }); return; }
      if (tag === 'hr') { put({ type: 'horizontalRule' }); return; }
      if (tag === 'svg') { line.push(...words(has('aria-label') || wordsOf(childNodes.filter((child) => child.nodeName === 'title')), ...marks)); return; }
      if (tag === 'img') { if (has('src')) put({ type: 'figure', attrs: { src: has('src'), alt: has('alt') } }); return; }
      if (tag === 'iframe') { if (has('src')) put({ type: 'embed', attrs: { src: has('src'), title: has('title') } }); return; }
      if (tag === 'video' || tag === 'audio') {
        const src = has('src') || childNodes.flatMap((child) => ('tagName' in child && child.tagName === 'source' ? child.attrs.filter(({ name }) => name === 'src').map(({ value }) => value) : []))[0];
        if (src) put({ type: tag, attrs: { src } });
        return;
      }
      if (tag === 'pre') { put({ type: 'codeBlock', attrs: { language: null }, content: words(wordsOf(childNodes)) }); return; }
      if (tag === 'blockquote') { put({ type: 'blockquote', content: read(childNodes) }); return; }
      if (tag === 'ul' || tag === 'ol') {
        const items = childNodes.flatMap((child) => ('tagName' in child && child.tagName === 'li' ? [{ type: 'listItem', content: starting(read(child.childNodes)) }] : []));
        if (items.length) put({ type: tag === 'ol' ? 'orderedList' : 'bulletList', content: items });
        return;
      }
      if (tag === 'table') {
        const [over, rows] = [childNodes.filter((child) => child.nodeName === 'caption'), rowsIn(childNodes)];
        put(...read(over), ...(rows.length ? [{ type: 'table', content: rows.map((row) => ({ type: 'tableRow', content: row.map((cell) => ({ type: cell.tagName === 'th' ? 'tableHeader' : 'tableCell', attrs: spanOf(cell), content: starting(read(cell.childNodes)) })) })) }] : []));
        return;
      }
      if (/^h[1-6]$/u.test(tag)) { end(); inside(); if (line.length) { const { content } = paragraph(line); line = []; blocks.push({ type: 'heading', attrs: { level: Math.max(2, Number(tag[1])) }, content }); } return; }
      if (HOLDS.has(tag)) { end(); inside(); end(); return; }
      if (tag === 'a' && /^(?:https?:|mailto:|\/|#)/iu.test(has('href'))) {
        // A card is a link around whole blocks: its words are the link, and a picture in it stands by itself.
        const said = wordsOf(childNodes).replace(/\s+/gu, ' ').trim();
        const isPlain = childNodes.every((child) => !('tagName' in child) || MARK[child.tagName] || child.tagName === 'span');
        if (isPlain) inside([...marks, { type: 'link', attrs: { href: has('href') } }]);
        else line.push(...linked(said || has('href'), has('href')));
        return;
      }
      if (tag === 'q') { line.push(...words('“', ...marks)); inside(); line.push(...words('”', ...marks)); return; }
      inside(MARK[tag] && !marks.some(({ type }) => type === MARK[tag]) ? [...marks, { type: MARK[tag] }] : marks);
    };
    for (const node of nodes) walk(node, []);
    end();
    return blocks;
  };
  return read(parseFragment(html).childNodes);
}
const wordsOf = (nodes: Tree[]): string => nodes.map((node): string => ('value' in node ? node.value : 'childNodes' in node && !SILENT.has(node.nodeName) ? (node.nodeName === 'br' ? '\n' : wordsOf(node.childNodes)) : '')).join('');
/** An item of a list and a cell begin with a line of words. */
const starting = (blocks: JSONContent[]): JSONContent[] => (blocks[0]?.type === 'paragraph' ? blocks : [paragraph([]), ...blocks]);
type Element = DefaultTreeAdapterMap['element'];
const rowsIn = (nodes: Tree[]): Element[][] => nodes.flatMap((node): Element[][] => (!('tagName' in node) ? [] : node.tagName === 'tr' ? [node.childNodes.filter((cell): cell is Element => cell.nodeName === 'td' || cell.nodeName === 'th')] : /^t(?:head|body|foot)$/u.test(node.tagName) ? rowsIn(node.childNodes) : []));
const spanOf = ({ attrs }: Element) => { const count = (name: string) => Math.min(100, Math.max(1, Number.parseInt(attrs.find((one) => one.name === name)?.value ?? '', 10) || 1)); return { colspan: count('colspan'), rowspan: count('rowspan') }; };

/** What stands for the blocks that only Inkstone knows. */
export const insteadOf = (blocks: Blocks, song: (id: string, source: string | null) => Partial<Song> | null): Instead => (node, go) => {
  if (node.type === 'htmlBlock') return blocksIn(String(node.attrs?.html ?? ''));
  if (node.type === 'widget') {
    return [{ ...node, type: 'embed', attrs: { ...node.attrs, src: widgetPage(String(node.attrs?.src ?? '')) } }];
  }
  const found = blockIn(node, blocks);
  if (!found) return null;
  const { inside, ...said } = found;
  const { plain } = drawFound({ ...said, ...(inside ? { inside: [] } : {}) }, blocks, { markup: () => HERE, song, css: new Map() });
  return blocksIn(plain, () => go(inside ?? []));
};
