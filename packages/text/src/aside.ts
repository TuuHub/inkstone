// What a writer keeps in a text and readers do not get: words that are hidden
// from them, and other ways to say a sentence. Both lie where they belong, and
// not in a file beside it. Whatever goes out is `forReaders`.

import { Mark, type JSONContent, type MarkdownParseHelpers, type MarkdownToken } from '@tiptap/core';
import { Fragment, Slice, type Mark as ProseMirrorMark, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';

/** The other ways to say it, before and after the one that is shown. */
export interface Others { before: JSONContent[][]; after: JSONContent[][] }

const isLine = (value: unknown): value is JSONContent[] => Array.isArray(value) && value.every((node) => typeof node === 'object' && node !== null && typeof (node as JSONContent).type === 'string');
const lines = (value: unknown): JSONContent[][] => (Array.isArray(value) ? value.filter(isLine) : []);
function readOthers(text: string | null): Others | false {
  try {
    const [before, after] = JSON.parse(text ?? '') as unknown[];
    const others = { before: lines(before), after: lines(after) };
    return others.before.length + others.after.length ? others : false;
  } catch {
    return false;
  }
}

// --- In Markdown ---------------------------------------------------------------------

/** One that never closes would be looked for to the end of the text. */
const LONGEST = 40_000;
const HIDDEN = '<span hidden>';
const CHOICE = '<span data-alternatives>';
const OTHER = '<span data-alternative hidden>';
const CLOSE = '</span>';

/** What is between a tag at the start and the one that closes it. */
function within(source: string, open: string): { raw: string; inside: string } | null {
  if (!source.startsWith(open)) return null;
  let depth = 0;
  // Code says what it says, also of tags.
  for (const { 0: said, index } of source.slice(0, LONGEST).matchAll(/`+[^`]*`+|<span\b[^>]*>|<\/span>/giu)) {
    if (said.startsWith('`')) continue;
    depth += said.startsWith('</') ? -1 : 1;
    if (!depth) return { raw: source.slice(0, index + said.length), inside: source.slice(open.length, index) };
  }
  return null;
}

/** What is chosen, and what stands before and after it. */
function parts(inside: string): { before: string[]; chosen: string; after: string[] } {
  const said = { before: [] as string[], chosen: '', after: [] as string[] };
  let at = 0;
  while (at < inside.length) {
    const other = within(inside.slice(at), OTHER);
    if (other) (said.chosen ? said.after : said.before).push(other.inside);
    const next = inside.indexOf(OTHER, at + 1);
    const end = other ? at + other.raw.length : next < 0 ? inside.length : next;
    if (!other) said.chosen += inside.slice(at, end);
    at = end;
  }
  return said;
}

type Told = MarkdownToken & { before?: MarkdownToken[][]; after?: MarkdownToken[][] };
interface Lexer { inlineTokens: (source: string) => MarkdownToken[] }

/** Not inclusive: what is written after hidden words is not meant to be hidden. */
export const HiddenMark = Mark.create({
  name: 'hidden',
  priority: 1100,
  inclusive: false,
  // Only what was hidden here. Pages elsewhere hide words for reasons of their own.
  parseHTML: () => [{ tag: 'span[data-hidden]' }],
  renderHTML: () => ['span', { 'data-hidden': '' }, 0],
  markdownTokenName: 'hidden',
  markdownTokenizer: {
    name: 'hidden',
    level: 'inline',
    start: (source: string) => source.indexOf(HIDDEN),
    tokenize(source: string, _tokens: MarkdownToken[], lexer: Lexer): MarkdownToken | undefined {
      const it = within(source, HIDDEN);
      return it?.inside.trim() ? { type: 'hidden', raw: it.raw, text: it.inside, tokens: lexer.inlineTokens(it.inside) } as MarkdownToken : undefined;
    },
  },
  parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers) => helpers.applyMark('hidden', helpers.parseInline(token.tokens ?? [])),
});

export const AlternativesMark = Mark.create({
  name: 'alternatives',
  priority: 1110,
  // Written over from end to end, a sentence is still the same one of them.
  inclusive: true,
  addAttributes: () => ({
    before: { default: [], rendered: false },
    after: { default: [], rendered: false },
  }),
  parseHTML: () => [{ tag: 'span[data-alternatives]', getAttrs: (element) => readOthers(element.getAttribute('data-alternatives')) }],
  renderHTML: ({ mark: { attrs } }) => ['span', { 'data-alternatives': JSON.stringify([attrs.before, attrs.after]) }, 0],
  markdownTokenName: 'alternatives',
  markdownTokenizer: {
    name: 'alternatives',
    level: 'inline',
    start: (source: string) => source.indexOf(CHOICE),
    tokenize(source: string, _tokens: MarkdownToken[], lexer: Lexer): MarkdownToken | undefined {
      const it = within(source, CHOICE);
      if (!it) return undefined;
      const { before, chosen, after } = parts(it.inside);
      const read = (all: string[]) => all.filter((text) => text.trim()).map((text) => lexer.inlineTokens(text));
      return chosen.trim() ? { type: 'alternatives', raw: it.raw, text: chosen, tokens: lexer.inlineTokens(chosen), before: read(before), after: read(after) } as Told as MarkdownToken : undefined;
    },
  },
  parseMarkdown(token: MarkdownToken, helpers: MarkdownParseHelpers) {
    const { before = [], after = [], tokens = [] } = token as Told;
    const chosen = helpers.parseInline(tokens);
    const said = (all: MarkdownToken[][]) => all.map((one) => helpers.parseInline(one));
    return before.length + after.length ? helpers.applyMark('alternatives', chosen, { before: said(before), after: said(after) }) : chosen;
  },
});

/** Both are around a text, and neither takes the place of how it looks. */
export const ASIDES: ReadonlySet<string> = new Set(['hidden', 'alternatives']);

// --- Where they are ------------------------------------------------------------------

interface Stretch<T> { from: number; to: number; what: T | null }
/**
 * Which pieces of a line belong together. A shared text keeps no marks on what
 * is no text, such as a formula: it goes with the words on both sides of it, and
 * with `edges` also where the line has words on one side of it only.
 */
function stretches<T>(length: number, of: (index: number) => T | null | undefined, same: (a: T, b: T) => boolean, edges: boolean): Stretch<T>[] {
  const said = Array.from({ length }, (_, index) => of(index));
  const all: Stretch<T>[] = [];
  for (let index = 0; index < length; index += 1) {
    let what = said[index];
    if (what === undefined) {
      const [before, after] = [said.slice(0, index).findLast((one) => one !== undefined), said.slice(index).find((one) => one !== undefined)];
      what = before && after ? (same(before, after) ? before : null) : edges && (before === undefined || after === undefined) ? before ?? after ?? null : null;
    }
    const last = all.at(-1);
    if (last && (last.what === what || (last.what && what && same(last.what, what)))) last.to = index + 1;
    else all.push({ from: index, to: index + 1, what });
  }
  return all;
}

const markOf = (node: ProseMirrorNode, name: string) => (node.isText ? node.marks.find(({ type }) => type.name === name) ?? null : undefined);
/** In a line, from its start. */
function marksIn(line: ProseMirrorNode, name: 'hidden' | 'alternatives'): { from: number; to: number; mark: ProseMirrorMark }[] {
  if (!line.children.some((node) => markOf(node, name))) return [];
  const ends = line.children.reduce<number[]>((all, node) => [...all, all.at(-1)! + node.nodeSize], [0]);
  return stretches(line.childCount, (index) => markOf(line.child(index), name), (a, b) => a.eq(b), name === 'hidden')
    .flatMap(({ from, to, what }) => (what ? [{ from: ends[from]!, to: ends[to]!, mark: what }] : []));
}

export interface Choice { from: number; to: number; mark: ProseMirrorMark; /** Every way to say it, in order. */ all: JSONContent[][]; /** The one that is shown. */ at: number }
/** The sentences of a line that can be said in more than one way. `start`: where the line's own content begins. */
export const choicesIn = (line: ProseMirrorNode, start = 0): Choice[] => marksIn(line, 'alternatives').map(({ from, to, mark }) => {
  const { before, after } = mark.attrs as Others;
  return { from: start + from, to: start + to, mark, all: [...before, lineOf(line.content.cut(from, to)), ...after], at: before.length };
});
export const hiddenIn = (line: ProseMirrorNode, start = 0): { from: number; to: number }[] => marksIn(line, 'hidden').map(({ from, to }) => ({ from: start + from, to: start + to }));

/** Part of a line, by itself. */
export function lineOf(content: Fragment): JSONContent[] {
  const all: JSONContent[] = [];
  content.forEach((node) => all.push(node.mark(node.marks.filter(({ type }) => type.name !== 'alternatives')).toJSON() as JSONContent));
  return all;
}

/** A line of Markdown with the tags for both. `write`: how the rest of it is written. */
export function writeAsides(nodes: JSONContent[], write: (nodes: JSONContent[]) => string): string {
  const has = (name: string) => nodes.some(({ marks }) => marks?.some(({ type }) => type === name));
  const without = (all: JSONContent[]) => all.map((node) => (node.marks ? { ...node, marks: node.marks.filter(({ type }) => !ASIDES.has(type)) } : node));
  const cut = (all: JSONContent[], name: string) => stretches(all.length, (index) => (all[index]!.type === 'text' ? all[index]!.marks?.find(({ type }) => type === name) ?? null : undefined), (a, b) => JSON.stringify(a.attrs) === JSON.stringify(b.attrs), name === 'hidden')
    .map(({ from, to, what }) => ({ what, inside: all.slice(from, to) }));
  const veiled = (all: JSONContent[]) => cut(all, 'hidden').map(({ what, inside }) => (what ? `${HIDDEN}${write(without(inside))}${CLOSE}` : write(without(inside)))).join('');
  if (!has('hidden') && !has('alternatives')) return write(nodes);
  return cut(nodes, 'alternatives').map(({ what, inside }) => {
    if (!what) return veiled(inside);
    const { before, after } = what.attrs as Others;
    const others = (all: JSONContent[][]) => all.map((one) => `${OTHER}${veiled(one)}${CLOSE}`).join('');
    return `${CHOICE}${others(before)}${veiled(inside)}${others(after)}${CLOSE}`;
  }).join('');
}

// --- What readers get ----------------------------------------------------------------

interface Range { from: number; to: number }
const GOES = new Set(['paragraph', 'heading', 'callout', 'blockquote', 'toggle', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem']);
const lettersOf = (line: ProseMirrorNode) => line.textBetween(0, line.content.size, undefined, (leaf) => (leaf.type.name === 'hardBreak' ? '\n' : '\ufffc'));

/** What of a line goes, with one of the two blanks or line breaks that would meet there. */
function tidied(line: ProseMirrorNode, ranges: Range[]): Range[] {
  const text = lettersOf(line);
  return text.length !== line.content.size ? ranges : ranges.map(({ from, to }) => {
    const [before, after] = [text[from - 1] ?? '\n', text[to] ?? '\n'];
    if (!/\s/u.test(before) || !/\s/u.test(after)) return { from, to };
    return to < text.length ? { from, to: to + 1 } : { from: Math.max(0, from - 1), to };
  });
}

/** What has to go from a block for these parts of its lines to be gone, and whether nothing is left of it then. */
function cutsIn(node: ProseMirrorNode, start: number, goes: (line: ProseMirrorNode) => Range[]): { cuts: Range[]; gone: boolean } {
  if (node.isTextblock) {
    const ranges = goes(node);
    if (!ranges.length) return { cuts: [], gone: false };
    const text = lettersOf(node);
    const left = ranges.toReversed().reduce((rest, { from, to }) => rest.slice(0, from) + rest.slice(to), text);
    if (!left.trim()) return { cuts: [{ from: start, to: start + node.content.size }], gone: GOES.has(node.type.name) };
    return { cuts: tidied(node, ranges).map(({ from, to }) => ({ from: start + from, to: start + to })), gone: false };
  }
  let at = start;
  const inside = node.children.map((child) => {
    const from = at;
    at += child.nodeSize;
    return { child, from, to: at, ...cutsIn(child, from + 1, goes) };
  });
  const empty = inside.filter(({ gone }) => gone);
  // A cell stays, or the ones after it would move. And there has to be something in whatever stays.
  const stands = (without: typeof inside) => !node.type.spec.tableRole && node.type.validContent(Fragment.from(inside.filter((one) => !without.includes(one)).map(({ child }) => child)));
  const drop = [empty, empty.slice(1)].find(stands) ?? [];
  return {
    cuts: inside.flatMap((one) => (drop.includes(one) ? [{ from: one.from, to: one.to }] : one.cuts)),
    gone: empty.length > 0 && empty.length === inside.length && GOES.has(node.type.name) && !node.attrs.summary,
  };
}

/** What a footnote's own line begins with. */
export const NOTE = /^\s*\[\^([^\]\r\n]+)\]:/u;
/** The footnotes that a text speaks of. */
export function noted(doc: ProseMirrorNode): Set<string> {
  const names = new Set<string>();
  doc.descendants((node) => {
    if (!node.isTextblock || node.type.spec.code) return !node.type.spec.code;
    for (const [, name] of node.textContent.replace(NOTE, '').matchAll(/\[\^([^\]\r\n]+)\]/gu)) names.add(name!.trim());
    return false;
  });
  return names;
}

export interface ForReaders {
  node: ProseMirrorNode;
  /** Where a place of the text is in what readers get. */
  out: (pos: number, side?: -1 | 1) => number;
  /** And the other way round. */
  back: (pos: number, side?: -1 | 1) => number;
  /** Which block of the text one of theirs is, both counted from the start. */
  block: (index: number) => number;
}
const same = (pos: number) => pos;
const known = new WeakMap<ProseMirrorNode, ForReaders>();

/** A text without what is hidden, and with one way to say each sentence. */
export function forReaders(doc: ProseMirrorNode): ForReaders {
  const { hidden, alternatives } = doc.type.schema.marks;
  const has = [hidden, alternatives].filter((type) => type && doc.rangeHasMark(0, doc.content.size, type));
  if (!has.length) return { node: doc, out: same, back: same, block: same };
  const before = known.get(doc);
  if (before) return before;
  const tr = new Transform(doc);
  const cut = (goes: (line: ProseMirrorNode) => Range[]) => { for (const { from, to } of cutsIn(tr.doc, 0, goes).cuts.reverse()) tr.delete(from, to); };
  const said = noted(doc);
  cut((line) => hiddenIn(line));
  // A note goes with the last place that spoke of it.
  const still = noted(tr.doc);
  const lost = (line: ProseMirrorNode) => { const name = line.textContent.match(NOTE)?.[1]!.trim(); return name !== undefined && said.has(name) && !still.has(name); };
  if (still.size < said.size) cut((line) => (line.type.name === 'paragraph' && lost(line) ? [{ from: 0, to: line.content.size }] : []));
  for (const type of has) tr.removeMark(0, tr.doc.content.size, type);
  const back = tr.mapping.invert();
  const made: ForReaders = {
    node: tr.doc, out: (pos, side = 1) => tr.mapping.map(pos, side), back: (pos, side = 1) => back.map(pos, side),
    block: (index) => doc.resolve(back.map(tr.doc.children.slice(0, index).reduce((at, { nodeSize }) => at + nodeSize, 0), 1)).index(0),
  };
  known.set(doc, made);
  return made;
}

/** The same for a part of a text that is taken elsewhere. Hidden words that are all there is are meant. */
export function sliceForReaders(slice: Slice): Slice {
  let left = false;
  const within = (content: Fragment, top: boolean): Fragment => {
    const nodes: ProseMirrorNode[] = [];
    content.forEach((node) => {
      if (!node.isTextblock) { nodes.push(node.isLeaf ? node : node.copy(within(node.content, false))); left ||= node.isLeaf; return; }
      const line = lineForReaders(node);
      if (line.content.size) left = true;
      if (line.content.size || !node.content.size || !top || content.childCount === 1) nodes.push(line);
    });
    return Fragment.from(nodes);
  };
  const lineForReaders = (line: ProseMirrorNode): ProseMirrorNode => {
    let { content } = line;
    for (const { from, to } of hiddenIn(line).reverse()) content = content.cut(0, from).append(content.cut(to));
    return line.copy(Fragment.from(content.content.map((node) => node.mark(node.marks.filter(({ type }) => !ASIDES.has(type.name))))));
  };
  const content = within(slice.content, true);
  if (!left) return slice;
  const most = Slice.maxOpen(content);
  return new Slice(content, Math.min(slice.openStart, most.openStart), Math.min(slice.openEnd, most.openEnd));
}
