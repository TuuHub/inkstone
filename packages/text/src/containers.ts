// `:::name words {key="value" flag}` … `:::`: how a block that Markdown has no
// signs for is written. The words are its one line of text, what is between is
// what it holds.

import type { JSONContent, MarkdownToken } from '@tiptap/core';

const OPEN = /^:::([a-z]+)[ \t]*([^\n]*?)[ \t]*(\{(?:[^{}"\n]|"[^"\n]*")*\})?[ \t]*(?:\n|$)/u;
const PAIR = /([\w-]+)(?:="([^"\n]*)")?/gu;

export type Attributes = Record<string, string | number | boolean | null | undefined>;

const quote = (value: string) => value.replace(/\s*\n\s*/gu, ' ').replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const unquote = (value: string) => value.replaceAll('&quot;', '"').replaceAll('&amp;', '&');

/** Only what says something: no empty value, no flag that is off. */
export function writeAttributes(attributes: Attributes): string {
  const said = Object.entries(attributes).flatMap(([name, value]) => (value === true ? [name]
    : value === false || value === null || value === undefined || value === '' ? [] : [`${name}="${quote(String(value))}"`]));
  return said.length ? `{${said.join(' ')}}` : '';
}

export function readAttributes(text: string): Record<string, string | true> {
  return Object.fromEntries([...text.replace(/^\{|\}$/gu, '').matchAll(PAIR)].map(([, name, value]) => [name, value === undefined ? true : unquote(value)]));
}

export const writeContainer = (name: string, words: string, attributes: Attributes, inside: string) =>
  [[`:::${name}`, words.replace(/\s+/gu, ' ').trim(), writeAttributes(attributes)].filter(Boolean).join(' '), inside.trim(), ':::'].filter(Boolean).join('\n');

export interface Container { raw: string; name: string; words: string; attributes: Record<string, string | true>; inside: string }

const MOST_DEEP = 50;

/** The container `source` begins with. One inside another is part of what it holds. */
export function readContainer(source: string): Container | null {
  const open = source.match(OPEN);
  if (!open) return null;
  let depth = 1;
  let at = open[0].length;
  let fence: string | null = null;
  while (at < source.length) {
    const end = source.indexOf('\n', at);
    const line = source.slice(at, end < 0 ? undefined : end);
    const next = end < 0 ? source.length : end + 1;
    const mark = line.match(/^\s{0,3}(`{3,}|~{3,})/u)?.[1];
    if (fence) {
      if (mark?.startsWith(fence)) fence = null;
    } else if (mark) fence = mark;
    else if (/^:::\s*$/u.test(line)) {
      depth -= 1;
      if (!depth) return { raw: source.slice(0, next), name: open[1]!, words: open[2]!, attributes: readAttributes(open[3] ?? ''), inside: source.slice(open[0].length, at).trim() };
    } else if (OPEN.test(line)) {
      depth += 1;
      // Nobody writes that. Each of them would be followed to the end of the text.
      if (depth > MOST_DEEP) return null;
    }
    at = next;
  }
  return null;
}

export interface Lexer { inlineTokens: (source: string) => MarkdownToken[]; blockTokens: (source: string) => MarkdownToken[] }

/** Within a list the reader leaves lines without a paragraph around them. What a container holds stands by itself wherever that is. */
const blocksOf = (lexer: Lexer, text: string): MarkdownToken[] =>
  lexer.blockTokens(text).map((token) => (token.type === 'text' ? { ...token, type: 'paragraph' } : token));

/** Teaches the Markdown reader one container. `split` takes apart what it holds. */
export function containerTokenizer(name: string, holds: 'line' | 'blocks', split: (inside: string) => { text: string; more?: object } = (text) => ({ text })) {
  return {
    name: `container-${name}`,
    level: 'block' as const,
    start: (source: string) => source.search(new RegExp(`^:::${name}\\b`, 'mu')),
    tokenize(source: string, _tokens: MarkdownToken[], lexer: Lexer): MarkdownToken | undefined {
      if (!source.startsWith(`:::${name}`)) return undefined;
      const found = readContainer(source);
      if (found?.name !== name) return undefined;
      const { text, more } = split(found.inside);
      return {
        type: `container-${name}`, raw: found.raw, words: found.words, attributes: found.attributes, more,
        tokens: holds === 'line' ? lexer.inlineTokens(text) : blocksOf(lexer, text),
      } as MarkdownToken;
    },
  };
}

/** An address between the brackets of a link or a picture, whatever is in it. */
export const writeAddress = (address: string): string => (/[\s()<>]/u.test(address) ? `<${address.replace(/[<>\n]/gu, encodeURIComponent)}>` : address);

/** Lines as one. Not with an expression: one that looks for spaces around a break takes ever longer where there are many and no break. */
const inOneLine = (text: string): string => (text.includes('\n') ? text.split('\n').map((line, at, { length }) => (at === 0 ? line.trimEnd() : at === length - 1 ? line.trimStart() : line.trim())).filter((line, at, { length }) => line || at === 0 || at === length - 1).join(' ') : text);

/** `![alt](address)`, whatever is in either. */
export function writePicture(src: string, alt: string, title = ''): string {
  return `![${inOneLine(alt).replace(/[[\]\\]/gu, '\\$&')}](${writeAddress(src)}${title ? ` "${inOneLine(title).replaceAll('"', '”')}"` : ''})`;
}

const PICTURE = /^!\[((?:\\.|[^\\\]])*)\]\((?:<([^>\n]*)>|([^\s)]+))(?:\s+"([^"]*)")?\)$/u;
/** The pictures `text` opens with, one to a line, and the rest of it. */
export function readPictures(text: string): { pictures: { src: string; alt: string; said?: string }[]; rest: string } {
  const lines = text.split('\n');
  const pictures: { src: string; alt: string; said?: string }[] = [];
  let at = 0;
  for (; at < lines.length; at += 1) {
    const line = lines[at]!.trim();
    const match = line.match(PICTURE);
    if (match) pictures.push({ alt: match[1]!.replace(/\\([[\]\\])/gu, '$1'), src: match[2] ?? match[3]!, ...(match[4]?.trim() ? { said: match[4].trim() } : {}) });
    else if (line) break;
  }
  return { pictures, rest: lines.slice(at).join('\n').trim() };
}

export type { JSONContent };
