// A quote or a bracket typed over chosen words goes around them, as it does in
// an editor for code. Without this it would take their place.

import { Extension } from '@tiptap/core';
import type { Mark, Node as ProseMirrorNode } from '@tiptap/pm/model';
import { AllSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

import { isWords, pairOf, placed, takeTurns } from './pairs.ts';

const textIn = (doc: ProseMirrorNode, from: number, to: number) => doc.textBetween(from, to, undefined, '\ufffc');

/** Without the blanks at both ends, and without a line that only its edge was chosen of. */
function tight(doc: ProseMirrorNode, from: number, to: number): { from: number; to: number } {
  let [start, end] = [from, to];
  while (start < end) {
    const $start = doc.resolve(start);
    if ($start.parent.isTextblock && $start.parentOffset < $start.parent.content.size) { if (!/^\s$/u.test(textIn(doc, start, start + 1))) break; start += 1; continue; }
    const next = Selection.findFrom($start.parent.isTextblock ? doc.resolve($start.after()) : $start, 1, true);
    if (!next) break;
    start = next.from;
  }
  while (start < end) {
    const $end = doc.resolve(end);
    if ($end.parent.isTextblock && $end.parentOffset > 0) { if (!/^\s$/u.test(textIn(doc, end - 1, end))) break; end -= 1; continue; }
    const last = Selection.findFrom($end.parent.isTextblock ? doc.resolve($end.before()) : $end, -1, true);
    if (!last) break;
    end = last.to;
  }
  return { from: start, to: end };
}

/** Both look the same, and like what they stand in: bold where the whole line is, and not for one bold word. */
function marksAround(doc: ProseMirrorNode, from: number, to: number): readonly Mark[] {
  const over = (inner: ProseMirrorNode | null, outer: ProseMirrorNode | null) => (inner?.marks ?? []).filter((mark) => (outer ? mark.isInSet(outer.marks) : !mark.type.spec.code && mark.type.name !== 'link'));
  const [$from, $to] = [doc.resolve(from), doc.resolve(to)];
  const after = over($to.nodeBefore, $to.nodeAfter);
  return over($from.nodeAfter, $from.nodeBefore).filter((mark) => mark.isInSet(after));
}

export interface AroundOptions {
  /** Whether straight quotes become curly after this, asked at each key. Those in code never do. */
  curly: (before: string) => boolean;
}

/** How long an editor may take to read a word that was composed, and how often to look. */
const READS_MS = 1000;
const LOOK_MS = 30;

type Chosen = Pick<Selection, 'anchor' | 'head' | 'from' | 'to'>;

export const Around = Extension.create<AroundOptions>({
  name: 'around',
  // Before a rule makes something else of a quote.
  priority: 200,

  addOptions: () => ({ curly: () => false }),

  addProseMirrorPlugins() {
    const { curly } = this.options;
    const wordsIn = ({ doc, selection }: EditorState) => ((selection instanceof TextSelection || selection instanceof AllSelection) && isWords(textIn(doc, selection.from, selection.to)) ? selection : null);

    /** Around what is chosen, or away again where the same is there already, as with * and a backtick. */
    const around = (tr: Transaction, typed: string, chosen: Chosen): Transaction => {
      const { doc } = tr;
      const { from, to } = tight(doc, chosen.from, chosen.to);
      const [$from, $to] = [doc.resolve(from), doc.resolve(to)];
      const marks = marksAround(doc, from, to);
      const code = $from.parent.type.spec.code || $to.parent.type.spec.code || marks.some((mark) => mark.type.spec.code);
      const before = textIn(doc, $from.start(), from);
      const pair = pairOf(typed, !code && curly(before))!;
      const { pair: [open, close], off: there, turn } = code ? { pair, off: before.endsWith(pair[0]) && textIn(doc, to, $to.end()).startsWith(pair[1]), turn: false } : placed(pair, before, textIn(doc, from, to), textIn(doc, to, $to.end()));
      // Each sign for one as long, so that nothing moves.
      if (turn) doc.nodesBetween(from, to, (node, pos) => {
        if (node.type.spec.code) return false;
        if (!node.isText || node.marks.some((mark) => mark.type.spec.code)) return true;
        const [start, end] = [Math.max(from, pos), Math.min(to, pos + node.nodeSize)];
        const [was, now] = [textIn(doc, start, end), takeTurns(textIn(doc, start, end), open)];
        for (let at = 0; at < was.length; at += 1) if (was[at] !== now[at]) tr.replaceWith(start + at, start + at + 1, doc.type.schema.text(now[at]!, node.marks));
        return false;
      });
      if (there) tr.delete(to, to + 1).delete(from - 1, from);
      else tr.insert(to, doc.type.schema.text(close, marks)).insert(from, doc.type.schema.text(open, marks));
      const [start, end] = there ? [from - 1, to - 1] : [from + 1, to + 1];
      const turned = chosen.anchor > chosen.head;
      return tr.setSelection(TextSelection.create(tr.doc, turned ? end : start, turned ? start : end)).scrollIntoView();
    };
    const put = (view: EditorView, typed: string): boolean => {
      const chosen = pairOf(typed) && wordsIn(view.state);
      if (!chosen) return false;
      view.dispatch(around(view.state.tr, typed, chosen));
      return true;
    };

    // Some keyboards compose even a sign, and a change to its line would end that half way.
    // So it takes the place of the words, and they come back once it is there.
    let before: { doc: ProseMirrorNode; chosen: Chosen } | null = null;
    // Not ended with the view of the plugin: that begins anew whenever a toolbar comes or goes.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (view: EditorView, until: number) => {
      if (!before || view.isDestroyed) return;
      const { doc, chosen: { from, to }, chosen } = before;
      const { state } = view;
      const long = state.doc.content.size - doc.content.size + to - from;
      const typed = long > 0 && long < 3 ? textIn(state.doc, from, from + long) : '';
      if (view.composing || !pairOf(typed)) {
        if (Date.now() < until) timer = setTimeout(() => settle(view, until), LOOK_MS); else before = null;
        return;
      }
      before = null;
      view.dispatch(around(state.tr.replace(from, from + long, doc.slice(from, to)), typed, chosen));
    };

    return [new Plugin({
      key: new PluginKey('around'),
      props: {
        handleTextInput: (view, from, to, text) => from !== to && !view.composing && put(view, text),
        handleDOMEvents: {
          // A Chinese keyboard may send no key, and over several paragraphs nobody would be asked.
          beforeinput(view, event) {
            // The fields of a card lie in the text too, and are not its words.
            if (event.target !== view.dom || event.inputType !== 'insertText' || !event.data || !event.cancelable || view.composing || !view.editable || !put(view, event.data)) return false;
            event.preventDefault();
            return true;
          },
          compositionstart(view) {
            clearTimeout(timer);
            const chosen = wordsIn(view.state);
            const { doc } = view.state;
            // All of a text is chosen with its lines, and one of those stays for the sign: so from its first letter to its last.
            before = chosen && { doc, chosen: chosen instanceof AllSelection ? TextSelection.between(doc.resolve(0), doc.resolve(doc.content.size)) : chosen };
            return false;
          },
          compositionend(view, { data }) {
            if (before && pairOf(data)) timer = setTimeout(() => settle(view, Date.now() + READS_MS), LOOK_MS); else before = null;
            return false;
          },
        },
      },
    })];
  },
});
