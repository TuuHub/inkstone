// Shows in the text itself what is not as it was before.

import { Extension } from '@tiptap/core';
import { DOMSerializer, Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import { diff, shared, splitHunk } from './diff.ts';

export interface Change {
  /** Positions in the text as it stands. Equal when something was only taken out. */
  from: number;
  to: number;
  kind: 'added' | 'changed' | 'removed';
  /** Inside a changed block: the part that differs. */
  inner?: { from: number; to: number };
  /** What was there before, for `removed`. */
  before?: string;
  /** The blocks that went where this one came. */
  among?: readonly ProseMirrorNode[];
}

/** Block by block: which are new, which are not as they were, and where some went. */
export function findChanges(before: ProseMirrorNode, after: ProseMirrorNode): Change[] {
  const [old, now] = [before.children, after.children];
  const starts: number[] = [];
  after.forEach((_, pos) => { starts.push(pos); });
  const changes: Change[] = [];
  let i = 0;
  let j = 0;
  for (const [nextI, nextJ] of [...shared(old, now, (a, b) => a.eq(b)), [old.length, now.length]] as [number, number][]) {
    const gone = old.slice(i, nextI);
    const come = now.slice(j, nextJ);
    come.forEach((block, index) => {
      const from = starts[j + index]!;
      const to = from + block.nodeSize;
      const was = gone[index];
      if (was && was.type === block.type) {
        const start = was.content.findDiffStart(block.content);
        const end = was.content.findDiffEnd(block.content);
        const inner = start === null || !end ? undefined
          // Repeated letters make the two ends cross; the later one wins.
          : { from: from + 1 + start, to: from + 1 + Math.max(start, end.b + Math.max(0, start - Math.min(end.a, end.b))) };
        changes.push({ from, to, kind: 'changed', inner, among: gone });
      } else changes.push({ from, to, kind: 'added', among: gone });
    });
    if (gone.length > come.length) {
      const at = nextJ < now.length ? starts[nextJ]! : after.content.size;
      changes.push({ from: at, to: at, kind: 'removed', before: gone.slice(come.length).map((block) => block.textContent).join(' ').trim() });
    }
    i = nextI + 1;
    j = nextJ + 1;
  }
  return changes;
}

// --- Everything that differs ------------------------------------------------------------

/** One place where a text differs from what it is held against. */
export interface Edit {
  /** In the text as it stands. Equal when something was only taken out. */
  from: number;
  to: number;
  /** What stood there. */
  gone: Fragment;
  /** Part of one line, rather than whole blocks. */
  inline: boolean;
  /** The same words, looking different. */
  restyled: boolean;
}

export function findEdits(before: ProseMirrorNode, after: ProseMirrorNode): Edit[] {
  // Told backwards, so that the places are those of the later text.
  return diff(after, before).flatMap((hunk) => splitHunk(after, hunk).reverse()).map(({ from, to, content, inline }) => ({
    from, to, gone: content, inline,
    restyled: inline && to > from && after.textBetween(from, to, '', '\ufffc') === content.textBetween(0, content.size, '', '\ufffc'),
  }));
}

/** By edit, the place it belongs to, counted from 0: all that was edited in one line of words is one place, and so is a block that came or went. */
export function placesOf(after: ProseMirrorNode, edits: Edit[]): number[] {
  let place = -1;
  let last = -1;
  return edits.map(({ from, inline }) => {
    const line = inline ? after.resolve(from).start() : -1;
    if (line < 0 || line !== last) place += 1;
    last = line;
    return place;
  });
}

const letters = (text: string) => text.replace(/\s+/gu, '').length;

/** How many letters came and went. */
export const countEdits = (after: ProseMirrorNode, edits: Edit[]): { added: number; removed: number } => edits.reduce((sum, { from, to, gone, restyled }) => (restyled ? sum : {
  added: sum.added + letters(after.textBetween(from, to)),
  removed: sum.removed + letters(gone.textBetween(0, gone.size)),
}), { added: 0, removed: 0 });

/** What is no longer there, as it looked. Only words and pictures: nothing in it may load or run. */
function goneFrom(gone: Fragment, inline: boolean, name: string, edit: string, { deletedBlock }: ChangesOptions): HTMLElement {
  const mark = document.createElement(inline ? 'del' : 'div');
  mark.className = name;
  mark.dataset.edit = edit;
  gone.forEach((node) => {
    if (inline || (node.textContent && !node.isAtom)) {
      if (inline || node.isTextblock) mark.append(DOMSerializer.fromSchema(node.type.schema).serializeNode(node));
      else node.descendants((inner) => {
        if (!inner.isTextblock) return true;
        mark.append(DOMSerializer.fromSchema(node.type.schema).serializeNode(inner));
        return false;
      });
      return;
    }
    const src = typeof node.attrs.src === 'string' && node.type.name === 'image' ? node.attrs.src : '';
    const block = document.createElement(src ? 'img' : 'p');
    if (src) Object.assign(block, { src, alt: '' });
    else block.textContent = node.type.name === 'paragraph' ? '\u00a0' : deletedBlock();
    mark.append(block);
  });
  return mark;
}

/** A line of words as it was, to stand over what became of it. `null` when there was nothing in it. */
function lineBefore(line: ProseMirrorNode, start: number, edits: Edit[], name: string, prefix: string): HTMLElement | null {
  if (line.content.size === edits.reduce((size, { from, to, gone }) => size + to - from - gone.size, 0)) return null;
  const serializer = DOMSerializer.fromSchema(line.type.schema);
  const block = serializer.serializeNode(line.type.create(line.attrs)) as HTMLElement;
  // The one in the text keeps its name to itself.
  block.removeAttribute('id');
  let words = block;
  while (words.firstElementChild) words = words.firstElementChild as HTMLElement;
  let at = start;
  const upTo = (end: number) => { words.append(serializer.serializeFragment(line.content.cut(at - start, end - start))); };
  for (const { from, to, gone } of edits) {
    upTo(from);
    if (gone.size) {
      const cut = document.createElement('del');
      cut.className = `${prefix}cut`;
      cut.append(serializer.serializeFragment(gone));
      words.append(cut);
    }
    at = to;
  }
  upTo(start + line.content.size);
  const mark = document.createElement('div');
  mark.className = name;
  mark.append(block);
  return mark;
}

/** Which of the new took the place of which of the old, among those of one kind. */
function paired<New extends { node: ProseMirrorNode; pos: number }>(olds: readonly ProseMirrorNode[], news: readonly New[]): Map<ProseMirrorNode, New> {
  const pairs = new Map<ProseMirrorNode, New>();
  const taken = new Set<number>();
  // Those of one name first: one that was put in before them takes the place of none.
  for (const alike of [(a: ProseMirrorNode, b: ProseMirrorNode) => a.type === b.type && a.attrs.title === b.attrs.title, (a: ProseMirrorNode, b: ProseMirrorNode) => a.type === b.type]) {
    for (const old of olds) {
      if (pairs.has(old)) continue;
      const now = news.find(({ node, pos }) => !taken.has(pos) && alike(old, node));
      if (now) { pairs.set(old, now); taken.add(now.pos); }
    }
  }
  return pairs;
}

/**
 * The blocks of one edit that took the place of others of their kind and are
 * drawn by a view of their own, such as a board: each is told what stood there,
 * so as to show what is not as it was in it. What is left of `gone` is what none
 * of them took the place of, and the words of theirs that are no longer there.
 */
function redrawnIn(doc: ProseMirrorNode, { from, to, gone }: Edit, kinds: string[]): { drawn: { from: number; to: number; was: ProseMirrorNode }[]; rest: Fragment } {
  const olds = gone.content.filter((node) => kinds.includes(node.type.name));
  const news: { node: ProseMirrorNode; pos: number }[] = [];
  if (olds.length) doc.nodesBetween(from, to, (node, pos) => { if (pos >= from && kinds.includes(node.type.name)) news.push({ node, pos }); return true; });
  const pairs = paired(olds, news);
  const rest = gone.content.flatMap((node) => {
    const now = pairs.get(node);
    if (!now) return [node];
    const paragraph = doc.type.schema.nodes.paragraph;
    return paragraph && node.content.size && !node.content.eq(now.node.content) ? [paragraph.create(null, node.content)] : [];
  });
  return { drawn: [...pairs].map(([was, { node, pos }]) => ({ from: pos, to: pos + node.nodeSize, was })), rest: Fragment.fromArray(rest) };
}

/** By its place, what stood where each of the blocks stands that shows itself what changed. */
function stoodAt(doc: ProseMirrorNode, changes: readonly Change[], kinds: string[]): Map<number, ProseMirrorNode> {
  const hunks = new Map<readonly ProseMirrorNode[], { node: ProseMirrorNode; pos: number }[]>();
  for (const { from, among } of changes) {
    const node = among && doc.nodeAt(from);
    if (node && kinds.includes(node.type.name)) hunks.set(among, [...(hunks.get(among) ?? []), { node, pos: from }]);
  }
  return new Map([...hunks].flatMap(([olds, news]) => [...paired(olds.filter((node) => kinds.includes(node.type.name)), news)].map(([was, { pos }]) => [pos, was] as const)));
}

/** What a view of its own is told by. */
const heldAs = (was: ProseMirrorNode) => ({ held: was.attrs });

interface Found { edits: Edit[]; places: number[] }
function editsDrawn(doc: ProseMirrorNode, { edits, places }: Found, at: number, stacked: boolean, options: ChangesOptions): DecorationSet {
  const { prefix, redrawn, instead } = options;
  return DecorationSet.create(doc, edits.flatMap((one, index) => {
    const { from, to, inline, restyled } = one;
    const { drawn: own, rest: gone } = inline ? { drawn: [], rest: one.gone } : redrawnIn(doc, one, redrawn);
    const edit = String(index);
    const here = places[index] === at ? ` ${prefix}here` : '';
    const drawn: Decoration[] = [];
    // The line itself, once, however much of it was edited.
    if (inline && places[index] !== places[index - 1]) {
      const line = doc.resolve(from);
      drawn.push(Decoration.node(line.before(), line.after(), { class: `${prefix}touched${here}` }));
      const was = stacked && lineBefore(line.parent, line.start(), edits.filter((_, other) => places[other] === places[index]), `${prefix}was${here}`, prefix);
      if (was) drawn.push(Decoration.widget(line.before(), was, { side: -1, ignoreSelection: true, key: `was ${edit}${here}` }));
    }
    // Behind what came in its place, so that the line reads on as it is now.
    if (gone.size && !restyled && !(stacked && inline)) {
      drawn.push(Decoration.widget(inline ? to : from, () => goneFrom(gone, inline, `${prefix}${inline ? 'cut' : 'cut-block'}${here}`, edit, options), { side: -1, ignoreSelection: true, key: `${edit}${here}` }));
    }
    if (to === from) return drawn;
    for (const { from: at, to: end, was } of own) {
      drawn.push(Decoration.node(at, end, { class: `${prefix}redrawn${here}`, 'data-edit': edit }, heldAs(was)));
      const now = doc.nodeAt(at)!;
      // Named by both, so that what says how they differ is drawn again when either does.
      if (instead) drawn.push(Decoration.widget(at, () => instead(was, now) ?? document.createElement('span'), { side: -1, ignoreSelection: true, key: `said ${edit}${here} ${String(was.attrs.src)} ${String(now.attrs.src)}` }));
    }
    if (inline) return [...drawn, Decoration.inline(from, to, { nodeName: 'ins', class: `${prefix}${restyled ? 'restyled' : 'put'}${here}`, 'data-edit': edit })];
    doc.nodesBetween(from, to, (node, pos) => {
      if (pos < from || pos + node.nodeSize > to) return true;
      // It says itself what is not as it was, so it is not marked as new.
      if (own.some((view) => view.from === pos)) return false;
      drawn.push(Decoration.node(pos, pos + node.nodeSize, { class: `${prefix}put-block${here}`, 'data-edit': edit }));
      return false;
    });
    return drawn;
  }));
}

interface Shown { before: ProseMirrorNode | null; at?: number; stacked?: boolean }
const key = new PluginKey<Shown>('changes');
export const changesShown = (state: EditorState) => Boolean(key.getState(state)?.before);
/**
 * What to give a transaction: `tr.setMeta(key, meta)`. `before` is the text to compare with, or `null` for none.
 * `at` shows every single edit, with what was taken out, and that place picked, as `placesOf` counts them.
 * `stacked` shows each line that was edited twice, as it was over as it is, rather than both in one.
 */
export const showChanges = (before: ProseMirrorNode | null, at?: number, { stacked }: { stacked?: boolean } = {}) => ({ key, meta: { before, at, stacked } satisfies Shown });

export interface ChangesOptions {
  /** What the names of its classes begin with. */
  prefix: string;
  /** What stands for a block that is gone and had no words. */
  deletedBlock: () => string;
  /** The kinds of block whose own view shows what changed in them. */
  redrawn: string[];
  /** What says in words, over such a block, how it differs from the one that stood there. */
  instead?: (was: ProseMirrorNode, now: ProseMirrorNode) => HTMLElement | null;
}

export const Changes = Extension.create<ChangesOptions>({
  name: 'changes',

  addOptions: () => ({ prefix: 'ed-', deletedBlock: () => 'Deleted block', redrawn: [] }),

  addProseMirrorPlugins() {
    const { options } = this;
    const { prefix, deletedBlock } = options;
    let last: { doc: ProseMirrorNode; before: ProseMirrorNode; at?: number; stacked?: boolean; found?: Found; set: DecorationSet } | null = null;
    return [
      new Plugin<Shown>({
        key,
        state: {
          init: () => ({ before: null }),
          apply: (tr, state) => (tr.getMeta(key) as Shown | undefined) ?? state,
        },
        props: {
          attributes: (state): Record<string, string> => { const { before, at, stacked } = key.getState(state) ?? {}; return before && at !== undefined && stacked ? { class: `${prefix}stacked` } : {}; },
          decorations(state) {
            const { before, at, stacked = false } = key.getState(state) ?? {};
            if (!before) return null;
            if (last?.doc === state.doc && last.before === before && last.at === at && last.stacked === stacked) return last.set;
            if (at !== undefined) {
              // From one place or one way to the next the edits are the same.
              let found = last?.doc === state.doc && last.before === before ? last.found : undefined;
              if (!found) {
                const edits = findEdits(before, state.doc);
                found = { edits, places: placesOf(state.doc, edits) };
              }
              last = { doc: state.doc, before, at, stacked, found, set: editsDrawn(state.doc, found, at, stacked, options) };
              return last.set;
            }
            const changes = findChanges(before, state.doc);
            const stood = stoodAt(state.doc, changes, options.redrawn);
            const decorations = changes.flatMap((change) => {
              if (change.kind === 'removed') {
                return [Decoration.widget(change.from, () => {
                  const mark = document.createElement('div');
                  mark.className = `${prefix}gone`;
                  mark.textContent = change.before || deletedBlock();
                  return mark;
                }, { side: -1, ignoreSelection: true })];
              }
              const was = stood.get(change.from);
              return [
                Decoration.node(change.from, change.to, { class: `${prefix}changed` }, was ? heldAs(was) : {}),
                ...(change.inner && change.inner.to > change.inner.from ? [Decoration.inline(change.inner.from, change.inner.to, { class: `${prefix}changed-text` })] : []),
              ];
            });
            last = { doc: state.doc, before, at, stacked, set: DecorationSet.create(state.doc, decorations) };
            return last.set;
          },
        },
      }),
    ];
  },
});
