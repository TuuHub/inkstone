// A sentence is what writers move about, and nothing on a keyboard knows one.
// With ⌘ or Ctrl a click chooses it, as in Word. Chosen whole, it changes places
// with the one before or after it.

import { Extension, type Command } from '@tiptap/core';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';

/** Within its line: from its first letter to its last sign, and where the next one begins. */
export interface Sentence { from: number; to: number; next: number }

/** What ends one, with the quotes and brackets that close after it. */
export const END = /[。．.!?！？…]+["'”’」』）)\]】]*$/u;

/** The number of a footnote belongs to what it stands behind, also after the full stop. */
const NOTE = /\[\^[^\]\n]+\]/gu;

export function sentencesIn(line: ProseMirrorNode, segmenter: Intl.Segmenter): Sentence[] {
  const text = line.textBetween(0, line.content.size, undefined, (leaf) => (leaf.type.name === 'hardBreak' ? '\n' : '\ufffc'));
  // Something in it is longer than it says, so no place could be told from the letters.
  if (!text || text.length !== line.content.size) return [];
  return [...segmenter.segment(text.replace(NOTE, (note) => '”'.repeat(note.length)))].flatMap(({ index, segment }) => {
    const words = segment.trim();
    const from = index + segment.length - segment.trimStart().length;
    return words ? [{ from, to: from + words.length, next: index + segment.length }] : [];
  });
}

const known = new Map<string, Intl.Segmenter>();
const segmenterFor = (lang: string) => {
  if (!known.has(lang)) known.set(lang, new Intl.Segmenter(lang, { granularity: 'sentence' }));
  return known.get(lang)!;
};

/** From where to where the sentence at a place goes, or null where there is none. */
export function sentenceAround(doc: ProseMirrorNode, pos: number, lang = 'en'): { from: number; to: number } | null {
  const $at = doc.resolve(pos);
  if (!$at.parent.isTextblock || $at.parent.type.spec.code) return null;
  const it = sentencesIn($at.parent, segmenterFor(lang)).findLast(({ from }) => from <= $at.parentOffset);
  return it ? { from: $at.start() + it.from, to: $at.start() + it.to } : null;
}

/** The sentences that are chosen, when they are chosen whole and are not all there is in their line. */
function chosenIn({ selection }: Pick<EditorState, 'selection'>, lang: string): { all: Sentence[]; first: number; last: number } | null {
  const { $from, $to, empty } = selection;
  if (!(selection instanceof TextSelection) || empty || !$from.sameParent($to) || !$from.parent.isTextblock || $from.parent.type.spec.code) return null;
  const all = sentencesIn($from.parent, segmenterFor(lang));
  const first = all.findIndex(({ from, to }) => $from.parentOffset <= from && $from.parentOffset > from - 2 && to > $from.parentOffset);
  const last = all.findLastIndex(({ to, next }) => $to.parentOffset >= to && $to.parentOffset <= next);
  return first < 0 || last < first || (first === 0 && last === all.length - 1) ? null : { all, first, last };
}

/**
 * Past the sentence before (-1) or after (1). The blanks between them stay where they are, and so does
 * the full stop when the last one has none. False when no whole sentence is chosen; at the end of its
 * line there is nothing more to do, and nothing else is moved instead.
 */
export const moveSentence = (direction: -1 | 1, lang = 'en'): Command => ({ tr, dispatch }) => {
  const chosen = chosenIn(tr, lang);
  if (!chosen) return false;
  const { all, first, last } = chosen;
  const past = all[direction < 0 ? first - 1 : last + 1];
  if (!past || !dispatch) return true;
  const { $from: { parent }, $from } = tr.selection;
  const start = $from.start();
  const [mine, own] = [{ from: all[first]!.from, to: all[last]!.to }, tr.selection.anchor > tr.selection.head];
  const [upper, lower] = direction < 0 ? [past, mine] : [mine, past];
  const cut = (from: number, to: number) => parent.content.cut(from, to);
  const says = ({ from, to }: { from: number; to: number }) => parent.textBetween(from, to, undefined, '\ufffc').replace(NOTE, (note) => '”'.repeat(note.length));
  // The last line of a paragraph can do without a full stop. In the middle it needs one.
  const spare = END.test(says(lower)) ? 0 : (END.exec(says(upper))?.[0].length ?? 0);
  const gap = cut(upper.to, lower.from);
  const end = cut(upper.to - spare, upper.to);
  // The one that is passed moves, and not the chosen one, so that comments on that stay with it.
  if (direction < 0) {
    tr.insert(start + lower.to, end.append(gap).append(cut(upper.from, upper.to - spare)));
    tr.delete(start + upper.from, start + lower.from);
    tr.setSelection(TextSelection.create(tr.doc, start + upper.from + (own ? lower.to - lower.from : 0), start + upper.from + (own ? 0 : lower.to - lower.from)));
  } else {
    tr.delete(start + upper.to - spare, start + lower.to);
    const put = Fragment.from(cut(lower.from, lower.to)).append(end).append(gap);
    tr.insert(start + upper.from, put);
    const from = start + upper.from + put.size;
    const long = upper.to - spare - upper.from;
    tr.setSelection(TextSelection.create(tr.doc, from + (own ? long : 0), from + (own ? 0 : long)));
  }
  tr.scrollIntoView();
  return true;
};

export const Sentences = Extension.create<{ /** The language of the text, for where its sentences end. */ lang: string }>({
  name: 'sentences',

  addOptions: () => ({ lang: 'en' }),

  addProseMirrorPlugins() {
    const { lang } = this.options;
    const isMac = /Mac|iP(?:hone|[oa]d)/u.test(typeof navigator === 'object' ? navigator.platform : '');
    return [new Plugin({
      key: new PluginKey('sentences'),
      props: {
        handleClick(view, pos, event) {
          if (event.button !== 0 || event.shiftKey || event.altKey || !(isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey)) return false;
          // Something in the line that is no text, such as a formula, is chosen by itself.
          const on = event.target instanceof Element ? event.target.closest('[contenteditable]') : null;
          if (on && on !== view.dom && on.getAttribute('contenteditable') === 'false') return false;
          const it = sentenceAround(view.state.doc, pos, lang);
          const { from, to } = view.state.selection;
          // Once more: the block it is in, as without this.
          if (!it || (it.from === from && it.to === to)) return false;
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, it.from, it.to)).setMeta('pointer', true));
          return true;
        },
      },
    })];
  },
});
