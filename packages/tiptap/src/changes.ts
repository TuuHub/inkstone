// Shows in the text itself what is not as it was before.

import { Extension } from '@tiptap/core';
import { DOMSerializer, type Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { AddMarkStep, RemoveMarkStep, ReplaceStep, StepMap, type Step } from '@tiptap/pm/transform';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import { applyHunk, diff, shared, splitHunk } from './diff.ts';

export interface Change {
  /** Positions in the text as it stands. Equal when something was only taken out. */
  from: number;
  to: number;
  kind: 'added' | 'changed' | 'removed';
  /** Inside a changed block: the part that differs. */
  inner?: { from: number; to: number };
  /** What was there before, for `removed`. */
  before?: string;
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
        changes.push({ from, to, kind: 'changed', inner });
      } else changes.push({ from, to, kind: 'added' });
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

interface Found { edits: Edit[]; places: number[] }
function editsDrawn(doc: ProseMirrorNode, { edits, places }: Found, at: number, stacked: boolean, options: ChangesOptions): DecorationSet {
  const { prefix } = options;
  return DecorationSet.create(doc, edits.flatMap(({ from, to, gone, inline, restyled }, index) => {
    const edit = String(index);
    const here = places[index] === at ? ` ${prefix}here` : '';
    const drawn: Decoration[] = [];
    // The line itself, once, however much of it was edited.
    if (inline && places[index] !== places[index - 1]) {
      const line = doc.resolve(from);
      drawn.push(Decoration.node(line.before(), line.after(), { class: `${prefix}touched${here}` }));
      const was = stacked && lineBefore(line.parent, line.start(), edits.filter((_, other) => places[other] === places[index]), `${prefix}was${here}`, prefix);
      if (was) drawn.push(Decoration.widget(line.before(), was, { side: -1, ignoreSelection: true, key: `was ${edit}${here} ${was.textContent}` }));
    }
    // Behind what came in its place, so that the line reads on as it is now.
    if (gone.size && !restyled && !(stacked && inline)) {
      drawn.push(Decoration.widget(inline ? to : from, () => goneFrom(gone, inline, `${prefix}${inline ? 'cut' : 'cut-block'}${here}`, edit, options), { side: -1, ignoreSelection: true, key: `${edit}${here}` }));
    }
    if (to === from) return drawn;
    if (inline) return [...drawn, Decoration.inline(from, to, { nodeName: 'ins', class: `${prefix}${restyled ? 'restyled' : 'put'}${here}`, 'data-edit': edit })];
    doc.nodesBetween(from, to, (node, pos) => {
      if (pos < from || pos + node.nodeSize > to) return true;
      drawn.push(Decoration.node(pos, pos + node.nodeSize, { class: `${prefix}put-block${here}`, 'data-edit': edit }));
      return false;
    });
    return drawn;
  }));
}

// --- While somebody writes on ------------------------------------------------------------

type Range = Pick<Edit, 'from' | 'to'> & { was: number };
const rangeOf = ({ from, to, gone }: Edit): Range => ({ from, to, was: gone.size });

/** Whether it reaches into something that was edited. Right beside it is not in it. */
const reaches = (ranges: Range[], from: number, to: number) => ranges.some((edit) => (from === to ? edit.from < from && to < edit.to : edit.from < to && from < edit.to || (edit.from === edit.to && from < edit.from && edit.from < to)));

/**
 * What a text is held against, once this step was made in the text: the same step there, so that it is no edit.
 * `null` where that can't be said, as it was made in the midst of one.
 */
function stepBefore(before: ProseMirrorNode, ranges: Range[], step: Step): ProseMirrorNode | null {
  let isInOne = false;
  step.getMap().forEach((from, to) => { isInOne ||= reaches(ranges, from, to); });
  if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) isInOne = reaches(ranges, step.from, step.to);
  if (isInOne) return null;
  const there = step.map(new StepMap(ranges.flatMap(({ from, to, was }) => [from, to - from, was])));
  return there?.apply(before).doc ?? null;
}

/** The one edit this step only changes words within, or -1. */
function within(ranges: Range[], step: Step, doc: ProseMirrorNode): number {
  if (!(step instanceof ReplaceStep) || step.slice.openStart || step.slice.openEnd || !doc.resolve(step.from).sameParent(doc.resolve(step.to))) return -1;
  if (step.slice.content.firstChild?.isBlock) return -1;
  return ranges.findIndex(({ from, to }) => from <= step.from && step.to <= to);
}

/** The same for all that was done at once, `was` being the text before it. */
function followed(before: ProseMirrorNode, was: ProseMirrorNode, { steps, docs, doc }: Transaction): { before: ProseMirrorNode; isBehind: boolean } | null {
  const { edits } = foundIn(before, was);
  let ranges = edits.map(rangeOf);
  let now = before;
  let isBehind = false;
  for (const [index, step] of steps.entries()) {
    const next = stepBefore(now, ranges, step);
    const inner = next ? -1 : within(ranges, step, docs[index]!);
    if (!next && inner < 0) return null;
    if (next) now = next;
    else isBehind = true;
    const map = step.getMap();
    // What is put in right beside an edit is no part of it.
    ranges = ranges.map(({ from, to, was: size }, at) => {
      if (at === inner) return { from: map.map(from, -1), to: map.map(to, 1), was: size };
      const start = map.map(from, from === to ? -1 : 1);
      return { from: start, to: Math.max(start, map.map(to, -1)), was: size };
    });
  }
  // They are still the same ones. Looking for them again would be felt at every letter of a long text.
  const moved = edits.map((edit, index) => ({ ...edit, from: ranges[index]!.from, to: ranges[index]!.to }));
  known.set(now, { doc, found: { edits: moved, places: placesOf(doc, moved) } });
  return { before: now, isBehind };
}

/**
 * A text to hold another against, `before`, when that went on from `was` to `now` in the meantime.
 * `null` where somebody wrote in the midst of an edit: only who knows whose words are whose can tell then.
 */
export function followBefore(before: ProseMirrorNode, was: ProseMirrorNode, now: ProseMirrorNode): ProseMirrorNode | null {
  let there = before;
  let at = was;
  // Last to first, so that the places of the others stay.
  for (const hunk of diff(was, now).reverse().flatMap((each) => splitHunk(was, each))) {
    const { from, to } = hunk;
    const ranges = foundIn(there, at).edits.map(rangeOf);
    if (reaches(ranges, from, to)) return null;
    const map = new StepMap(ranges.flatMap((edit) => [edit.from, edit.to - edit.from, edit.was]));
    try {
      there = applyHunk(there, { ...hunk, from: map.map(from, 1), to: from === to ? map.map(from, 1) : map.map(to, -1) });
      at = applyHunk(at, hunk);
    } catch { return null; }
  }
  return there;
}

/** By the text they are held against: from one place or one way to the next the edits are the same. */
const known = new WeakMap<ProseMirrorNode, { doc: ProseMirrorNode; found: Found }>();
function foundIn(before: ProseMirrorNode, doc: ProseMirrorNode): Found {
  const last = known.get(before);
  if (last?.doc === doc) return last.found;
  const edits = findEdits(before, doc);
  const found = { edits, places: placesOf(doc, edits) };
  known.set(before, { doc, found });
  return found;
}

// --- In the editor ------------------------------------------------------------------------

interface Asked { before: ProseMirrorNode | null; at?: number; stacked?: boolean }
interface Shown extends Asked {
  /** `before` as it was asked for. What is written since is in the other one too. */
  given: ProseMirrorNode | null;
  isBehind: boolean;
}
const key = new PluginKey<Shown>('changes');
export const changesShown = (state: EditorState) => Boolean(key.getState(state)?.before);
/** Somebody wrote what can't be told from the edits that are shown: they are to be asked for anew. */
export const changesBehind = (state: EditorState) => Boolean(key.getState(state)?.isBehind);
/** Whether something between these two is shown as edited. Where only blocks are marked, everything counts as that. */
export function editedIn(state: EditorState, from: number, to: number): boolean {
  const { before, at } = key.getState(state) ?? {};
  return Boolean(before) && (at === undefined || foundIn(before!, state.doc).edits.some((edit) => edit.from < to && edit.to > from || (edit.from === edit.to && edit.from > from && edit.from < to)));
}
/**
 * What to give a transaction: `tr.setMeta(key, meta)`. `before` is the text to compare with, or `null` for none.
 * `at` shows every single edit, with what was taken out, and that place picked, as `placesOf` counts them. With -1 none is.
 * What is written in this editor from then on is no edit.
 * `stacked` shows each line that was edited twice, as it was over as it is, rather than both in one.
 */
export const showChanges = (before: ProseMirrorNode | null, at?: number, { stacked }: { stacked?: boolean } = {}) => ({ key, meta: { before, at, stacked } satisfies Asked });

export interface ChangesOptions {
  /** What the names of its classes begin with. */
  prefix: string;
  /** What stands for a block that is gone and had no words. */
  deletedBlock: () => string;
}

export const Changes = Extension.create<ChangesOptions>({
  name: 'changes',

  addOptions: () => ({ prefix: 'ed-', deletedBlock: () => 'Deleted block' }),

  addProseMirrorPlugins() {
    const { options } = this;
    const { prefix, deletedBlock } = options;
    let last: { doc: ProseMirrorNode; before: ProseMirrorNode; at?: number; stacked?: boolean; set: DecorationSet } | null = null;
    return [
      new Plugin<Shown>({
        key,
        state: {
          init: () => ({ before: null, given: null, isBehind: false }),
          apply(tr, state, { doc: was }) {
            const asked = tr.getMeta(key) as Asked | undefined;
            // The next place in the same text does not undo what was written since.
            if (asked) return asked.before && asked.before === state.given ? { ...state, ...asked, before: state.before } : { ...asked, given: asked.before, isBehind: false };
            const { before, at } = state;
            if (!tr.docChanged || !before || at === undefined) return state;
            const shared = tr.getMeta('y-sync$') as { isChangeOrigin?: boolean; isUndoRedoOperation?: boolean } | undefined;
            // An undo puts the whole text in anew, and what others write is for others to tell.
            if (!shared?.isChangeOrigin) {
              const now = followed(before, was, tr);
              return { ...state, before: now?.before ?? before, isBehind: state.isBehind || !now || now.isBehind };
            }
            const now = shared.isUndoRedoOperation ? followBefore(before, was, tr.doc) : null;
            return now ? { ...state, before: now } : { ...state, isBehind: true };
          },
        },
        props: {
          attributes: (state): Record<string, string> => { const { before, at, stacked } = key.getState(state) ?? {}; return before && at !== undefined && stacked ? { class: `${prefix}stacked` } : {}; },
          decorations(state) {
            const { before, at, stacked = false } = key.getState(state) ?? {};
            if (!before) return null;
            if (last?.doc === state.doc && last.before === before && last.at === at && last.stacked === stacked) return last.set;
            if (at !== undefined) {
              last = { doc: state.doc, before, at, stacked, set: editsDrawn(state.doc, foundIn(before, state.doc), at, stacked, options) };
              return last.set;
            }
            const decorations = findChanges(before, state.doc).flatMap((change) => {
              if (change.kind === 'removed') {
                return [Decoration.widget(change.from, () => {
                  const mark = document.createElement('div');
                  mark.className = `${prefix}gone`;
                  mark.textContent = change.before || deletedBlock();
                  return mark;
                }, { side: -1, ignoreSelection: true })];
              }
              return [
                Decoration.node(change.from, change.to, { class: `${prefix}changed` }),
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
