// The signs of Markdown that a text no longer has: where they would stand, on
// which side of each the caret is, and what becomes of the words when one of
// them is written or taken away.

import type { Mark, MarkType, ResolvedPos, Schema } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

/** By the names Tiptap has for them, from the outermost in. Underlined words have no sign in Markdown. */
const WRITTEN: Record<string, (mark: Mark) => [open: string, close: string]> = {
  link: ({ attrs }) => ['[', `](${String(attrs.href ?? '')})`],
  bold: () => ['**', '**'],
  italic: () => ['*', '*'],
  strike: () => ['~~', '~~'],
  highlight: () => ['==', '=='],
  code: () => ['`', '`'],
};
const ORDER = Object.keys(WRITTEN);
/** The sign that stands on both sides of words, where there is one. */
export const signOf = (name: string): string | null => (name === 'link' || !Object.hasOwn(WRITTEN, name) ? null : WRITTEN[name]!({ attrs: {} } as Mark)[0]);
const deep = ({ mark }: { mark: Mark }) => ORDER.indexOf(mark.type.name);
const signed = (marks: readonly Mark[]) => marks.filter(({ type }) => Object.hasOwn(WRITTEN, type.name));
const without = (marks: readonly Mark[], others: readonly Mark[]) => marks.filter((mark) => !mark.isInSet(others));
const same = (some: readonly Mark[], others: readonly Mark[]) => some.length === others.length && !without(some, others).length;

/** Words that are bold, or lead somewhere, from the first to the last. */
export interface Span { mark: Mark; from: number; to: number; open: string; close: string }
/** One sign, at the beginning or at the end of its words. */
export interface Sign { span: Span; opens: boolean; text: string }

/** All around `$at` that has this mark. The child before or after it is known to have it. */
function spanOf($at: ResolvedPos, mark: Mark, before: boolean): Span {
  const { parent } = $at;
  const start = $at.start();
  const near = before ? parent.childBefore($at.parentOffset) : parent.childAfter($at.parentOffset);
  let [first, last, from, to] = [near.index, near.index, near.offset, near.offset + near.node!.nodeSize];
  while (first > 0 && mark.isInSet(parent.child(first - 1).marks)) { first -= 1; from -= parent.child(first).nodeSize; }
  while (last < parent.childCount - 1 && mark.isInSet(parent.child(last + 1).marks)) { last += 1; to += parent.child(last).nodeSize; }
  const [open, close] = WRITTEN[mark.type.name]!(mark);
  return { mark, from: start + from, to: start + to, open, close };
}

const marksBeside = ($at: ResolvedPos) => ({ before: signed($at.nodeBefore?.marks ?? []), after: signed($at.nodeAfter?.marks ?? []) });
const isPlace = ($at: ResolvedPos) => $at.parent.isTextblock && !$at.parent.type.spec.code;

/** The signs that stand at one place, in the order they are read: what ends there, and then what begins. */
export function signsAt($at: ResolvedPos): Sign[] {
  if (!isPlace($at)) return [];
  const { before, after } = marksBeside($at);
  const ends = without(before, after).map((mark) => spanOf($at, mark, true)).sort((a, b) => b.from - a.from || deep(b) - deep(a));
  const begins = without(after, before).map((mark) => spanOf($at, mark, false)).sort((a, b) => b.to - a.to || deep(a) - deep(b));
  return [...ends.map((span) => ({ span, opens: false, text: span.close })), ...begins.map((span) => ({ span, opens: true, text: span.open }))];
}

/** What is written after the first `past` of them. */
function marksPast(signs: Sign[], past: number, $at: ResolvedPos): Mark[] {
  const { before, after } = marksBeside($at);
  const ends = signs.filter(({ opens }) => !opens).length;
  const own = signs.slice(...(past <= ends ? [past, ends] : [ends, past])).map(({ span }) => span.mark);
  return [...before.filter((mark) => mark.isInSet(after)), ...own].reduce<readonly Mark[]>((all, mark) => mark.addToSet(all), $at.marks().filter(({ type }) => !Object.hasOwn(WRITTEN, type.name))) as Mark[];
}

export interface Caret {
  $at: ResolvedPos;
  signs: Sign[];
  /** How many of them stand before the caret. */
  past: number;
  /** What was switched on for words that are not there yet. */
  waiting: Mark[];
}

export function caretIn({ selection, storedMarks }: Pick<EditorState, 'selection' | 'storedMarks'>): Caret | null {
  if (!(selection instanceof TextSelection) || !selection.empty || !isPlace(selection.$from)) return null;
  const $at = selection.$from;
  const signs = signsAt($at);
  const { before, after } = marksBeside($at);
  const active = signed(storedMarks ?? $at.marks());
  const waiting = without(active, [...before, ...after]);
  const now = without(active, waiting);
  const places = [...signs.keys(), signs.length];
  const past = places.find((place) => same(signed(marksPast(signs, place, $at)), now)) ?? signs.filter(({ opens }) => !opens).length;
  return { $at, signs, past, waiting };
}

/** Every span the caret is in or beside. */
export function spansAt($at: ResolvedPos): Span[] {
  if (!isPlace($at)) return [];
  const { before, after } = marksBeside($at);
  return [...before.map((mark) => spanOf($at, mark, true)), ...without(after, before).map((mark) => spanOf($at, mark, false))];
}

/** Puts the caret there, behind so many of the signs. */
export function goTo(tr: Transaction, at: number, past: number): Transaction {
  tr.setSelection(TextSelection.create(tr.doc, at));
  const { $from } = tr.selection;
  return tr.setStoredMarks(marksPast(signsAt($from), past, $from));
}

// --- As words ----------------------------------------------------------------------

/** The signs of these words become letters like any others, and the words lose what the signs gave them. Gives back where each begins. */
function spell(tr: Transaction, { mark, from, to, open, close }: Span): { open: number; close: number } {
  const last = tr.doc.resolve(to).nodeBefore?.marks ?? [];
  // What lies around these words lies around the signs as well.
  const around = (tr.doc.resolve(from).nodeAfter?.marks ?? []).filter((one) => !one.eq(mark) && !one.type.spec.code && one.isInSet(last));
  const { schema } = tr.doc.type;
  tr.removeMark(from, to, mark).insert(to, schema.text(close, around)).insert(from, schema.text(open, around));
  return { open: from, close: to + open.length };
}

const PAIRED: [sign: string, ...marks: string[]][] = [['***', 'bold', 'italic'], ['**', 'bold'], ['*', 'italic'], ['~~', 'strike'], ['==', 'highlight'], ['`', 'code']];
/** Two of them on both sides of words in Latin letters are more likely sums: 2*3*4. */
const LETTER = /[\\\p{Script=Latin}\p{N}]/u;

/** The words between a sign at `at` and the same sign on the other side of them become what the two say. `typed`: one that has just been closed by its last letter is left to the rules everybody has. */
function pair(tr: Transaction, at: number, typed = false): boolean {
  const $at = tr.doc.resolve(at);
  if (!isPlace($at)) return false;
  const { parent } = $at;
  const start = $at.start();
  let text = '';
  parent.forEach((child) => { text += child.isText ? (child.marks.some(({ type }) => type.spec.code) ? '\0'.repeat(child.nodeSize) : child.text!) : '\ufffc'.repeat(child.nodeSize); });
  const own = $at.parentOffset;
  const sign = [text[own - 1], text[own]].find((letter) => letter && '*~=`'.includes(letter));
  if (!sign) return false;
  let [from, to] = [own, own];
  while (text[from - 1] === sign) from -= 1;
  while (text[to] === sign) to += 1;
  const long = to - from;
  const [, ...names] = PAIRED.find(([written]) => written === sign.repeat(long)) ?? [''];
  const types = names.map((name) => parent.type.schema.marks[name]).filter((type): type is MarkType => type !== undefined && parent.type.allowsMarkType(type));
  if (!types.length || types.length < names.length) return false;
  const begins = (place: number) => Boolean(text[place + long]?.trim()) && !LETTER.test(text[place - 1] ?? '');
  const ends = (place: number) => Boolean(text[place - 1]?.trim()) && !LETTER.test(text[place + long] ?? '');
  const runs = [...text.matchAll(new RegExp(`[${sign}]+`, 'gu'))].filter(([run]) => run.length === long).map(({ index }) => index);
  const after = begins(from) ? runs.find((place) => place > from && ends(place)) : undefined;
  const before = (typed && to === own) || !ends(from) ? undefined : runs.findLast((place) => place < from && begins(place));
  const [open, close] = after === undefined ? [before, from] : [from, after];
  if (open === undefined) return false;
  const inside = text.slice(open + long, close);
  if (sign === '`' && /[\0\ufffc]/u.test(inside)) return false;
  const [first, last] = [start + open, start + close];
  for (const type of types) tr.addMark(first + long, last, type.create());
  tr.delete(last, last + long).delete(first, first + long);
  // The caret stays with the sign that was written.
  const $now = tr.doc.resolve(after === undefined ? last - long : first);
  const signs = signsAt($now);
  const own2 = (one: Sign) => types.includes(one.span.mark.type) && one.opens === (after !== undefined);
  goTo(tr, $now.pos, signs.findLastIndex(own2) + 1);
  return true;
}

const plainAt = (tr: Transaction, at: number) => tr.setSelection(TextSelection.create(tr.doc, at)).setStoredMarks(tr.doc.resolve(at).marks().filter((mark) => !signed([mark]).length));

/** `*`, `~`, `=` or a backtick is written. Null where it is a letter like any other for now, or closes what was begun before it. `shown`: whether there are signs to see. */
export function writeSign(state: EditorState, letter: string, shown = true): Transaction | null {
  const caret = caretIn(state);
  if (!caret || !/^[*~=`]$/u.test(letter)) return null;
  const { $at, signs, past } = caret;
  // Nobody writes at a sign they do not see.
  if (!shown && signs.length) return null;
  if (signed(state.storedMarks ?? $at.marks()).some(({ type }) => type.spec.code)) return null;
  const { tr } = state;
  // One more beside the one of *so*: on its way to **so**.
  const beside = letter === '*' ? [signs[past - 1], signs[past]].find((sign) => sign?.span.mark.type.name === 'italic') : undefined;
  if (beside) {
    const { open, close } = spell(tr, beside.span);
    const at = beside.opens ? open : close;
    tr.insertText(letter, at);
    if (!pair(tr, at + 1)) plainAt(tr, at + (beside === signs[past - 1] ? 2 : 1));
    return tr;
  }
  tr.insertText(letter, $at.pos);
  return pair(tr, $at.pos + 1, true) ? tr : null;
}

/** One letter of a sign is taken away. Null where the caret is beside none. */
export function eraseSign(state: EditorState, back: boolean): Transaction | null {
  const caret = caretIn(state);
  if (!caret) return null;
  const { $at, signs, past, waiting } = caret;
  const { tr } = state;
  if (waiting.length) return tr.setStoredMarks(without(state.storedMarks ?? [], waiting));
  const sign = signs[back ? past - 1 : past];
  if (sign) {
    const places = spell(tr, sign.span);
    const from = (sign.opens ? places.open : places.close) + (back ? sign.text.length - 1 : 0);
    tr.delete(from, from + 1);
    if (!pair(tr, from)) plainAt(tr, from);
    return tr;
  }
  // One that is only a letter, and what is left of it may be the pair of another.
  const at = back ? $at.pos - 1 : $at.pos;
  if (at < $at.start() || at >= $at.end() || !/^[*~=`]$/u.test(tr.doc.textBetween(at, at + 1))) return null;
  if (signed(tr.doc.resolve(at).nodeAfter?.marks ?? []).some(({ type }) => type.spec.code)) return null;
  tr.delete(at, at + 1);
  return pair(tr, at) ? tr : null;
}

/** Leads the words somewhere else, or nowhere. */
export function leadTo(tr: Transaction, { mark, from, to }: Span, href: string | null): Transaction {
  tr.removeMark(from, to, mark);
  return href ? tr.addMark(from, to, mark.type.create({ ...mark.attrs, href })) : tr;
}

export const hasSigns = ({ marks }: Schema): boolean => ORDER.some((name) => marks[name]);
