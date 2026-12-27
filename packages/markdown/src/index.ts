// A page of HTML as Markdown for whoever reads it and has never heard of the
// blocks in it, such as an agent. unified's tools do the reading and the writing.
// What is said here is only what cards, formulas and notes come to in words.

import type { Element } from 'hast';
import { fromParse5 } from 'hast-util-from-parse5';
import { defaultHandlers, toMdast, type Handle, type State } from 'hast-util-to-mdast';
import { toText } from 'hast-util-to-text';
import type { Code, Link, ListItem, Nodes, Paragraph, Root, RootContent } from 'mdast';
import { parseFragment } from 'parse5';

import { bareUrl, pageOf } from '../../import/src/embeds.ts';
import { link, text, write } from './write.ts';

const line = (words: string) => words.replace(/\s+/gu, ' ').trim();
const said = (node: Element | null | undefined) => (node ? line(toText(node)) : '');
const has = (node: Element, name: string) => String(node.properties[name] ?? '');
const isA = (node: Element, name: string) => Array.isArray(node.properties.className) && node.properties.className.includes(name);
/** The first in it, itself among them, that is what is asked for. */
function first(node: Element, is: (one: Element) => boolean): Element | undefined {
  if (is(node)) return node;
  for (const child of node.children) {
    const found = child.type === 'element' ? first(child, is) : undefined;
    if (found) return found;
  }
  return undefined;
}
const named = (name: string) => (node: Element) => node.tagName === name;
const classed = (...names: string[]) => (node: Element) => names.some((name) => isA(node, name));
const flow = (state: State, node: Element) => state.toFlow(state.all(node)) as RootContent[];
const isParagraph = (node: Nodes): node is Paragraph => node.type === 'paragraph';

const SAFE = new Set(['http:', 'https:', 'mailto:', 'tel:']);
/** Somewhere to go to. A place within the page is not there any more, and a script never was one. */
const leads = (href: string) => Boolean(href) && !href.startsWith('#') && SAFE.has(URL.parse(href, 'https://example.com')?.protocol ?? '');

const texOf = (node: Element) => said(first(node, (one) => one.tagName === 'annotation' && one.properties.encoding === 'application/x-tex')) || has(node, 'alttext');

const all: Handle = (state, node) => state.all(node);
const media = (name: string): Handle => (_state, node) => {
  const src = has(node, 'src') || has(first(node, (one) => one.tagName === 'source' && one.properties.src !== undefined) ?? node, 'src');
  return src ? link(has(node, 'title') || name, src) : undefined;
};

const handlers: Record<string, Handle> = {
  a(state, node: Element) {
    const href = has(node, 'href');
    if (!leads(href)) return state.all(node);
    const [title, about] = [classed('kg-bookmark-title', 'kg-file-card-title'), classed('kg-bookmark-description', 'kg-file-card-metadata')].map((is) => said(first(node, is)));
    const [only, more] = flow(state, node);
    if (!title && only && isParagraph(only) && !more) return { type: 'link', url: href, children: only.children } as Link;
    // A card is a link around whole blocks. A picture in it is only there to be looked at.
    const words = title || said(node) || bareUrl(href);
    return [link(words, href), ...(about && about !== words ? [{ type: 'break' } as const, text(about)] : [])];
  },
  div(state, node: Element) {
    const words = isA(node, 'kg-callout-card') && first(node, classed('kg-callout-text'));
    if (words) {
      const emoji = said(first(node, classed('kg-callout-emoji')));
      return { type: 'blockquote', children: state.toFlow([...(emoji ? [text(`${emoji} `)] : []), ...state.all(words)]) } as RootContent;
    }
    const sound = isA(node, 'kg-audio-card') && first(node, named('audio'));
    if (sound) return { type: 'paragraph', children: [link(said(first(node, classed('kg-audio-title'))) || 'Audio', has(sound, 'src'))] };
    const tex = isA(node, 'math') && texOf(node);
    if (tex) {
      const number = said(first(node, classed('math-number'))).replace(/^\(|\)$/gu, '');
      return { type: 'math', value: `${tex}${number && !tex.includes('\\tag') ? ` \\tag{${number}}` : ''}` };
    }
    return defaultHandlers.div(state, node);
  },
  figure(state, node: Element) {
    const inside = flow(state, node);
    const code = inside.find((one): one is Code => one.type === 'code');
    const caption = said(first(node, named('figcaption')));
    if (code && caption) return { ...code, lang: code.lang || 'text', meta: `title=${JSON.stringify(caption)}` };
    // What stands under a picture stays with it.
    return inside.every(isParagraph) ? { type: 'paragraph', children: inside.flatMap(({ children }, index) => (index ? [{ type: 'break' } as const, ...children] : children)) } : inside;
  },
  iframe(_state, node: Element) {
    const page = pageOf(has(node, 'src'));
    return leads(page) ? link(line(has(node, 'title')) || bareUrl(page), page) : undefined;
  },
  li(state, node: Element) {
    const item = defaultHandlers.li(state, node) as ListItem;
    // Only one that says more than a line and a list under it needs room.
    return { ...item, spread: item.children.some((child, index) => index > 0 && child.type !== 'list') };
  },
  math(_state, node: Element) {
    const value = texOf(node);
    return value ? { type: has(node, 'display') === 'block' ? 'math' : 'inlineMath', value } as RootContent : text(said(node));
  },
  ol(state, node: Element) {
    if (!isA(node, 'notes')) return defaultHandlers.ol(state, node);
    return node.children.flatMap((note) => (note.type === 'element' && has(note, 'id').startsWith('fn') ? [{
      type: 'footnoteDefinition' as const, identifier: has(note, 'id').slice(2),
      children: state.toFlow(state.all({ ...note, children: note.children.filter((child) => child.type !== 'element' || !has(child, 'href').startsWith('#ref')) })) as Paragraph[],
    }] : []));
  },
  p(state, node: Element) {
    // A block that only the site knows is one mark by itself, and stays that.
    const value = toText(node);
    return /^\[!\w[^]*\]$/u.test(value) ? { type: 'paragraph', children: [{ type: 'html', value }] } : defaultHandlers.p(state, node);
  },
  span(state, node: Element) {
    // The number of a heading, whatever space stands after it.
    if (node.properties.dataNumber !== undefined) return text(`${said(node)} `);
    // `[1, 2]`, which nobody could take for a link.
    return isA(node, 'cite') ? { type: 'html', value: said(node) } : state.all(node);
  },
  summary: (state, node: Element) => ({ type: 'paragraph', children: [{ type: 'strong', children: state.all(node) as Paragraph['children'] }] }),
  sup(state, node: Element) {
    const note = has(first(node, named('a')) ?? node, 'href').match(/^#fn(.+)$/u)?.[1];
    return note ? { type: 'footnoteReference', identifier: note } : state.all(node);
  },
  svg: (_state, node: Element) => { const words = line(has(node, 'ariaLabel')) || said(first(node, named('title'))); return words ? text(words) : undefined; },
  table(state, node: Element) {
    const caption = first(node, named('caption'));
    return [...(caption ? [{ type: 'paragraph', children: state.all(caption) } as Paragraph] : []), defaultHandlers.table(state, node)] as RootContent[];
  },
  caption: () => undefined,
  noscript: () => undefined,
  audio: media('Audio'),
  video: media('Video'),
  // Markdown has no lines under words and no colours behind them.
  mark: all,
  u: all,
};

/** The words, pictures and links of some HTML as Markdown that GitHub reads, formulas as TeX. */
export const markdownOf = (html: string): string => write(toMdast(fromParse5(parseFragment(html)), { handlers }) as Root);

export { documentOf, headersOf, indexOf, wantsMarkdown, type Said } from './page.ts';
