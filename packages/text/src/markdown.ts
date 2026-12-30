// Markdown in and out. It is a way to write and to hand a text over, never what
// a post is kept as.

import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { ASIDES, forReaders } from './aside.ts';
import type { CalloutColor } from './cards.ts';
import { CJK } from '../../tiptap/src/cjk.ts';
import { placed, saidMaths } from './maths.ts';
import { parseMusicDirective, type SongSource } from './songs.ts';
import { REFERENCES } from './paper.ts';
import { liftPaywall, PAYWALL, paywallIn } from './paywall.ts';
import { isPaywallSign } from './paywall-sign.ts';

const wide = new RegExp(`[${CJK}]`, 'u');
const LETTER = /[^\s\p{P}\p{S}]/u;
const STRONG = /^\*\*(?=[^\s*])((?:[^*\n]|\*(?!\*))*?[^\s*])\*\*(?!\*)/u;

/**
 * Letters and signs HTML has names for, as people write them in Markdown. The
 * parser knows only the five that markup itself needs. The spaces come first:
 * they are how a line is set in.
 */
const NAMED: Record<string, string> = {
  nbsp: '\u00a0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', zwnj: '\u200c', zwj: '\u200d', shy: '\u00ad', apos: "'",
  copy: '©', reg: '®', trade: '™', mdash: '—', ndash: '–', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
  middot: '·', bull: '•', sect: '§', para: '¶', deg: '°', plusmn: '±', times: '×', divide: '÷', minus: '−', ne: '≠', le: '≤', ge: '≥', asymp: '≈', infin: '∞',
  frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', micro: 'µ', larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔', check: '✓',
  euro: '€', pound: '£', yen: '¥', cent: '¢', iexcl: '¡', iquest: '¿', dagger: '†', hearts: '♥',
};
const named = (text: string): string => text.replace(/&([a-z]+\d*);/gu, (all, name: string) => (Object.hasOwn(NAMED, name) ? NAMED[name]! : all));

type Start = (source: string) => unknown;
interface MarkedLike {
  defaults: { extensions?: { startBlock?: Start[]; startInline?: Start[] } | null };
  use: (extension: { tokenizer: Record<string, unknown> }) => unknown;
}
/**
 * A star that nothing closes is looked for to the end of its paragraph, and so
 * is the next. A hundred thousand letters of them would take minutes, with the
 * server still. After this many letters read for nothing they are only stars.
 * What short paragraphs take is not counted, so no usual text gets there.
 */
const PATIENCE = 5_000_000;
const SHORT = 1000;
const spent = new WeakMap<object, number>();
function patiently<T>({ lexer }: Tokenizer, src: string, look: () => T | undefined): T | undefined {
  const sofar = spent.get(lexer) ?? 0;
  if (sofar > PATIENCE) return undefined;
  const found = look();
  if (!found && src.length > SHORT) spent.set(lexer, sofar + src.length);
  return found;
}

interface Tokenizer {
  lexer: { inlineTokens: (source: string) => unknown[]; blockTokens: (source: string) => unknown[] };
  html: (source: string) => { raw: string; text: string } | undefined;
  tag: (source: string) => { raw: string } | undefined;
  link: (source: string) => unknown;
  del: (source: string, masked: string, previous?: string) => { raw: string } | undefined;
  emStrong: (source: string, masked: string, previous?: string) => unknown;
  lheading: (source: string) => { raw: string } | undefined;
  inlineText: (source: string) => { text: string } | undefined;
  rules: { other: Record<string, RegExp> };
}
/** What `use` put its own in front of. */
const usual = (tokenizer: Tokenizer) => Object.getPrototypeOf(tokenizer) as Tokenizer;

/** Tags of HTML, so that the `<T>` of a text about code stays text. */
const TAG = /^<\/?(?:a|abbr|address|article|aside|audio|b|bdi|bdo|big|blockquote|br|button|canvas|center|cite|code|dd|del|details|dfn|div|dl|dt|em|embed|fieldset|figcaption|figure|font|footer|form|h[1-6]|header|hr|i|iframe|img|input|ins|kbd|label|li|link|main|mark|math|nav|noscript|object|ol|p|picture|pre|q|s|samp|script|section|select|small|source|span|strike|strong|style|sub|summary|sup|svg|table|tbody|td|textarea|tfoot|th|thead|time|tr|tt|u|ul|var|video|wbr)(?=[\s/>])/iu;
/** Of these, the ones a text has a mark for. */
const MARKS = /^<\/?(?:a|b|code|del|em|i|s|strike|strong)(?=[\s/>])/iu;

/** Within a line, and not so far on that many of them that never close would take long. */
const MARKED = /^<(b|strong|i|em|s|strike|del|code)(?:\s[^>]*)?>([^\n]{0,4000}?)<\/\1\s*>/iu;
const TOKENS: Record<string, string> = { b: 'strong', strong: 'strong', i: 'em', em: 'em', s: 'del', strike: 'del', del: 'del', code: 'codespan' };

/** And the ones that are a thing themselves: never dropped for having no words. */
const THING = /^ {0,3}<\/?(audio|button|canvas|embed|form|iframe|math|object|picture|select|svg|video)(?=[\s/>])/iu;

/** A thing at the start of a line, which CommonMark would leave inside a paragraph. */
function readThing(source: string): string | null {
  const name = source.match(THING)?.[1];
  if (!name) return null;
  const close = source.match(new RegExp(`</${name}\\s*>[^\\n]*(?:\\n|$)`, 'iu'));
  const end = close ? close.index! + close[0].length : source.search(/\n[ \t]*\n/u);
  return end < 0 ? source : source.slice(0, end);
}

/** As far as the first empty line, with it. */
function paragraphOf(source: string): string {
  const end = source.search(/\n[ \t]*\n/u);
  return end < 0 ? source : source.slice(0, source.indexOf('\n', end + 1) + 1);
}

/** How far ahead of the words the next mark is looked for, and the longest there is, which may lie across that. */
const AHEAD = 2000;
const LONGEST_SIGN = 20;

const lineOf = (source: string): string => source.slice(0, source.indexOf('\n') + 1 || undefined);

/** More cells than any table has. A row is filled up to as many as the first has, so a few letters could ask for millions. */
const MOST_CELLS = 20_000;
/** A table with more than that, which is kept as it was written. */
function readHuge(source: string): string | null {
  const second = source.indexOf('\n') + 1;
  if (!second || !/^[ \t]*[|:-]/u.test(source.slice(second, second + 200))) return null;
  const table = paragraphOf(source).trimEnd();
  return (table.slice(0, second).split('|').length - 1) * table.split('\n').length > MOST_CELLS ? table : null;
}

const SIGNS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const attribute = (tag: string, name: string) => {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'iu'));
  // Read once: `&amp;quot;` is the name of a sign, and not the sign.
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos|nbsp));/giu, (whole, hex?: string, number?: string, called?: string) => {
    if (called) return SIGNS[called.toLowerCase()]!;
    const code = hex ? Number.parseInt(hex, 16) : Number(number);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000) ? String.fromCodePoint(code) : whole;
  });
};

/** `<details>` with whatever is in it, blank lines and all, up to the one that closes it. */
function readDetails(source: string): { raw: string; summary: string; inside: string } | null {
  const open = source.match(/^ {0,3}<details\b[^>]*>\s*(?:<summary\b[^>]*>([\s\S]*?)<\/summary>)?/iu);
  if (!open) return null;
  let depth = 1;
  for (const tag of source.slice(open[0].length).matchAll(/<(\/?)details\b[^>]*>/giu)) {
    depth += tag[1] ? -1 : 1;
    if (depth) continue;
    const end = open[0].length + tag.index;
    const raw = source.slice(0, end + tag[0].length);
    return { raw: raw + (source.slice(raw.length).match(/^[ \t]*\n?/u)?.[0] ?? ''), summary: (open[1] ?? '').replace(/<[^>]*>/gu, '').replace(/\s+/gu, ' ').trim(), inside: source.slice(open[0].length, end).trim() };
  }
  return null;
}

/**
 * CommonMark closes `**重点：**后面` only when a space follows, which Chinese does
 * not write. Next to a Han character the stars mean bold whatever is beside them.
 *
 * `[^1]: a note` would be the address of a link called `^1`. Here it is a
 * footnote, a paragraph like any other.
 *
 * One wave strikes words out as two do, but `3~5 天，7~9 元` has two that only say
 * from and to. A single one counts where there is no letter on its far side.
 *
 * And markup among the lines is kept whole, to be read as the blocks it stands
 * for where there is a browser to do it.
 */
export function teachMarkdown(marked: unknown): void {
  // Each paragraph asks where the next block of ours begins, and each few words where
  // the next mark does. A paragraph ends at an empty line and words at the end of
  // theirs whatever comes after that, so nobody has to look through the whole rest.
  const { extensions } = (marked as MarkedLike).defaults;
  const within = (part: (source: string) => string) => (start: Start) => function look(this: unknown, source: string) { return start.call(this, part(source)); };
  if (extensions?.startBlock) extensions.startBlock = extensions.startBlock.map(within(paragraphOf));
  // Not to the end of a line without end either: where nothing was found, reading goes on from there.
  if (extensions?.startInline) extensions.startInline = extensions.startInline.map((start) => function look(this: unknown, source: string) {
    const line = lineOf(source.slice(0, AHEAD));
    const at = start.call(this, line);
    return line.length < AHEAD || (typeof at === 'number' && at >= 0) ? at : AHEAD - LONGEST_SIGN;
  });
  (marked as MarkedLike).use({
    tokenizer: {
      // `false` leaves it to the usual rule; nothing at all says it is not one.
      table(src: string) {
        const huge = readHuge(src);
        return huge === null ? false : { type: 'code', raw: huge, lang: '', text: huge };
      },
      def: (src: string) => (/^ {0,3}\[\^/u.test(src) ? undefined : false),
      html(this: Tokenizer, src: string) {
        const details = readDetails(src);
        if (details) return { type: 'container-toggle', raw: details.raw, words: details.summary, attributes: {}, tokens: this.lexer.blockTokens(details.inside) };
        const thing = readThing(src);
        const token = thing ? { raw: thing, text: thing } : usual(this).html.call(this, src);
        if (!token) return undefined;
        if (isPaywallSign(token.raw)) return { type: PAYWALL, raw: token.raw };
        if (/^\s*<!--[\s\S]*-->\s*$/u.test(token.raw)) return { type: 'space', raw: token.raw };
        return TAG.test(token.text.trimStart()) ? { type: 'code', codeBlockStyle: 'indented', raw: token.raw, lang: 'html raw', text: token.text.trim() } : false;
      },
      tag(this: Tokenizer, src: string) {
        const token = usual(this).tag.call(this, src);
        if (!token || !TAG.test(token.raw)) return token?.raw.startsWith('<!--') ? { type: isPaywallSign(token.raw) ? PAYWALL : 'nothing', raw: token.raw } : false;
        if (/^<br\b/iu.test(token.raw)) return { type: 'br', raw: token.raw };
        if (/^<img\b/iu.test(token.raw) && attribute(token.raw, 'src')) return { type: 'image', raw: token.raw, href: attribute(token.raw, 'src'), title: null, text: attribute(token.raw, 'alt') };
        if (THING.test(token.raw)) return { type: 'text', raw: token.raw, text: token.raw };
        // Read here, since Tiptap asks a browser and the server has none.
        const [raw, name, text = ''] = src.match(MARKED) ?? [];
        if (raw && text.trim()) return { type: TOKENS[name!.toLowerCase()], raw, text: name!.toLowerCase() === 'code' ? text.replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&amp;/gu, '&') : text, tokens: this.lexer.inlineTokens(text) };
        // One that nothing closes is not looked for again to the end of the text.
        if (MARKS.test(token.raw) && !token.raw.startsWith('</') && !src.slice(0, 4000).includes('</')) return { type: 'text', raw: token.raw, text: token.raw };
        // The words of a tag there is no mark for are what it was about.
        return MARKS.test(token.raw) ? false : { type: 'nothing', raw: token.raw };
      },
      // A heading with a line under it is short, and every line asks whether it begins one.
      lheading(this: Tokenizer, src: string) {
        const near = src.slice(0, AHEAD);
        const token = usual(this).lheading.call(this, near);
        return token && token.raw.length === near.length ? usual(this).lheading.call(this, src) : token;
      },
      del(this: Tokenizer, src: string, masked: string, previous = '') {
        if (!src.startsWith('~')) return undefined;
        const token = patiently(this, src, () => usual(this).del.call(this, src, masked, previous));
        if (!token || src.startsWith('~~')) return token;
        return LETTER.test([...previous].at(-1) ?? '') || LETTER.test([...src.slice(token.raw.length, token.raw.length + 2)][0] ?? '') ? undefined : token;
      },
      inlineText(this: Tokenizer, src: string) {
        const token = usual(this).inlineText.call(this, src);
        return token && { ...token, text: named(token.text) };
      },
      // Brackets in the words of a link lose their backslashes before the words are
      // read, and `[\[a\](b)](c)` would be a link inside a link.
      link(this: Tokenizer, src: string) {
        if (src.startsWith('!')) return false;
        const { rules } = this;
        this.rules = { ...rules, other: { ...rules.other, outputLinkReplace: /(?!)/u } };
        try {
          const token = usual(this).link.call(this, src) as { href: string; raw: string; tokens?: { type: string; title?: string | null }[] } | undefined;
          // A picture that leads somewhere is one picture, and where it leads is told in its title.
          const [picture, ...others] = token?.tokens ?? [];
          if (picture?.type !== 'image' || others.length || /\{[^}]*\}\s*$/u.test(picture.title ?? '')) return token;
          return { ...picture, raw: token!.raw, title: `${picture.title ?? ''} {link=${token!.href.replace(/\s/gu, '%20')}}`.trim() };
        } finally {
          this.rules = rules;
        }
      },
      emStrong(this: Tokenizer, src: string, masked: string, previous = '') {
        if (!/^[*_]/u.test(src)) return undefined;
        const asUsual = () => patiently(this, src, () => usual(this).emStrong.call(this, src, masked, previous));
        const match = src.match(STRONG);
        if (!match) return asUsual();
        const text = match[1]!;
        const beside = previous.slice(-1) + text.at(0)! + text.at(-1)! + (src.slice(match[0].length).at(0) ?? '');
        if (!wide.test(beside)) return asUsual();
        return { type: 'strong', raw: match[0], text, tokens: this.lexer.inlineTokens(text) };
      },
    },
  });
}

export const plainText = (node: JSONContent): string =>
  node.text ?? (node.type === 'hardBreak' ? '\n' : (node.content ?? []).map(plainText).join(''));

/** Notes written line under line are a paragraph each. */
function splitNotes(node: JSONContent): JSONContent[] {
  const parts: JSONContent[][] = [[]];
  const content = node.content ?? [];
  content.forEach((child, index) => {
    if (child.type === 'hardBreak' && /^\[\^[^\]]+\]:/u.test(content[index + 1]?.text ?? '')) parts.push([]);
    else parts.at(-1)!.push(child);
  });
  return parts.length > 1 ? parts.map((part) => ({ ...node, content: part })) : [node];
}

const isBreak = (node: JSONContent | undefined) => node?.type === 'hardBreak' || (node?.type === 'text' && !node.text?.trim());
const isItalic = (node: JSONContent) => Boolean(node.marks?.some((mark) => mark.type === 'italic'));

/**
 * A picture alone on its line arrives inside a paragraph. It is a block of its
 * own, between what came before it and what comes after; a line in italics
 * right under it is how Markdown writes a caption.
 */
function liftFigures(node: JSONContent): JSONContent[] {
  const content = node.content ?? [];
  if (!content.some((child) => child.type === 'figure')) return [node];
  const parts: JSONContent[] = [];
  let line: JSONContent[] = [];
  const end = () => {
    while (isBreak(line[0])) line.shift();
    while (isBreak(line.at(-1))) line.pop();
    const last = line.at(-1);
    if (last?.text) line = [...line.slice(0, -1), { ...last, text: last.text.trimEnd() }];
    if (line.length) parts.push({ ...node, content: line });
    line = [];
  };
  for (let index = 0; index < content.length; index += 1) {
    const child = content[index]!;
    if (child.type !== 'figure') {
      line.push(child);
      continue;
    }
    end();
    let next = index + 1;
    while (isBreak(content[next])) next += 1;
    const from = next;
    while (content[next] && content[next]!.type !== 'hardBreak' && isItalic(content[next]!)) next += 1;
    const under = next > from && from > index + 1 && (!content[next] || content[next]!.type === 'hardBreak');
    parts.push(under && !child.content?.length
      ? { ...child, content: content.slice(from, next).map(({ marks, ...text }) => { const rest = marks?.filter((mark) => mark.type !== 'italic'); return rest?.length ? { ...text, marks: rest } : text; }) }
      : child);
    if (under && !child.content?.length) index = next - 1;
  }
  end();
  return parts;
}

/** What such boxes go by, and how they look here. */
export const ALERTS: Record<string, [string, CalloutColor]> = {
  note: ['📝', 'blue'], info: ['ℹ️', 'blue'], abstract: ['📋', 'blue'], summary: ['📋', 'blue'], tldr: ['📋', 'blue'], todo: ['☑️', 'blue'],
  tip: ['💡', 'green'], hint: ['💡', 'green'], success: ['✅', 'green'], check: ['✅', 'green'], done: ['✅', 'green'],
  important: ['❗', 'purple'], example: ['🔎', 'purple'], question: ['❓', 'yellow'], help: ['❓', 'yellow'], faq: ['❓', 'yellow'],
  warning: ['⚠️', 'yellow'], attention: ['⚠️', 'yellow'], caution: ['🛑', 'red'], danger: ['🛑', 'red'], error: ['🛑', 'red'], failure: ['❌', 'red'], bug: ['🐛', 'red'],
};

/** `> [!tip]` as GitHub and Obsidian write it. */
function readAlert(node: JSONContent): JSONContent[] | null {
  const [first, ...others] = node.content ?? [];
  const mark = first?.type === 'paragraph' ? first.content?.[0]?.text?.match(/^\[!(\w+)\][+-]?[ \t]*/u) : null;
  const alert = ALERTS[mark?.[1]?.toLowerCase() ?? ''];
  if (!mark || !alert) return null;
  const [head, ...tail] = first!.content!;
  const words = head!.text!.slice(mark[0].length);
  const line = [...(words ? [{ ...head!, text: words }] : []), ...tail];
  // What follows the mark on its own line is a title.
  const stop = line.findIndex((child) => child.type === 'hardBreak');
  const title = (stop < 0 ? line : line.slice(0, stop)).map((child) => (child.type === 'text' && !child.marks?.some(({ type }) => type === 'bold') ? { ...child, marks: [...(child.marks ?? []), { type: 'bold' }] } : child));
  const lines = [title, stop < 0 ? [] : line.slice(stop + 1)];
  let at = 0;
  for (; others[at]?.type === 'paragraph'; at += 1) lines.push(others[at]!.content ?? []);
  const said = lines.filter((part) => part.length).flatMap((part, index) => (index ? [{ type: 'hardBreak' }, ...part] : part));
  return [{ type: 'callout', attrs: { emoji: alert[0], color: alert[1] }, content: said }, ...others.slice(at)];
}

const HOLDERS = new Set(['blockquote', 'toggle', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'table', 'tableRow', 'tableCell', 'tableHeader']);

/** A title or a name, which is words alone. */
const PLAIN = new Set(['button', 'file']);

/** Code stands by itself in a text, and in Markdown inside bold or a link. The link is worth more than the look of it. */
function parted(node: JSONContent): JSONContent {
  const { content } = node;
  if (content && PLAIN.has(node.type!)) {
    const text = plainText(node).replace(/\s+/gu, ' ');
    return { ...node, content: text ? [{ type: 'text', text }] : [] };
  }
  if (content) return { ...node, content: content.map(parted) };
  // Italics inside italics are italics.
  const marks = node.marks?.filter(({ type }, at, all) => all.findIndex((mark) => mark.type === type) === at);
  if (marks && marks.length < node.marks!.length) return parted({ ...node, marks });
  if (!marks || marks.length < 2 || !marks.some(({ type }) => type === 'code')) return node;
  const link = marks.some(({ type }) => type === 'link');
  return { ...node, marks: marks.filter(({ type }) => ASIDES.has(type) || (type === 'code') !== link) };
}

/** The line under a table that begins with a colon is what stands over it. */
function captioned(content: JSONContent[]): JSONContent[] {
  const all: JSONContent[] = [];
  for (const node of content) {
    const table = all.at(-1);
    const [, caption, label] = table?.type === 'table' && node.type === 'paragraph' ? plainText(node).match(/^(?:Table)?:\s+([^\n]*?)\s*(?:\{#([\w:.-]+)\})?$/u) ?? [] : [];
    if (caption === undefined) all.push(node);
    else all[all.length - 1] = { ...table!, attrs: { ...table!.attrs, caption, label: label ? placed(label, 'table') : '' } };
  }
  return all;
}

/** Parsed Markdown brought to what a post allows, songs and pictures in their places. */
export function settle(content: JSONContent[], sources: SongSource[]): JSONContent[] {
  return captioned(content).map(parted).flatMap(liftPaywall).flatMap((node): JSONContent[] => {
    if (node.type === 'paragraph') {
      const music = parseMusicDirective(plainText(node), sources);
      return music ? [{ type: 'music', attrs: { ...music } }] : liftFigures(node).flatMap((part) => (part.type === 'paragraph' ? splitNotes(part) : [part]));
    }
    if (node.type === 'codeBlock' && /^html\s+raw$/u.test(String(node.attrs?.language ?? ''))) {
      return [{ type: 'htmlBlock', attrs: { html: plainText(node) } }];
    }
    const list = node.type === 'codeBlock' ? String(node.attrs?.language ?? '').match(REFERENCES) : null;
    if (list) return [{ type: 'references', attrs: { bibtex: plainText(node), style: list[1] ? 'authors' : 'numbers' } }];
    if (!node.content || !HOLDERS.has(node.type!)) return [node];
    const alert = node.type === 'blockquote' ? readAlert(node) : null;
    if (alert) return settle(alert, sources);
    const inside = settle(node.content, sources);
    // An item begins with a line of text, if an empty one.
    if (/Item$/u.test(node.type!) && inside[0]?.type !== 'paragraph') inside.unshift({ type: 'paragraph' });
    return [{ ...node, content: inside }];
  });
}

const boundaries = new Intl.Segmenter('und', { granularity: 'word' });

/** Han and kana one by one, other scripts by the word. */
export function countWords(text: string): number {
  // These scripts use dictionary boundaries even within a run of letters.
  const spaced = text.replace(/[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu,
    (run) => ` ${Array.from(boundaries.segment(run), ({ segment }) => segment).join(' ')} `);
  const words = spaced.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu, ' $& ');
  return words.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’.-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu)?.length ?? 0;
}

const withMaths = (node: JSONContent): JSONContent => (node.type === 'math' ? { type: 'text', text: saidMaths(String(node.attrs?.tex ?? '')) } : node.content ? { ...node, content: node.content.map(withMaths) } : node);
/** The first lines a reader gets, for lists and search results. */
export function openingOf(node: ProseMirrorNode, length = 120): string {
  let text = '';
  const { node: seen } = forReaders(node);
  const end = paywallIn(seen);
  seen.forEach((block, _, index) => {
    if (text.length >= length || (end >= 0 && index >= end)) return;
    // Between two lines that are said, the formula they speak of.
    if (block.type.name === 'equation' && text) text += `${saidMaths(String(block.attrs.tex))} `;
    if (block.type.name !== 'paragraph') return;
    const line = plainText(withMaths(block.toJSON() as JSONContent));
    // Notes and marks are not where a text begins, nor do references say anything here.
    if (!/^\s*\[(?:\^[^\]]+\]:|![a-z][\s\S]*\]\s*$)/iu.test(line)) text += `${line.replace(/\[\^[^\]]+\]/gu, '')} `;
  });
  // One paragraph after the other, and after a Chinese full stop there is no space.
  text = text.replace(/\s+/gu, ' ').replace(/(?<=[\u3000-\u303f\uff00-\uffef]) /gu, '').trim();
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
}

const saidIn = (node: ProseMirrorNode) => node.textBetween(0, node.content.size, '\n', '');
export const wordsIn = (node: ProseMirrorNode) => countWords(saidIn(forReaders(node).node).replace(/^\s*\[![^\n]*\]\s*$/gmu, ''));
