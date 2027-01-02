// What is said in the margin, where it shows in the text: a line under the
// words it is about, and a proposed change written in beside what it would
// replace. The text itself holds none of it.

import { Extension } from '@tiptap/core';
import { DOMSerializer, Fragment, Slice, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { ySyncPluginKey, yUndoPluginKey } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import type { Edit } from '#core/shared/model.ts';
import { findPlace, makePlace, type Quoted, type Range } from '#text/places.ts';
import { diffLine, splitHunk } from '#tiptap/diff.ts';
import { frameOf, glide } from '../scroll.ts';

/** One thread, as the text needs to know it. */
export interface Shown extends Required<Quoted> { id: string; edit: Edit | null }
interface State { shown: Shown[]; active: string | null; at: Map<string, Range>; set: DecorationSet }
type Meta = { shown: Shown[]; active: string | null } | 'again';

const key = new PluginKey<State>('remarks');
const NONE: State = { shown: [], active: null, at: new Map(), set: DecorationSet.empty };
/** After the last key, the places are read from the shared text again. */
const SETTLE_MS = 200;

/** Blocks that are their words. The others are struck out as a whole. */
const WRITTEN = new Set(['paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem']);
const TAKEN = 'taken';
interface UndoItem { meta: Map<unknown, unknown>; insertions: Parameters<typeof Y.isDeleted>[0] }
interface UndoHistory {
  undoStack: UndoItem[];
  redoStack: UndoItem[];
  stopCapturing: () => void;
  undo: () => void;
  on: (event: 'stack-item-popped', listen: (event: { stackItem: UndoItem; type: 'undo' | 'redo' }) => void) => void;
  off: UndoHistory['on'];
}
const historyOf = (state: EditorState) => (yUndoPluginKey.getState(state) as { undoManager: UndoHistory } | undefined)?.undoManager;

// --- Drawing ----------------------------------------------------------------------------

function written(schema: Schema, content: Fragment, id: string, inline: boolean, active: boolean): HTMLElement {
  const box = document.createElement(inline ? 'ins' : 'div');
  box.className = inline ? 'ed-come' : 'ed-come ed-come-block';
  box.dataset.remark = id;
  if (active) box.dataset.active = '';
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(content));
  // Markup kept as it was written has no face of its own here.
  for (const raw of box.querySelectorAll('[data-raw-html]')) raw.textContent = 'HTML';
  return box;
}

function draw(doc: ProseMirrorNode, { id, edit }: Shown, { from, to }: Range, active: boolean): Decoration[] {
  const mark = (name: string) => ({ class: name, 'data-remark': id, ...(active ? { 'data-active': '' } : {}) });
  /** Words get a line under them, a picture or a card one around it. */
  const cover = (start: number, end: number, name: string): Decoration[] => {
    const all = [Decoration.inline(start, end, mark(name))];
    doc.nodesBetween(start, end, (node, pos) => {
      if (node.isBlock && node.isAtom && pos >= start && pos + node.nodeSize <= end) all.push(Decoration.node(pos, pos + node.nodeSize, mark(`${name} ${name}-block`)));
    });
    return all;
  };
  if (!edit) return cover(from, to, 'ed-remark');

  const content = Fragment.fromJSON(doc.type.schema, edit.content);
  const come = (pos: number, part: Fragment, index: number) => Decoration.widget(pos, () => written(doc.type.schema, part, id, edit.inline, active), {
    side: 1, ignoreSelection: true, key: `${id}:${index}:${part.size}:${part.textBetween(0, part.size, '|')}:${active}`,
  });
  if (!edit.inline) {
    const all: Decoration[] = [];
    const { parent } = doc.resolve(from);
    const start = doc.resolve(from).start();
    parent.forEach((node, offset) => {
      const pos = start + offset;
      if (pos >= from && pos + node.nodeSize <= to) all.push(Decoration.node(pos, pos + node.nodeSize, mark(WRITTEN.has(node.type.name) ? 'ed-leave' : 'ed-leave ed-leave-block')));
    });
    return content.childCount ? [...all, come(to, content, 0)] : all;
  }
  return diffLine(doc.slice(from, to).content, content).filter((piece) => !piece.same).flatMap((piece, index) => [
    ...(piece.to > piece.from ? cover(from + piece.from, from + piece.to, 'ed-leave') : []),
    ...(piece.newTo > piece.newFrom ? [come(from + piece.to, content.cut(piece.newFrom, piece.newTo), index)] : []),
  ]);
}

function state(doc: ProseMirrorNode, shown: Shown[], active: string | null, at: Map<string, Range>): State {
  const set = DecorationSet.create(doc, shown.flatMap((remark) => {
    const range = at.get(remark.id);
    if (!range) return [];
    try {
      return draw(doc, remark, range, remark.id === active);
    } catch {
      // Blocks from a later version than this page. The margin still tells of it.
      return [];
    }
  }));
  return { shown, active, at, set };
}

const places = (fragment: Y.XmlFragment, doc: ProseMirrorNode, shown: Shown[]) => new Map(shown.flatMap((remark) => {
  const at = findPlace(fragment, doc, remark);
  // Its words are gone, and with them the place for a change to them.
  return at && (at.to > at.from || !remark.quote) ? [[remark.id, at] as const] : [];
}));

// --- Doing ------------------------------------------------------------------------------

export const placesOf = (view: EditorView): ReadonlyMap<string, Range> => key.getState(view.state)?.at ?? NONE.at;

/** The text goes to the words of this one, unless they are well in sight. */
export function comeTo(view: EditorView, id: string, scroller: Element): void {
  const off = (): { top: number; height: number } | null => {
    const at = view.isDestroyed ? undefined : placesOf(view).get(id);
    const frame = frameOf(scroller);
    return at ? { top: view.coordsAtPos(at.from).top - frame.top, height: frame.height } : null;
  };
  const now = off();
  if (!now || (now.top >= 48 && now.top <= now.height * 0.85)) return;
  glide(scroller, () => { const { top, height } = off() ?? { top: 0, height: 0 }; return top - height * 0.3; });
}

export function showRemarks(view: EditorView, shown: Shown[], active: string | null): void {
  const now = key.getState(view.state);
  if (!now || (now.shown === shown && now.active === active)) return;
  view.dispatch(view.state.tr.setMeta(key, { shown, active } satisfies Meta).setMeta('addToHistory', false));
}

/** What is picked in the text, as something to hold a remark to. The line of the caret when nothing is. */
export function placeHere(view: EditorView, fragment: Y.XmlFragment, picked?: Range): Required<Quoted> | null {
  const { doc, selection } = view.state;
  const { $from } = selection;
  const range = picked ?? (selection.empty && $from.parent.isTextblock ? { from: $from.start(), to: $from.end() } : { from: selection.from, to: selection.to });
  if (range.to <= range.from) return null;
  return { ...makePlace(fragment, doc, range), quote: doc.textBetween(range.from, range.to, '\n').slice(0, 2000) };
}

/**
 * Makes the changes, as one step to undo. Gives back the ones it made. `back` takes them back, whatever was written
 * beside them since, and says whether it could; it is null where the text reads as before, so that there is nothing in it to undo.
 */
export function takeEdits(view: EditorView, ids: string[]): { made: string[]; back: (() => boolean) | null } {
  const history = historyOf(view.state);
  history?.stopCapturing();
  const before = history?.undoStack.at(-1);
  const made: string[] = [];
  for (const id of ids) {
    const now = key.getState(view.state)!;
    const edit = now.shown.find((remark) => remark.id === id)?.edit;
    const at = now.at.get(id);
    if (!edit || !at) continue;
    const { schema, doc } = view.state;
    try {
      // Apply all pieces of one suggestion together. A plugin may reject the transaction.
      const tr = view.state.tr.setMeta('wholeCard', true);
      for (const step of splitHunk(doc, { ...at, content: Fragment.fromJSON(schema, edit.content), inline: edit.inline })) {
        tr.replace(step.from, step.to, new Slice(step.content, 0, 0));
      }
      if (!tr.docChanged || tr.doc.eq(doc)) continue;
      view.dispatch(tr);
      if (!view.state.doc.eq(doc)) made.push(id);
    } catch { /* the text no longer takes it there */ }
  }
  history?.stopCapturing();
  const step = history?.undoStack.at(-1);
  if (!step || step === before) return { made, back: null };
  step.meta.set(TAKEN, made);
  return { made, back: () => takeOut(view, step) };
}

/** Whether something was written since into a block that came with this step, which would go with it. */
function isWrittenIn(step: UndoItem, within: Y.XmlFragment): boolean {
  const came = (id: Y.ID) => Y.isDeleted(step.insertions, id);
  // Letters typed right behind others become one piece with them, which begins as the step's own.
  return within.toArray().some((block) => {
    if (block instanceof Y.XmlElement && isWrittenIn(step, block)) return true;
    if (!block._item || !came(block._item.id)) return false;
    for (let item = block._start; item; item = item.right) if (!item.deleted && item.countable && !(came(item.id) && came(item.lastId))) return true;
    return false;
  });
}

/** Undoes this one step, and leaves those after it. Not where that would take along what was written since. */
function takeOut(view: EditorView, step: UndoItem): boolean {
  const history = view.isDestroyed ? undefined : historyOf(view.state);
  const text = view.isDestroyed ? undefined : (ySyncPluginKey.getState(view.state) as { type: Y.XmlFragment } | undefined)?.type;
  if (!history?.undoStack.includes(step) || !text || isWrittenIn(step, text)) return false;
  const others = history.undoStack.filter((other) => other !== step);
  const undone = history.redoStack.length;
  history.stopCapturing();
  // Alone: where nothing is left of it to undo, the next one would go instead.
  history.undoStack = [step];
  history.undo();
  history.undoStack = others;
  return history.redoStack.length > undone;
}

export interface RemarksOptions {
  document: Y.Doc | null;
  /** What the text is first drawn with: a change that somebody proposes takes room in it. */
  begins: () => Shown[];
  /** One was pressed in the text, or the text beside them. */
  onPick: (id: string | null) => void;
  /** ⌘⌥M. */
  onRemark: () => void;
  /** Undo took changes back that had been taken, or redo made them again. */
  onTaken: (ids: string[], taken: boolean) => void;
}

export const Remarks = Extension.create<RemarksOptions>({
  name: 'remarks',

  addOptions() {
    return { document: null, begins: () => [], onPick: () => undefined, onRemark: () => undefined, onTaken: () => undefined };
  },

  addKeyboardShortcuts() {
    return { 'Mod-Alt-m': () => { this.options.onRemark(); return true; } };
  },

  addProseMirrorPlugins() {
    const { document: shared, begins, onPick, onTaken } = this.options;
    let finger = false;
    if (!shared) return [];
    const fragment = shared.getXmlFragment('default');
    return [
      new Plugin<State>({
        key,
        state: {
          init: (_config, { doc }) => { const shown = begins(); return shown.length ? state(doc, shown, null, places(fragment, doc, shown)) : NONE; },
          apply(tr, now) {
            const meta = tr.getMeta(key) as Meta | undefined;
            const { shown, active } = meta && meta !== 'again' ? meta : now;
            if (!shown.length) return now.shown.length ? { ...NONE, shown, active } : now;
            // A change from elsewhere puts the whole text in anew, and the shared one is ahead of it already.
            const theirs = (tr.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean } | undefined)?.isChangeOrigin;
            if (meta || theirs) return state(tr.doc, shown, active, places(fragment, tr.doc, shown));
            if (!tr.docChanged) return now;
            const at = new Map([...now.at].map(([id, { from, to }]) => {
              const start = tr.mapping.map(from, from === to ? -1 : 1);
              return [id, { from: start, to: Math.max(start, tr.mapping.map(to, -1)) }] as const;
            }));
            return state(tr.doc, shown, active, at);
          },
        },
        view: (view) => {
          let timer = 0;
          const history = historyOf(view.state);
          const popped = ({ stackItem, type }: { stackItem: UndoItem; type: 'undo' | 'redo' }) => {
            const ids = stackItem.meta.get(TAKEN) as string[] | undefined;
            if (!ids?.length) return;
            history!.stopCapturing();
            (type === 'undo' ? history!.redoStack : history!.undoStack).at(-1)?.meta.set(TAKEN, ids);
            onTaken(ids, type === 'redo');
          };
          history?.on('stack-item-popped', popped);
          return {
            update(_view, before) {
              if (before.doc === view.state.doc || !key.getState(view.state)?.shown.length) return;
              window.clearTimeout(timer);
              timer = window.setTimeout(() => {
                const now = key.getState(view.state)!;
                const next = places(fragment, view.state.doc, now.shown);
                const same = next.size === now.at.size && [...next].every(([id, { from, to }]) => now.at.get(id)?.from === from && now.at.get(id)?.to === to);
                if (!same) view.dispatch(view.state.tr.setMeta(key, 'again' satisfies Meta).setMeta('addToHistory', false));
              }, SETTLE_MS);
            },
            destroy() {
              window.clearTimeout(timer);
              history?.off('stack-item-popped', popped);
            },
          };
        },
        props: {
          decorations: (now) => key.getState(now)?.set,
          handleDOMEvents: {
            pointerdown(_view, event) { finger = event.pointerType === 'touch'; },
            // A finger on marked words asks what was said of them. The caret, and with it the keyboard, comes with the next one.
            mousedown(view, event) {
              const id = (event.target as Element).closest?.<HTMLElement>('[data-remark]')?.dataset.remark;
              if (!finger || !id || view.hasFocus() || key.getState(view.state)?.active === id) return false;
              event.preventDefault();
              onPick(id);
              return true;
            },
          },
          handleClick(view, _pos, event) {
            if (!key.getState(view.state)?.shown.length) return false;
            onPick((event.target as Element).closest?.<HTMLElement>('[data-remark]')?.dataset.remark ?? null);
            return false;
          },
        },
      }),
    ];
  },
});
