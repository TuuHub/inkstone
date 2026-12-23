// Two states of a text, told apart: as changes that can each be taken or left
// on their own, and within one, letter by letter.

import { Fragment, Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model';

export interface Hunk {
  /** In the text as it stood. Equal when something only comes in. */
  from: number;
  to: number;
  /** What stands there afterwards. */
  content: Fragment;
  /** Part of one line, rather than whole blocks. */
  inline: boolean;
}

/** The pairs both lists share, in order: a longest common subsequence. */
export function shared<T>(a: readonly T[], b: readonly T[], same: (a: T, b: T) => boolean): [number, number][] {
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lengths[i]![j] = same(a[i]!, b[j]!) ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (same(a[i]!, b[j]!)) pairs.push([i++, j++]);
    else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return pairs;
}

// --- Within a line --------------------------------------------------------------------

interface Token { text: string; key: string; from: number; to: number }

/** Words where a script has spaces, single letters where it has none. */
function tokens(content: Fragment): Token[] {
  const all: Token[] = [];
  let at = 0;
  content.forEach((node) => {
    if (!node.isText) {
      all.push({ text: '', key: JSON.stringify(node.toJSON()), from: at, to: at + node.nodeSize });
      at += node.nodeSize;
      return;
    }
    const marks = node.marks.length ? JSON.stringify(node.marks.map((mark) => mark.toJSON() as object)) : '';
    for (const [text] of node.text!.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}\p{M}'’_]+|\s+|[\s\S]/gu)) {
      // The pattern has no `u` fallback for half a character, so lengths add up.
      all.push({ text, key: `${text}\0${marks}`, from: at, to: at + text.length });
      at += text.length;
    }
  });
  return all;
}

/** A stretch of one line: kept, taken out, put in, or one for the other. */
export interface Piece { from: number; to: number; newFrom: number; newTo: number; same: boolean }
/** Beyond this, comparing word by word costs more than it tells. */
const MOST = 4_000_000;

/** How `now` came out of `was`, both the content of one line. */
export function diffLine(was: Fragment, now: Fragment): Piece[] {
  const [a, b] = [tokens(was), tokens(now)];
  const whole: Piece[] = [{ from: 0, to: was.size, newFrom: 0, newTo: now.size, same: false }];
  if (a.length * b.length > MOST) return whole;
  const kept = shared(a, b, (one, other) => one.key === other.key);
  const letters = kept.reduce((sum, [i]) => sum + (/[\p{L}\p{N}]/u.test(a[i]!.text) ? a[i]!.to - a[i]!.from : 0), 0);
  // Too little in common to read as an edit of it.
  if (letters < Math.min(was.size, now.size) * 0.3) return whole;

  const found: Piece[] = [];
  const put = (piece: Piece) => {
    if (piece.from === piece.to && piece.newFrom === piece.newTo) return;
    const last = found.at(-1);
    if (last && last.same === piece.same) { last.to = piece.to; last.newTo = piece.newTo; } else found.push(piece);
  };
  let i = 0;
  let j = 0;
  for (const [nextI, nextJ] of [...kept, [a.length, b.length] as [number, number]]) {
    const [from, newFrom] = [a[i]?.from ?? was.size, b[j]?.from ?? now.size];
    const [to, newTo] = [a[nextI]?.from ?? was.size, b[nextJ]?.from ?? now.size];
    put({ from, to, newFrom, newTo, same: false });
    if (nextI < a.length) put({ from: to, to: a[nextI]!.to, newFrom: newTo, newTo: b[nextJ]!.to, same: true });
    i = nextI + 1;
    j = nextJ + 1;
  }
  // A letter or two that happen to match between two changes only break up what is read as one.
  const smooth: Piece[] = [];
  for (const [index, piece] of found.entries()) {
    const words = was.textBetween(piece.from, piece.to, '', ' ').match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu)?.length ?? 0;
    const slight = piece.same && index > 0 && index < found.length - 1 && words <= 1 && piece.to - piece.from <= 4;
    const last = smooth.at(-1);
    if (last && !last.same && (slight || !piece.same)) { last.to = piece.to; last.newTo = piece.newTo; } else smooth.push({ ...piece });
  }
  return smooth;
}

// --- Between texts ---------------------------------------------------------------------

/** 0 to 1: how much of one line is in the other. */
function likeness(a: ProseMirrorNode, b: ProseMirrorNode): number {
  const count = (text: string) => {
    const pairs = new Map<string, number>();
    for (let i = 0; i < text.length - 1; i += 1) pairs.set(text.slice(i, i + 2), (pairs.get(text.slice(i, i + 2)) ?? 0) + 1);
    return pairs;
  };
  const [one, other] = [a.textContent, b.textContent];
  if (one.length < 2 || other.length < 2) return one === other ? 1 : 0;
  const theirs = count(other);
  let both = 0;
  for (const [pair, times] of count(one)) both += Math.min(times, theirs.get(pair) ?? 0);
  return (2 * both) / (one.length + other.length - 2);
}

const canPair = (a: ProseMirrorNode, b: ProseMirrorNode) => a.sameMarkup(b) && !a.isAtom && (a.inlineContent || !b.inlineContent);

/** Which of the blocks taken out became which of the ones put in. */
function pairs(olds: ProseMirrorNode[], news: ProseMirrorNode[]): [number, number][] {
  if (olds.length === 1 && news.length === 1) return canPair(olds[0]!, news[0]!) ? [[0, 0]] : [];
  const all: { i: number; j: number; like: number }[] = [];
  olds.forEach((old, i) => news.forEach((now, j) => { if (canPair(old, now)) { const like = likeness(old, now); if (like > 0.35) all.push({ i, j, like }); } }));
  const taken: [number, number][] = [];
  for (const { i, j } of all.sort((a, b) => b.like - a.like)) {
    // In order, and each once.
    if (taken.every(([m, n]) => (m < i && n < j) || (m > i && n > j))) taken.push([i, j]);
  }
  return taken.sort((a, b) => a[0] - b[0]);
}

function compare(was: ProseMirrorNode, now: ProseMirrorNode, start: number, found: Hunk[]): void {
  if (was.inlineContent) {
    const parts = diffLine(was.content, now.content).filter((piece) => !piece.same);
    if (!parts.length) return;
    const [first, last] = [parts[0]!, parts.at(-1)!];
    found.push({ from: start + first.from, to: start + last.to, content: now.content.cut(first.newFrom, last.newTo), inline: true });
    return;
  }
  const offsets: number[] = [];
  was.forEach((_, offset) => { offsets.push(start + offset); });
  offsets.push(start + was.content.size);
  const [olds, news] = [[...was.children], [...now.children]];
  let i = 0;
  let j = 0;
  for (const [nextI, nextJ] of [...shared(olds, news, (a, b) => a.eq(b)), [olds.length, news.length] as [number, number]]) {
    const [gone, come] = [olds.slice(i, nextI), news.slice(j, nextJ)];
    let m = 0;
    let n = 0;
    for (const [nextM, nextN] of [...pairs(gone, come), [gone.length, come.length] as [number, number]]) {
      if (nextM > m || nextN > n) found.push({ from: offsets[i + m]!, to: offsets[i + nextM]!, content: Fragment.fromArray(come.slice(n, nextN)), inline: false });
      if (nextM < gone.length) compare(gone[nextM]!, come[nextN]!, offsets[i + nextM]! + 1, found);
      m = nextM + 1;
      n = nextN + 1;
    }
    i = nextI + 1;
    j = nextJ + 1;
  }
}

/**
 * What one change comes down to, last to first: a line with two words changed
 * gives two. Made one after another, they leave alone what lies between them,
 * and with it whatever holds on to it.
 */
export function splitHunk(was: ProseMirrorNode, { from, to, content, inline }: Hunk): Hunk[] {
  if (!inline) return [{ from, to, content, inline }];
  return diffLine(was.slice(from, to).content, content).filter((piece) => !piece.same).reverse()
    .map((piece) => ({ from: from + piece.from, to: from + piece.to, content: content.cut(piece.newFrom, piece.newTo), inline }));
}

/** The text with that change made. */
export const applyHunk = (doc: ProseMirrorNode, { from, to, content }: Hunk): ProseMirrorNode => doc.replace(from, to, new Slice(content, 0, 0));

/** The changes that make `now` of `was`, first to last. */
export function diff(was: ProseMirrorNode, now: ProseMirrorNode): Hunk[] {
  const found: Hunk[] = [];
  compare(was, now, 0, found);
  return found;
}
