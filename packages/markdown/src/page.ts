// A post as one page of Markdown, as an agent gets it: what it is, whose and
// from where on top, then the text, and whose it is once more at the end, since
// a long page is often read in parts. No editor and no parser comes with it.

import { parseAccept } from 'hono/utils/accept';
import type { ListItem, PhrasingContent, RootContent } from 'mdast';

import { link, text, write } from './write.ts';

/** What is said of a post around its text. */
export interface Said {
  title: string;
  description?: string;
  authors?: { name: string; url?: string }[];
  /** ISO 8601. */
  published?: string;
  updated?: string;
  /** Where people read it. */
  url?: string | null;
  lang?: string;
  /** The same in other languages. */
  others?: { lang: string; url: string }[];
  tags?: string[];
  /** Whom the rest of it is for, where this is only the beginning. */
  access?: 'public' | 'members' | 'paid';
  cover?: { src: string; alt?: string; caption?: string } | null;
}

/** To the minute, with its zone: which day that was depends on where somebody is. */
const time = (iso: string) => iso.replace(/:\d\d(?:\.\d+)?Z$/u, 'Z');
const line = (words: string) => text(words.replace(/\s+/gu, ' ').trim());
const paragraph = (...children: PhrasingContent[]): RootContent => ({ type: 'paragraph', children });
const listOf = (items: PhrasingContent[][]): RootContent => ({ type: 'list', spread: false, children: items.map((children): ListItem => ({ type: 'listItem', spread: false, children: [{ type: 'paragraph', children }] })) });
const between = (all: PhrasingContent[]) => all.flatMap((one, index) => (index ? [text(', '), one] : [one]));
const writeAll = (...children: RootContent[]) => write({ type: 'root', children });

export function documentOf({ title, description, authors = [], published, updated, url, lang, others = [], tags = [], access = 'public', cover }: Said, markdown: string): string {
  const by = between(authors.filter(({ name }) => name).map((author) => (/^https?:/u.test(author.url ?? '') ? link(author.name, author.url!) : line(author.name))));
  const facts = ([
    ['Author', by],
    ['Published', published ? [text(time(published))] : []],
    ['Updated', updated && updated !== published ? [text(time(updated))] : []],
    ['Original', url ? [link(url, url)] : []],
    ['Language', lang ? [text(lang)] : []],
    ['Also in', between(others.map((other) => link(other.lang, other.url)))],
    ['Tags', between(tags.map(line))],
    ['Access', access === 'public' ? [] : [text(`This is the beginning. The rest is for ${access === 'paid' ? 'paying readers' : 'readers who signed up'}.`)]],
  ] satisfies [string, PhrasingContent[]][]).flatMap(([name, value]) => (value.length ? [[text(`${name}: `), ...value]] : []));
  const top = writeAll(
    ...(title ? [{ type: 'heading', depth: 1, children: [line(title)] } as RootContent] : []),
    ...(description ? [{ type: 'blockquote', children: [paragraph(line(description))] } as RootContent] : []),
    ...(facts.length ? [listOf(facts)] : []),
    ...(cover?.src ? [paragraph({ type: 'image', url: cover.src, alt: cover.alt }, ...(cover.caption ? [{ type: 'break' } as const, line(cover.caption)] : []))] : []),
  );
  const credit = [...(by.length ? [text('By '), ...by, text('. ')] : []), ...(url ? [text('The original is at '), link(url, url), text('.')] : [])];
  return `${[top, markdown.trim(), credit.length && writeAll({ type: 'thematicBreak' }, paragraph(...credit))].filter(Boolean).join('\n\n')}\n`;
}

/** A list of pages for agents, as https://llmstxt.org has it. */
export const indexOf = ({ title, parts }: { title: string; parts: { title: string; pages: { title: string; url: string; description?: string }[] }[] }): string => `${writeAll(
  { type: 'heading', depth: 1, children: [line(title)] },
  ...parts.filter(({ pages }) => pages.length).flatMap((part): RootContent[] => [
    { type: 'heading', depth: 2, children: [line(part.title)] },
    listOf(part.pages.map((page) => [link(page.title || page.url, page.url), ...(page.description ? [text(': '), line(page.description)] : [])])),
  ]),
)}\n`;

/** Whether somebody would rather have Markdown than a page. Browsers never say so, and whoever takes anything gets the page. */
export const wantsMarkdown = (accept: string | null | undefined): boolean =>
  parseAccept((accept ?? '').toLowerCase()).find(({ type, q }) => q > 0 && (type === 'text/markdown' || type === 'text/html'))?.type === 'text/markdown';

/** About as many tokens as a model counts: one for a Chinese, Japanese or Korean letter, one for four of the rest. */
const tokensOf = (text: string): number => {
  const east = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  return east + Math.ceil(([...text].length - east) / 4);
};

/** What goes with such a page. `isHidden`: search engines are to leave it out. */
export const headersOf = (markdown: string, { url, isHidden = false }: { url?: string | null; isHidden?: boolean } = {}): Record<string, string> => ({
  'Content-Type': 'text/markdown; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Accept',
  // About as many as a model counts, so that an agent knows before it reads.
  'X-Markdown-Tokens': String(tokensOf(markdown)),
  ...(url ? { Link: `<${encodeURI(decode(url))}>; rel="canonical"` } : {}),
  ...(isHidden ? { 'X-Robots-Tag': 'noindex' } : {}),
});
const decode = (url: string) => { try { return decodeURI(url); } catch { return url; } };
