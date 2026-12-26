// A passage somebody copied to quote it, with where it is from: a link that
// leads to words on a page, as Safari and Chrome make them, and what Apple Books
// puts under an excerpt. Both are pasted as a quote with its source.

import type { JSONContent } from '@tiptap/core';

export interface Excerpt {
  /** A paragraph each. */
  words: string[];
  by?: string;
  title?: string;
  address?: string;
}

export const hostOf = (address: string): string => URL.parse(address)?.hostname.replace(/^www\./u, '') ?? address;

/** `https://…#:~:text=words`. Of a long passage it has only the first and the last words, which is no quote. */
function byLink(text: string): Excerpt | null {
  if (!/^https?:\/\/\S+$/iu.test(text)) return null;
  const [, said] = text.split(':~:');
  if (!said || !URL.parse(text)) return null;
  const words: string[] = [];
  for (const part of said.split('&')) {
    if (!part.startsWith('text=')) continue;
    // `before-,first words,last words,-after`
    const own = part.slice(5).split(',').filter((each, at, all) => !(at === 0 && all.length > 1 && each.endsWith('-')) && !(at > 0 && at === all.length - 1 && each.startsWith('-')));
    if (own.length !== 1) return null;
    try { words.push(decodeURIComponent(own[0]!).trim()); } catch { return null; }
  }
  return words.length && words.every(Boolean) ? { words, address: text } : null;
}

const FROM = /^(?:Excerpt From|(?:摘录|摘錄|節錄|摘)(?:来自|來自|自)|抜粋(?:元)?)\s*[:：]?\s*(.*)$/iu;
const RIGHTS = /copyright|版权|版權|著作権/iu;
const BOOKS = /^https?:\/\/(?:books|itunes)\.apple\.com\/\S+$/iu;
const QUOTED = /^[“"「『]([\s\S]+)[”"」』]$/u;

/** Under the words: `Excerpt From`, the title, who wrote it, sometimes an address, and whose the words are. */
function byBooks(text: string): Excerpt | null {
  const lines = text.split('\n').map((line) => line.trim());
  const at = lines.findLastIndex((line) => FROM.test(line));
  if (at < 1) return null;
  const under = [FROM.exec(lines[at]!)![1]!, ...lines.slice(at + 1)].flatMap((line) => line.split(/\s+(?=https?:\/\/)/u)).filter(Boolean);
  const address = under.find((line) => BOOKS.test(line));
  const rest = under.filter((line) => !RIGHTS.test(line) && line !== address);
  // Only what the program itself says there: `Excerpt from` can be anybody's words.
  if (rest.length === under.length || !rest.length || rest.length > 2) return null;
  const said = lines.slice(0, at).join('\n').trim();
  const words = (QUOTED.exec(said)?.[1] ?? said).split(/\n+/u).map((line) => line.trim()).filter(Boolean);
  if (!words.length) return null;
  // Older ones say it in one line: `Author. “Title.” Apple Books.`
  const [, writer, name] = rest.length === 1 ? /^(.+?)\.\s*[“"](.+?)\.?[”"]/u.exec(rest[0]!) ?? [] : [];
  const [title, by] = name ? [name, writer] : rest;
  return { words, title, ...(by && { by }), ...(address && { address }) };
}

export function excerptIn(given: string): Excerpt | null {
  const text = given.replace(/\r\n?/gu, '\n').trim();
  return text.length > 20_000 ? null : byLink(text) ?? byBooks(text);
}

const HAN = /[\u3040-\u30ff\u3400-\u9fff]/u;

/** As a quote. The last line says where it is from, the way the language of the words does. */
export function quoted({ words, by, title, address }: Excerpt): JSONContent {
  const text = (said: string, linked = false): JSONContent => ({ type: 'text', text: said, ...(linked && address && { marks: [{ type: 'link', attrs: { href: address } }] }) });
  const isHan = HAN.test(words.join('') + (title ?? ''));
  const name = title ? (isHan ? `《${title.replace(/^《|》$/gu, '')}》` : title) : hostOf(address!);
  const source = [text(isHan ? `——${by ?? ''}` : by ? `— ${by}, ` : '— '), text(name, true)];
  return { type: 'blockquote', content: [...words, null].map((line) => ({ type: 'paragraph', content: line === null ? source : [text(line)] })) };
}
