// Other ways to say a sentence, and words that readers do not get. Both stay in
// the text. After a sentence that has others stands which of them is shown.

import { Extension, type Editor, type JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { choicesIn, hiddenIn, sliceForReaders, type Choice } from '#text/aside.ts';
import { t } from '#core/shared/words.ts';
import { END, sentenceAround } from '#tiptap/sentences.ts';
import { TO_WRITE_OVER } from './floating.ts';
import { endStep } from './paste.ts';
import { isFromOthers } from './place.ts';

/** More than anybody goes through by hand. */
const MOST = 20;

export function choicesOf(doc: ProseMirrorNode): Choice[] {
  const all: Choice[] = [];
  doc.descendants((node, pos) => { if (node.isTextblock) all.push(...choicesIn(node, pos + 1)); return !node.isTextblock; });
  return all;
}

/** The one that all of the selection is in. */
function choiceAt({ selection: { $from, $to } }: Pick<EditorState, 'selection'>): Choice | null {
  if (!$from.parent.isTextblock || !$from.sameParent($to)) return null;
  return choicesIn($from.parent, $from.start()).find(({ from, to }) => $from.pos >= from && $to.pos <= to) ?? null;
}
/** The one that is chosen from end to end. */
function chosenWhole(state: EditorState): Choice | null {
  const { from, to } = state.selection;
  const it = choiceAt(state);
  return it?.from === from && it.to === to ? it : null;
}

const isSame = (a: JSONContent[] | undefined, b: JSONContent[] | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** Shows one of them. `was`: where the one is that is shown now. Gives back where the new one ends. */
function show(tr: Transaction, was: Pick<Choice, 'from' | 'to'> & { now: JSONContent[] }, all: JSONContent[][], at: number): number {
  const { schema } = tr.doc.type;
  const type = schema.marks.alternatives!;
  let { to } = was;
  // What stays is not written again, so that comments on it stay as well.
  if (!isSame(all[at], was.now)) {
    const nodes = all[at]!.map((node) => schema.nodeFromJSON(node));
    tr.replaceWith(was.from, was.to, nodes);
    to = was.from + nodes.reduce((size, { nodeSize }) => size + nodeSize, 0);
  }
  tr.removeMark(was.from, to, type);
  if (all.length > 1) tr.addMark(was.from, to, type.create({ before: all.slice(0, at), after: all.slice(at + 1) }));
  return to;
}

/** Each is a step of its own in the history. */
function step(view: EditorView, tr: Transaction): void {
  endStep(view);
  view.dispatch(tr);
  endStep(view);
}

/** Shows another one. Chosen from end to end, a sentence stays chosen. */
export function turnTo(view: EditorView, choice: Choice, at: number): void {
  const { state } = view;
  const { all, from } = choice;
  if (at === choice.at) return;
  const { tr } = state;
  const whole = chosenWhole(state);
  const near = state.selection.from >= from && state.selection.to <= choice.to;
  const to = show(tr, { ...choice, now: all[choice.at]! }, all, at);
  if (near) tr.setSelection(TextSelection.create(tr.doc, whole ? from : to, to)).setMeta(TO_WRITE_OVER, whole !== null);
  step(view, tr);
}
/** The next one, or the one before. After the last comes the first. */
export const turnBy = (view: EditorView, choice: Choice, by: -1 | 1): void => turnTo(view, choice, (choice.at + by + choice.all.length) % choice.all.length);

/** Without the one that is shown, or with nothing but that. */
export function leave(view: EditorView, choice: Choice, which: 'others' | 'this'): void {
  const { all, at } = choice;
  const { tr } = view.state;
  const rest = which === 'this' ? [all[at]!] : all.toSpliced(at, 1);
  const next = which === 'this' ? 0 : Math.min(at, rest.length - 1);
  const to = show(tr, { ...choice, now: all[at]! }, rest, next);
  step(view, which === 'this' ? tr : tr.setSelection(TextSelection.create(tr.doc, to)));
}

/** Without blanks at its ends, or what is no text: a shared text would not keep that it belongs to it. */
function trimmed(doc: ProseMirrorNode, { from, to }: { from: number; to: number }): { from: number; to: number } | null {
  const text = doc.textBetween(from, to, undefined, '\ufffc');
  if (text.length !== to - from) return null;
  const inside = text.replace(/^[\s\ufffc]+/u, '');
  const start = to - inside.length;
  const end = start + inside.replace(/[\s\ufffc]+$/u, '').length;
  return end > start ? { from: start, to: end } : null;
}

/** What `addAlternative` would work on: what is chosen, or the sentence the caret is in. */
function toSay({ state, view }: Editor): Choice | null {
  const { selection, doc } = state;
  const { $from, $to } = selection;
  const { parent } = $from;
  if (!(selection instanceof TextSelection) || !$from.sameParent($to) || !parent.isTextblock || parent.type.spec.code || !parent.type.allowsMarkType(doc.type.schema.marks.alternatives!)) return null;
  const known = choiceAt(state);
  if (known) return known;
  const range = selection.empty ? sentenceAround(doc, selection.from, view.dom.lang || 'en') : selection;
  const it = range && trimmed(doc, range);
  if (!it || choicesIn(parent, $from.start()).some(({ from, to }) => from < it.to && to > it.from)) return null;
  const now: JSONContent[] = [];
  doc.slice(it.from, it.to).content.forEach((node) => now.push(node.toJSON() as JSONContent));
  return { ...it, mark: doc.type.schema.marks.alternatives!.create(), all: [now], at: 0 };
}

/** Another way to say it. It begins as the one that is there, chosen from end to end, to be written over or changed. */
export function addAlternative(editor: Editor): boolean {
  const it = toSay(editor);
  if (!it) return false;
  const { all, at } = it;
  const { tr } = editor.state;
  // Asked for twice before anything was written, it is one.
  const isNew = all.length < MOST && !all.some((one, index) => index !== at && isSame(one, all[at]));
  const to = isNew ? show(tr, { ...it, now: all[at]! }, all.toSpliced(at + 1, 0, all[at]!), at + 1) : it.to;
  step(editor.view, tr.setSelection(TextSelection.create(tr.doc, it.from, to)).setMeta(TO_WRITE_OVER, true).scrollIntoView());
  editor.view.focus();
  return true;
}

/** The words that are chosen, of which only text can be hidden. */
function wordsChosen({ doc, selection }: EditorState): { from: number; to: number; node: ProseMirrorNode }[] {
  const { hidden } = doc.type.schema.marks;
  return selection.empty ? [] : selection.ranges.flatMap(({ $from, $to }) => {
    const all: { from: number; to: number; node: ProseMirrorNode }[] = [];
    doc.nodesBetween($from.pos, $to.pos, (node, pos, parent) => { if (node.isText && parent?.type.allowsMarkType(hidden!)) all.push({ from: Math.max(pos, $from.pos), to: Math.min(pos + node.nodeSize, $to.pos), node }); });
    return all;
  });
}
export const isHidden = (state: EditorState): boolean => {
  const words = wordsChosen(state);
  return words.length > 0 && words.every(({ node }) => node.marks.some(({ type }) => type.name === 'hidden'));
};
/** Hides what is chosen from readers, or shows it to them again. */
export function toggleHidden({ state, view }: Editor): boolean {
  const words = wordsChosen(state);
  if (!words.some(({ node }) => node.text!.trim())) return false;
  const { tr, schema } = state;
  const mark = schema.marks.hidden!.create();
  const shown = isHidden(state);
  for (const { from, to } of words) if (shown) tr.removeMark(from, to, mark); else tr.addMark(from, to, mark);
  step(view, tr);
  return true;
}

/** Deletes the way it is said now, where the key would leave nothing of it. The others would go with it. */
function dropIt({ state, view }: Editor, side: -1 | 1): boolean {
  const { selection: { $from, empty, from } } = state;
  const isLast = (one: Choice) => (side < 0 ? one.to : one.from) === from && [...new Intl.Segmenter().segment(state.doc.textBetween(one.from, one.to, undefined, '\ufffc'))].length === 1;
  const it = chosenWhole(state) ?? (empty && $from.parent.isTextblock ? choicesIn($from.parent, $from.start()).find(isLast) : null);
  if (!it) return false;
  leave(view, it, 'others');
  return true;
}

const dropChosen = ({ state, view }: Editor): boolean => {
  const it = chosenWhole(state);
  if (it) leave(view, it, 'others');
  return it !== null;
};

/** Where the numbers stand now, by what was drawn of them. */
const places = new WeakMap<Element, () => number | undefined>();
/** The sentence that a number stands after. */
export function choiceOf(view: EditorView, number: Element): Choice | null {
  const at = places.get(number)?.();
  return at === undefined ? null : choicesOf(view.state.doc).find(({ to }) => to === at) ?? null;
}

function numberOf({ at, all }: Choice, getPos: () => number | undefined): HTMLElement {
  const number = document.createElement('span');
  number.className = 'ed-nth';
  number.contentEditable = 'false';
  number.setAttribute('role', 'button');
  number.setAttribute('aria-label', t('Alternative {n} of {all}', { n: at + 1, all: all.length }));
  // It never begins a line by itself.
  number.textContent = `\u2060${at + 1}/${all.length}`;
  places.set(number, getPos);
  return number;
}

function drawn(doc: ProseMirrorNode): DecorationSet {
  const all: Decoration[] = choicesOf(doc).map((it) => Decoration.widget(it.to, (_view, getPos) => numberOf(it, getPos), {
    key: `${it.at}/${it.all.length}`, side: 1, marks: [], ignoreSelection: true, stopEvent: () => true,
  }));
  // A formula has no mark of its own.
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    for (const { from, to } of hiddenIn(node, pos + 1)) doc.nodesBetween(from, to, (one, at) => { if (one.isInline && !one.isText) all.push(Decoration.node(at, at + one.nodeSize, { 'data-hidden': '' })); });
    return false;
  });
  return DecorationSet.create(doc, all);
}

export const Asides = Extension.create({
  name: 'asides',
  // Before what these keys do anywhere else.
  priority: 950,

  addKeyboardShortcuts() {
    const { editor } = this;
    return {
      'Mod-Shift-Enter': () => addAlternative(editor),
      Backspace: () => dropIt(editor, -1),
      Delete: () => dropIt(editor, 1),
      // A word, or a line, but what is chosen goes by any of them.
      'Alt-Backspace': () => dropChosen(editor),
      'Mod-Backspace': () => dropChosen(editor),
    };
  },

  addProseMirrorPlugins() {
    let last: { doc: ProseMirrorNode; drawn: DecorationSet } | null = null;
    /** Copied, not cut or dragged: those take along all there is. */
    let copies = false;
    return [new Plugin({
      key: new PluginKey('asides'),

      appendTransaction(transactions, before, state) {
        const here = transactions.some((tr) => tr.docChanged && !isFromOthers(tr));
        if (!here && before.selection.eq(state.selection)) return null;
        const all = choicesOf(state.doc);
        if (!all.length) return null;
        const { tr, schema } = state;
        const type = schema.marks.alternatives!;
        // A sentence that was parted, or copied, has its others once.
        if (here) {
          for (const [index, it] of all.entries()) {
            const twin = all.slice(0, index).find(({ mark }) => mark.eq(it.mark));
            if (!twin) continue;
            const isNear = state.doc.resolve(twin.from).sameParent(state.doc.resolve(it.from));
            // Something was put into it.
            if (isNear) tr.addMark(twin.to, it.from, it.mark); else tr.removeMark(it.from, it.to, type);
          }
        }
        // After the full stop begins another sentence.
        const { empty, from } = state.selection;
        const ended = empty && !state.storedMarks && all.find(({ to }) => to === from);
        if (ended && END.test(state.doc.textBetween(ended.from, ended.to, undefined, '\ufffc'))) tr.setStoredMarks(state.selection.$from.marks().filter((mark) => mark.type !== type));
        return tr.docChanged || tr.storedMarksSet ? tr : null;
      },

      props: {
        decorations({ doc }) {
          if (last?.doc !== doc) last = { doc, drawn: drawn(doc) };
          return last.drawn;
        },
        transformCopied(slice) {
          const taken = copies ? sliceForReaders(slice) : slice;
          copies = false;
          return taken;
        },
        handleDOMEvents: {
          copy: () => { copies = true; return false; },
          cut: () => { copies = false; return false; },
          dragstart: () => { copies = false; return false; },
          // The caret stays where it is.
          mousedown: (_view, event) => { if (event.target instanceof Element && event.target.closest('.ed-nth')) event.preventDefault(); return false; },
          // The browser would take the whole sentence away, and its others with it, before the first letter comes.
          compositionstart(view) {
            const it = chosenWhole(view.state);
            if (!it) return false;
            const { $from, $to } = view.state.selection;
            view.dispatch(view.state.tr.deleteSelection().setStoredMarks($from.marksAcross($to)).setMeta('preventClearDocument', true));
            return false;
          },
        },
      },
    })];
  },
});
