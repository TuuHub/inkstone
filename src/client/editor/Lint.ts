import { Extension, type Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import type { DirectiveGrammar } from '#core/shared/text/grammar.ts';
import { owedIn } from '#core/shared/text/owed.ts';
import { findProblems, type Finding } from '#core/shared/text/problems.ts';

// Says what is wrong with a hand-written `[!…]` or `[^1]` where it is written.
// The paragraph the caret is in is left alone: half a directive is not a
// mistake yet, it is someone typing. Footnotes that are right look like ones:
// readers see their number, and so does whoever writes, until the caret is there.

const NOTE = /^\s*\[\^[^\]\r\n]+\]:/u;
const REFERENCE = /\[\^[^\]\r\n]+\]/gu;

/** What is written for a footnote. With a number once there is both a mark and a note. */
interface Mark { from: number; to: number; label: boolean; number?: number }
interface Notes { marks: Mark[]; whole: Decoration[] }

export function footnotes(doc: ProseMirrorNode): Notes {
  const whole: Decoration[] = [];
  const found: (Mark & { name: string })[] = [];
  doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, '\ufffc');
    if (!text.includes('[^')) return false;
    const label = text.match(NOTE)?.[0] ?? '';
    if (label) whole.push(Decoration.node(pos, pos + node.nodeSize, { class: 'ed-note' }));
    for (const match of text.matchAll(REFERENCE)) {
      const from = pos + 1 + match.index;
      const name = match[0].slice(2, -1).trim();
      if (match.index >= label.length) found.push({ from, to: from + match[0].length, label: false, name });
      else found.push({ from: pos + 1, to: pos + 1 + label.length, label: true, name });
    }
    return false;
  });
  // By where each is first used, which is how a page counts them.
  const noted = new Set(found.flatMap(({ label, name }) => (label ? [name] : [])));
  const used = new Set(found.flatMap(({ label, name }) => (!label && noted.has(name) ? [name] : [])));
  const numbers = new Map([...used].map((name, index) => [name, index + 1]));
  return { whole, marks: found.map(({ name, ...mark }) => ({ ...mark, number: numbers.get(name) })) };
}

/** Where the paragraph stands that explains the mark at this place. */
export function noteFor(doc: ProseMirrorNode, pos: number): number | null {
  const { marks } = footnotes(doc);
  const number = marks.find(({ label, from, to }) => !label && from <= pos && pos < to)?.number;
  const note = number && marks.find((mark) => mark.label && mark.number === number);
  return note ? note.from - 1 : null;
}

/** The note somebody has just put in, for as long as the caret is in it. */
const begun = new WeakMap<Editor, string>();
export const beginNote = (editor: Editor, name: string) => { begun.set(editor, name); };

const noteAt = ({ state }: Editor) => state.selection.$from.parent.textContent.match(NOTE)?.[0].trim().slice(2, -2).trim();

/** Enter at the end of a note just put in goes back to its number, to write on there. In any other it begins a line. */
function backToText(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from, empty } = state.selection;
  const { parent } = $from;
  const name = noteAt(editor);
  if (!name || begun.get(editor) !== name || !empty || parent.type.name !== 'paragraph' || $from.parentOffset !== parent.content.size) return false;
  let at = -1;
  state.doc.descendants((node, pos) => {
    if (at >= 0 || node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, '\ufffc');
    const label = text.match(NOTE)?.[0].length ?? 0;
    for (const match of text.matchAll(REFERENCE)) if (at < 0 && match.index >= label && match[0].slice(2, -1).trim() === name) at = pos + 1 + match.index + match[0].length;
    return false;
  });
  if (at < 0) return false;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at)).scrollIntoView());
  return true;
}

const drawn = ({ from, to, label, number }: Mark, near: boolean): Decoration =>
  Decoration.inline(from, to, { class: label ? 'ed-note-label' : 'ed-reference', ...(number && !near && { 'data-number': label ? `${number}.` : String(number) }) });

export const Lint = Extension.create<{ grammar: () => DirectiveGrammar }>({
  name: 'directiveLint',

  addOptions() {
    return { grammar: () => ({}) };
  },

  onSelectionUpdate() {
    if (begun.has(this.editor) && noteAt(this.editor) !== begun.get(this.editor)) begun.delete(this.editor);
  },

  addKeyboardShortcuts() {
    return { Enter: () => backToText(this.editor) };
  },

  addProseMirrorPlugins() {
    const { grammar } = this.options;
    let last: { doc: ProseMirrorNode; rules: DirectiveGrammar; found: Finding[]; notes: Notes; owed: Decoration[] } | null = null;
    return [
      new Plugin({
        key: new PluginKey('directiveLint'),
        props: {
          decorations(state) {
            const rules = grammar();
            if (last?.doc !== state.doc || last.rules !== rules) last = { doc: state.doc, rules, found: findProblems(state.doc, rules), notes: footnotes(state.doc), owed: owedIn(state.doc).map(({ from, to }) => Decoration.inline(from, to, { class: 'ed-owed' })) };
            const { from: caretFrom, to: caretTo } = state.selection;
            const seen = new Set<number>();
            const decorations = last.found.flatMap(({ from, to, message, shown }) => {
              if (shown || (caretFrom >= from && caretTo <= to) || seen.has(from)) return [];
              seen.add(from);
              return [
                Decoration.node(from - 1, to + 1, { class: 'ed-lint', 'data-issue': message }),
                Decoration.inline(from, to, { class: 'ed-lint-text' }),
              ];
            });
            return DecorationSet.create(state.doc, [...last.notes.whole, ...last.owed, ...last.notes.marks.map((mark) => drawn(mark, caretFrom <= mark.to && caretTo >= mark.from)), ...decorations]);
          },
        },
      }),
    ];
  },
});
