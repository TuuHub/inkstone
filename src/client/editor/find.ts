// Words looked for in the text: where they stand, marked quietly, one of them
// the one to look at. Changing them leaves what is around them as it was.

import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { yUndoPluginKey } from '@tiptap/y-tiptap';

import { simplified } from '#core/shared/han.ts';

export interface Place { from: number; to: number }
export interface Found { words: string; places: Place[]; /** Which of them is looked at. */ at: number }
interface State extends Found { set: DecorationSet }
/** `near`: the first one from there on is looked at. */
type Meta = { words: string; near: number } | { at: number } | 'again';

const key = new PluginKey<State>('find');
const NONE: State = { words: '', places: [], at: 0, set: DecorationSet.empty };

/** Case aside, letter by letter, so that every place stays where it is. */
const small = (text: string) => Array.from({ length: text.length }, (_, index) => {
  const letter = text[index]!;
  if (letter === '\u00a0') return ' ';
  const low = letter.toLowerCase();
  return low.length === 1 ? low : letter;
}).join('');
const plain = (text: string) => simplified(small(text));

/** Within one line of text each, across bold and links and whatever else is in it. */
export function placesOf(doc: ProseMirrorNode, words: string): Place[] {
  const asked = plain(words);
  if (!asked) return [];
  const places: Place[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let line = '';
    // What is not text takes its room, and is like nothing that can be typed.
    node.forEach((child) => { line += child.isText ? child.text! : '\ufffc'.repeat(child.nodeSize); });
    const text = plain(line);
    for (let at = text.indexOf(asked); at >= 0; at = text.indexOf(asked, at + asked.length)) places.push({ from: pos + 1 + at, to: pos + 1 + at + asked.length });
    return false;
  });
  return places;
}

const firstFrom = (places: Place[], near: number) => Math.max(0, places.findIndex(({ from }) => from >= near));
const draw = (doc: ProseMirrorNode, places: Place[], at: number) => DecorationSet.create(doc, places.map(({ from, to }, index) => (
  Decoration.inline(from, to, { class: index === at ? 'ed-find ed-find-now' : 'ed-find' }))));
const seek = (doc: ProseMirrorNode, words: string, near: number): State => {
  const places = placesOf(doc, words);
  const at = firstFrom(places, near);
  return { words, places, at, set: draw(doc, places, at) };
};

export const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins() {
    let view: EditorView | null = null;
    return [new Plugin<State>({
      key,
      view: (made) => { view = made; return { destroy: () => { view = null; } }; },
      state: {
        init: () => NONE,
        apply(tr, before) {
          const meta = tr.getMeta(key) as Meta | undefined;
          if (meta && typeof meta === 'object') {
            if ('words' in meta) return meta.words ? seek(tr.doc, meta.words, meta.near) : NONE;
            return { ...before, at: meta.at, set: draw(tr.doc, before.places, meta.at) };
          }
          if (!before.words || (!tr.docChanged && !meta)) return before;
          // A word that is being composed is lost if anything is drawn around it. After that they are looked for again.
          if (view?.composing && !meta) return { ...before, places: before.places.map(({ from, to }) => ({ from: tr.mapping.map(from), to: tr.mapping.map(to) })), set: before.set.map(tr.mapping, tr.doc) };
          // The same one stays the one that is looked at, also when somebody else writes above it.
          return seek(tr.doc, before.words, tr.mapping.map(before.places[before.at]?.from ?? 0, -1));
        },
      },
      props: {
        decorations: (state) => key.getState(state)?.set,
        handleDOMEvents: {
          compositionend: (made) => {
            window.setTimeout(() => { if (!made.isDestroyed && !made.composing && key.getState(made.state)?.words) tell(made, 'again'); }, 60);
            return false;
          },
        },
      },
    })];
  },
});

export const foundIn = (state: EditorState): Found => key.getState(state) ?? NONE;

/** The marks alone change, so nobody else hears of it and there is nothing to undo. */
const tell = (view: EditorView, meta: Meta) => view.dispatch(view.state.tr.setMeta(key, meta).setMeta('addToHistory', false));
export const lookFor = (view: EditorView, words: string, near: number): void => tell(view, { words, near });

export function goBy(view: EditorView, by: 1 | -1): void {
  const { places, at } = foundIn(view.state);
  if (places.length) tell(view, { at: (at + by + places.length) % places.length });
}

/** The selected words, as long as they are on one line. */
export function selectedWords({ doc, selection }: EditorState): string {
  if (!(selection instanceof TextSelection) || selection.empty || !selection.$from.sameParent(selection.$to)) return '';
  const words = doc.textBetween(selection.from, selection.to, '\n', '\ufffc');
  return words.length > 200 || /[\n\ufffc]/u.test(words) ? '' : words;
}

/** New words look like the first letter of those they come for. */
function put(tr: Transaction, { from, to }: Place, words: string): void {
  if (!words) { tr.delete(from, to); return; }
  const marks = tr.doc.nodeAt(from)?.marks;
  tr.replaceWith(from, to, tr.doc.type.schema.text(words, marks));
}

interface History { undoStack: unknown[]; stopCapturing: () => void; undo: () => void }
const historyOf = (state: EditorState) => (yUndoPluginKey.getState(state) as { undoManager?: History } | undefined)?.undoManager;

/** Takes back what was just done here, unless something else was written since. */
export function takingBack(view: EditorView): () => boolean {
  const step = historyOf(view.state)?.undoStack.at(-1);
  return () => {
    const history = view.isDestroyed ? undefined : historyOf(view.state);
    if (!step || history?.undoStack.at(-1) !== step) return false;
    history.undo();
    return true;
  };
}

/** Changes these places, all in one step for undo. */
function change(view: EditorView, places: Place[], words: string, then?: Meta): void {
  // What was typed just before, or comes right after, is a step of its own.
  const stop = () => historyOf(view.state)?.stopCapturing();
  stop();
  const { tr } = view.state;
  // From the end, so that those before keep their place.
  for (const place of [...places].reverse()) put(tr, place, words);
  if (then) tr.setMeta(key, then);
  view.dispatch(tr);
  stop();
}

/** Changes the one looked at and goes on to the next. */
export function replaceOne(view: EditorView, words: string): void {
  const { places, at, words: asked } = foundIn(view.state);
  const place = places[at];
  // Past what was put in, which may hold the same words again.
  if (place) change(view, [place], words, { words: asked, near: place.from + words.length });
}

export function replaceAll(view: EditorView, words: string): number {
  const { places: all, words: asked } = foundIn(view.state);
  // 後 is found for 后 as well, but where the text has what was typed, only that is meant to change.
  const typed = all.filter(({ from, to }) => small(view.state.doc.textBetween(from, to)) === small(asked));
  const places = typed.length ? typed : all;
  if (places.length) change(view, places, words);
  return places.length;
}
