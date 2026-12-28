// Words of a text that look like Markdown, written so that they are read as
// the words they were.

import type { JSONContent } from '@tiptap/core';

import { besideMark, writeAlign } from './align.ts';
import { writeAsides } from './aside.ts';
import { CJK } from '../../tiptap/src/cjk.ts';
import { keepDollars } from './paper.ts';

const WIDE = new RegExp(`[${CJK}]`, 'u');

/** What would begin a heading, a list, a rule or a table at the start of a line. */
const BEGINNINGS: [RegExp, string][] = [
  [/^(\s*)(#{1,6}(?=\s|$))/u, '$1\\$2'],
  [/^(\s*)([-+](?=\s|$))/u, '$1\\$2'],
  [/^(\s*)(\d{1,9})([.)](?=\s|$))/u, '$1$2\\$3'],
  // Dashes alone are a rule, or make a heading of the line above; with bars they make a table of it.
  [/^(\s*)((?:-+|=+)\s*$|[-:|][-:| ]*$)/u, '$1\\$2'],
];
const asWords = (line: string): string => {
  const [mark, spelled] = BEGINNINGS.find(([begins]) => begins.test(line)) ?? [];
  return mark ? line.replace(mark, spelled!) : line;
};

/** A fence longer than any inside it. */
function fenced(markdown: string): string {
  const lines = markdown.split('\n');
  const longest = Math.max(0, ...lines.slice(1, -1).map((line) => line.match(/^\s*(`{3,})/u)?.[1]!.length ?? 0));
  if (!longest || !lines[0]!.startsWith('```')) return markdown;
  const fence = '`'.repeat(longest + 1);
  return [lines[0]!.replace(/^`+/u, fence), ...lines.slice(1, -1), fence].join('\n');
}

const AFTER: Record<string, (markdown: string) => string> = {
  paragraph: (markdown) => markdown.split('\n').map(asWords).join('\n'),
  // Number signs at its end would be taken for the closing ones.
  heading: (markdown) => markdown.replace(/(\s)(#+\s*)$/u, '$1\\$2'),
  codeBlock: fenced,
  htmlBlock: fenced,
  references: fenced,
};

/**
 * Addresses with no link on them. Whoever reads the Markdown takes them as they
 * stand, backslashes and all, so `a_b` in one is not to be escaped. The patterns
 * are GitHub's.
 */
const ADDRESS = /(?:(?:https?|ftp):\/\/|www\.)(?:[a-z\d-]+\.?)+[^\s<]*|(?<![\w.+-])[a-z\d][\w.+-]{0,63}@[\w-]+(?:\.[\w-]*[a-z\d])+(?![-_])/giu;

const aroundAddresses = (text: string, escape: (text: string) => string): string => {
  let at = 0;
  const parts = [...text.matchAll(ADDRESS)].map(({ 0: address, index }) => {
    const before = text.slice(at, index);
    at = index + address.length;
    return escape(before) + address;
  });
  return parts.join('') + escape(text.slice(at));
};

type Mark = NonNullable<JSONContent['marks']>[number];
const TAGS: Record<string, string> = { bold: 'strong', italic: 'em', strike: 'del' };
const has = (node: JSONContent | undefined, type: string) => Boolean(node?.marks?.some((mark) => mark.type === type));
const STARRED = ['bold', 'italic'];
const isWord = (letter: string) => /[^\s\p{P}\p{S}]/u.test(letter);
/** An emoji is a sign to some readers and a letter to others. */
const mayBeWord = (letter: string) => isWord(letter) || letter.length > 1;

/** The letter a piece shows to the one beside it. A mark that only one of the two has stands in between. */
function edge(node: JSONContent | undefined, beside: JSONContent, side: 0 | -1, own?: string): string {
  if (!node || node.type === 'hardBreak') return ' ';
  const letter = node.text ? [...node.text].at(side)! : '*';
  if (/\s/u.test(letter)) return letter;
  return node.marks?.some(({ type }) => type !== own && (type === 'code' || !has(beside, type))) ? '*' : letter;
}

/**
 * Stars mean nothing between a sign and a letter: `*(so)*far` is read as it
 * stands. There the mark is written as a tag.
 */
function tagged(nodes: JSONContent[]): JSONContent[] {
  const all = nodes.map((node) => (node.marks ? { ...node, marks: [...node.marks] } : node));
  for (const [type, tag] of Object.entries(TAGS)) {
    for (let from = 0; from < all.length; from += 1) {
      if (!has(all[from], type)) continue;
      let to = from;
      while (has(all[to + 1], type)) to += 1;
      const run = all.slice(from, to + 1);
      const [first, last, before, after] = [run[0]!, run.at(-1)!, all[from - 1], all[to + 1]];
      const inside = [edge(first, before ?? {}, 0, type), edge(last, after ?? {}, -1, type)];
      const outside = [edge(before, first, -1), edge(after, last, 0)];
      const lost = [0, 1].some((side) => !/\s/u.test(inside[side]!) && !isWord(inside[side]!) && mayBeWord(outside[side]!));
      // Two runs of stars with nothing between them are read as one, and waves do not end one.
      const met = STARRED.includes(type) && ['bold', 'italic', 'strike'].some((other) => other !== type && ((has(after, other) && !has(last, other)) || (has(before, other) && !has(first, other)))) && !/\s/u.test(inside[1]! + outside[1]!);
      const waved = type === 'strike' && (first.text?.startsWith('~') || last.text?.endsWith('~') || before?.text?.endsWith('~') || after?.text?.startsWith('~'));
      // Bold beside a Han character is read as bold whatever is there: see `teachMarkdown`.
      const read = type === 'bold' && !met && [...inside, ...outside].some((letter) => WIDE.test(letter)) && run.every(({ text }) => !text?.includes('*'));
      if ((lost && !read) || met || waved) for (const node of run) node.marks = node.marks!.map((mark) => (mark.type === type ? { ...mark, attrs: { ...mark.attrs, tag } } : mark));
      from = to;
    }
  }
  return all;
}

interface Writer {
  renderNodeToMarkdown: (node: JSONContent, ...more: unknown[]) => string;
  renderNodesWithMarkBoundaries: (nodes: JSONContent[], ...more: unknown[]) => string;
  encodeTextForMarkdown: (text: string, node: JSONContent, parent?: JSONContent) => string;
  escapeMarkdownSyntax: (text: string) => string;
  getMarkOpening: (type: string, mark: Mark, ...more: unknown[]) => string;
  getMarkClosing: (type: string, mark: Mark, ...more: unknown[]) => string;
}

/** To be called on whatever writes Markdown. */
export function keepWords(manager: unknown): void {
  keepDollars(manager);
  const writer = manager as Writer;
  const { renderNodeToMarkdown, renderNodesWithMarkBoundaries, encodeTextForMarkdown, getMarkOpening, getMarkClosing } = writer;
  const escape = writer.escapeMarkdownSyntax;
  let isLink = false;
  writer.escapeMarkdownSyntax = (text) => (isLink ? escape(text) : aroundAddresses(text, escape));
  writer.encodeTextForMarkdown = (text, node, parent) => {
    isLink = has(node, 'link');
    return encodeTextForMarkdown.call(writer, text, node, parent);
  };
  writer.renderNodeToMarkdown = (node, ...more) => {
    const markdown = renderNodeToMarkdown.call(writer, besideMark(node), ...more);
    return writeAlign(node, AFTER[node.type ?? '']?.(markdown) ?? markdown);
  };
  writer.renderNodesWithMarkBoundaries = (nodes, ...more) => writeAsides(nodes, (part) => renderNodesWithMarkBoundaries.call(writer, tagged(part), ...more));
  writer.getMarkOpening = (type, mark, ...more) => (mark?.attrs?.tag && TAGS[type] ? `<${TAGS[type]}>` : getMarkOpening.call(writer, type, mark, ...more));
  writer.getMarkClosing = (type, mark, ...more) => (mark?.attrs?.tag && TAGS[type] ? `</${TAGS[type]}>` : getMarkClosing.call(writer, type, mark, ...more));
}
