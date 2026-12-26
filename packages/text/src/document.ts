// A post as one page of Markdown, as an agent gets it: what it is, whose and
// from where on top, then the text, and whose it is once more at the end, since
// a long page is often read in parts. It needs nothing but what it is given.

import { writeAddress, writePicture } from './containers.ts';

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
  cover?: { src: string; alt?: string; caption?: string } | null;
}

/** To the minute, with its zone: which day that was depends on where somebody is. */
const time = (iso: string) => iso.replace(/:\d\d(?:\.\d+)?Z$/u, 'Z');
const line = (text: string) => text.replace(/\s+/gu, ' ').trim();
/** Words that stand by themselves, and are to stay words. */
const plain = (text: string) => line(text).replace(/[\\`*_[\]<]/gu, '\\$&');
const link = (text: string, url?: string | null) => (url ? `[${plain(text)}](${writeAddress(url)})` : plain(text));

export function documentOf({ title, description, authors = [], published, updated, url, lang, others = [], tags = [], cover }: Said, text: string): string {
  const by = authors.filter(({ name }) => name).map((author) => link(author.name, /^https?:/u.test(author.url ?? '') ? author.url : null)).join(', ');
  const facts = [
    by && `Author: ${by}`,
    published && `Published: ${time(published)}`,
    updated && updated !== published && `Updated: ${time(updated)}`,
    url && `Original: <${url}>`,
    lang && `Language: ${lang}`,
    others.length && `Also in: ${others.map((other) => link(other.lang, other.url)).join(', ')}`,
    tags.length && `Tags: ${tags.map(plain).join(', ')}`,
  ].filter(Boolean).map((fact) => `- ${fact as string}`).join('\n');
  const credit = [by && `By ${by}.`, url && `The original is at <${url}>.`].filter(Boolean).join(' ');
  return `${[
    title && `# ${plain(title)}`, description && `> ${plain(description)}`, facts,
    cover?.src && [writePicture(cover.src, cover.alt ?? ''), cover.caption && plain(cover.caption)].filter(Boolean).join('  \n'),
    text.trim(), credit && `---\n\n${credit}`,
  ].filter(Boolean).join('\n\n')}\n`;
}

/** A list of pages for agents, as https://llmstxt.org has it. */
export const indexOf = ({ title, parts }: { title: string; parts: { title: string; pages: { title: string; url: string; description?: string }[] }[] }): string =>
  `${[`# ${plain(title)}`, ...parts.filter(({ pages }) => pages.length).map((part) => `## ${plain(part.title)}\n\n${part.pages.map((page) => `- ${link(page.title || page.url, page.url)}${page.description ? `: ${line(page.description)}` : ''}`).join('\n')}`)].join('\n\n')}\n`;

/** Whether somebody would rather have Markdown than a page. Browsers never say so, and whoever takes anything gets the page. */
export function wantsMarkdown(accept: string | null | undefined): boolean {
  const wanted = new Map((accept ?? '').toLowerCase().split(',').map((one) => {
    const [type = '', ...more] = one.split(';').map((part) => part.trim());
    const said = Number.parseFloat(more.find((part) => part.startsWith('q='))?.slice(2) ?? '1');
    return [type, Number.isFinite(said) ? said : 0];
  }));
  const markdown = wanted.get('text/markdown') ?? 0;
  return markdown > 0 && markdown >= (wanted.get('text/html') ?? 0);
}

/** What goes with such a page. `isHidden`: search engines are to leave it out. */
export const headersOf = (markdown: string, { url, isHidden = false }: { url?: string | null; isHidden?: boolean } = {}): Record<string, string> => ({
  'Content-Type': 'text/markdown; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Accept',
  // About as many as a model counts, so that an agent knows before it reads.
  'X-Markdown-Tokens': String(tokensIn(markdown)),
  ...(url ? { Link: `<${encodeURI(decode(url))}>; rel="canonical"` } : {}),
  ...(isHidden ? { 'X-Robots-Tag': 'noindex' } : {}),
});
const decode = (url: string) => { try { return decodeURI(url); } catch { return url; } };
const tokensIn = (text: string): number => { const wide = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/gu)?.length ?? 0; return Math.ceil(wide + (text.length - wide) / 4); };
