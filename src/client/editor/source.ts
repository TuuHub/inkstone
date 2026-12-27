// A text as Markdown while somebody writes in it that way: how it comes back
// together with what others write meanwhile, and which place in the one is which
// in the other. Nothing here needs a page.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { together } from '#core/shared/together.ts';
import { align, mergeText } from '#merge/index.ts';

const GAP = '\n\n';

// --- Together with others ---

/** What both made of it. Where they rewrote the same words, mine stand after theirs: nobody's are lost. */
export const both = (was: string, mine: string, theirs: string): string =>
  mergeText(was, mine, theirs, { lines: true }) ?? together(was.split(GAP), mine.split(GAP), theirs.split(GAP)).all.join(GAP);

/** What has to be put where to make one of the other, line by line and the last one first. `from` and `to` count letters. */
export function steps(was: string, now: string): { from: number; to: number; put: string }[] {
  const [a, b] = [was.split('\n'), now.split('\n')];
  const kept = align(a, b);
  const starts = a.reduce<number[]>((all, line) => [...all, all.at(-1)! + line.length + 1], [0]);
  const all: { from: number; to: number; put: string }[] = [];
  for (let from = 0, at = 0; from <= a.length;) {
    let to = from;
    while (to < a.length && kept[to] === null) to += 1;
    const until = to < a.length ? kept[to]! : b.length;
    if (to > from || until > at) all.push(near(was, [starts[from]!, starts[to]!], b.slice(at, until), to === a.length));
    at = until + 1;
    from = to + 1;
  }
  return all.reverse();
}

/** The same step without the letters at its ends that stay as they are. */
function near(was: string, [start, end]: [number, number], lines: string[], last: boolean) {
  // The lines stand with the break behind them, but for the last one of all, which has its break before it.
  let [from, to, put] = [start, end, lines.map((line) => `${line}\n`).join('')];
  if (last) {
    to = was.length;
    put = put.slice(0, -1);
    if (start > was.length || !lines.length) { from = Math.max(0, start - 1); if (lines.length) put = `\n${put}`; }
  }
  const gone = was.slice(from, to);
  let same = 0;
  while (same < gone.length && same < put.length && gone[same] === put[same]) same += 1;
  let tail = 0;
  while (tail < gone.length - same && tail < put.length - same && gone.at(-1 - tail) === put.at(-1 - tail)) tail += 1;
  return { from: from + same, to: to - tail, put: put.slice(same, put.length - tail) };
}

// --- Code that is not closed yet ---

const FENCE = /^(`{3,}|~{3,})([^`]*)$/u;
/** The sign with which code begins in this line, or ends where it began with `open`. */
export function fenceIn(line: string, open: string | null): string | null {
  const [, sign, rest = ''] = FENCE.exec(open === null ? line : line.trim()) ?? [];
  return sign !== undefined && (open === null || (sign.startsWith(open) && !rest.trim())) ? sign : null;
}

/** For each piece the sign of the code it begins within, and which piece ends that code. */
function fences(pieces: string[]): { signs: (string | null)[]; ends: (number | null)[] } {
  const signs: (string | null)[] = [];
  const ends = pieces.map<number | null>(() => null);
  let open: { sign: string; at: number } | null = null;
  pieces.forEach((piece, at) => {
    signs.push(open?.sign ?? null);
    for (const line of piece.split('\n')) {
      const sign = fenceIn(line, open?.sign ?? null);
      if (sign === null) continue;
      if (!open) open = { sign, at };
      else {
        ends.fill(at, open.at + 1, at + 1);
        open = null;
      }
    }
  });
  return { signs, ends };
}

/**
 * Three backticks make code of all that stands below, until three more end it.
 * While somebody has only typed the first ones, the text everybody shares is to
 * keep what stands below as it is, so there the code ends before it.
 * `done`: nobody is typing any more, and what is closed counts as it is written.
 */
export function closed(was: string, now: string, done = false): string {
  const [before, pieces] = [was.split(GAP), now.split(GAP)];
  const kept = new Map(align(before, pieces).flatMap((at, index) => (at === null ? [] : [[at, index] as const])));
  const [then, here] = [fences(before), fences(pieces)];
  const taken = pieces.findIndex((_, at) => {
    const from = kept.get(at);
    if (from === undefined || here.signs[at] === null || then.signs[from] !== null) return false;
    const end = here.ends[at] ?? null;
    // Ended by what was typed just now it is meant so.
    return end === null || (!done && kept.has(end));
  });
  if (taken < 0) return now;
  const sign = here.signs[taken]!;
  return [...pieces.slice(0, taken - 1), `${pieces[taken - 1]!}\n${sign}`, ...pieces.slice(taken)].join(GAP);
}

/** A comment of HTML has no place in a text, and is lost there. What it says becomes words that readers do not get. */
export function saidAside(markdown: string): string {
  if (!markdown.includes('<!--')) return markdown;
  let open: string | null = null;
  const lines = markdown.split('\n');
  const inCode = lines.map((line) => {
    const sign = fenceIn(line, open);
    const was = open !== null || sign !== null;
    if (sign !== null) open = open === null ? sign : null;
    return was;
  });
  // Code stands aside while the comments are looked for, those of several lines too.
  const code: string[] = [];
  const aside = (text: string) => `\u{e000}${code.push(text) - 1}\u{e001}`;
  return lines.map((line, at) => (inCode[at] ? aside(line) : line.replace(/(`+)(?!`).+?(?<!`)\1(?!`)/gu, aside))).join('\n')
    .replace(/<!--([^]*?)-->/gu, (_, said: string) => said.split('\n').map((line) => (line.trim() ? `<span hidden>${line.trim()}</span>` : line)).join('\n'))
    .replace(/\u{e000}(\d+)\u{e001}/gu, (_, at: string) => code[Number(at)]!);
}

// --- Which place is which ---

/** What a line begins with that is not of its words. */
export const LEAD = /^(?:[ \t]*(?:#{1,6} |[-*+] (?:\[[ x]\] )?|\d+[.)] |> ?))+/u;
const startOf = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1;

/** Where each letter of a block stands in its Markdown. */
function lettersIn(markdown: string, words: string, isCode: boolean): number[] {
  const found: number[] = [];
  let at = isCode ? markdown.indexOf('\n') + 1 : 0;
  for (const letter of words) {
    let next = at;
    for (; next < markdown.length; next += 1) {
      if (!isCode && (!next || markdown[next - 1] === '\n')) next += LEAD.exec(markdown.slice(next, next + 80))?.[0].length ?? 0;
      if (markdown[next] === letter[0]) break;
      // Where a link leads is not of its words.
      if (!isCode && markdown.startsWith('](', next)) next = Math.max(next, markdown.indexOf(')', next));
    }
    // One that is written another way, such as &lt;, stands where the last one did.
    if (next < markdown.length) at = next;
    for (let part = 0; part < letter.length; part += 1) found.push(at + part);
    if (next < markdown.length) at += letter.length;
  }
  return found;
}

interface Piece { markdown: string; /** Where it begins in the Markdown of all. */ from: number; /** Where the block begins in the text. */ pos: number; node: ProseMirrorNode }

/** The whole text as Markdown, and where each of its blocks is in it. */
export function piecesOf(doc: ProseMirrorNode, write: (block: ProseMirrorNode) => string): { markdown: string; pieces: Piece[] } {
  const pieces: Piece[] = [];
  let from = 0;
  doc.forEach((node, pos) => {
    const markdown = write(node);
    pieces.push({ markdown, from, pos, node });
    from += markdown.length + GAP.length;
  });
  const all = pieces.map(({ markdown }) => markdown).join(GAP);
  // Empty lines at the ends are not said.
  const lead = Math.max(0, all.search(/[^ \t\r\n]/u));
  for (const piece of pieces) piece.from = Math.max(0, piece.from - lead);
  return { markdown: all.slice(lead).replace(/[ \t\r\n]+$/u, ''), pieces };
}

function lettersOf({ node, pos }: Piece) {
  const at: number[] = [];
  let words = '';
  node.descendants((child, offset) => {
    if (!child.isText) return;
    for (let index = 0; index < child.text!.length; index += 1) at.push(pos + 1 + offset + index);
    words += child.text!;
  });
  return { words, at };
}

/** Where a place in the text is in its Markdown. */
export function toSource(pieces: Piece[], pos: number): number {
  const piece = pieces.findLast((one) => one.pos <= pos) ?? pieces[0];
  if (!piece) return 0;
  const { words, at } = lettersOf(piece);
  const letters = lettersIn(piece.markdown, words, Boolean(piece.node.type.spec.code));
  const next = at.findIndex((one) => one >= pos);
  const before = (next < 0 ? at.length : next) - 1;
  // At the start of a line it is before the next letter, and else behind the last one.
  if (next >= 0 && at[next] === pos && (before < 0 || at[before] !== pos - 1)) return piece.from + letters[next]!;
  return piece.from + (before < 0 ? LEAD.exec(piece.markdown)?.[0].length ?? 0 : letters[before]! + 1);
}

/** Where a place in the Markdown is in the text. */
export function toText(pieces: Piece[], offset: number): number {
  const piece = pieces.findLast(({ from, markdown }) => from <= offset && (markdown || from === offset)) ?? pieces[0];
  if (!piece) return 0;
  const { words, at } = lettersOf(piece);
  const letters = lettersIn(piece.markdown, words, Boolean(piece.node.type.spec.code));
  const here = offset - piece.from;
  const next = letters.findIndex((one) => one >= here);
  const before = (next < 0 ? letters.length : next) - 1;
  if (next >= 0 && (before < 0 || letters[before]! < startOf(piece.markdown, here))) return at[next]!;
  return before < 0 ? piece.pos + (piece.node.isLeaf ? 0 : 1) : at[before]! + 1;
}

/** The same place after the Markdown was written anew, with `-` for `*` and more or fewer spaces. */
export function samePlace(was: string, now: string, offset: number): number {
  if (was === now) return offset;
  const count = (text: string) => text.replace(/\s/gu, '').length;
  const wanted = count(was.slice(0, offset));
  let [at, seen] = [0, 0];
  while (at < now.length && seen < wanted) { if (!/\s/u.test(now[at]!)) seen += 1; at += 1; }
  const line = was.slice(startOf(was, offset)).split('\n', 1)[0]!.trim();
  const column = Math.max(0, Math.min(line.length, offset - was.indexOf(line, startOf(was, offset))));
  if (!line) return at;
  let best = -1;
  for (let found = now.indexOf(line); found >= 0; found = now.indexOf(line, found + 1)) if (best < 0 || Math.abs(found + column - at) < Math.abs(best + column - at)) best = found;
  return best < 0 ? at : best + column;
}
