// What is written now stays in front, and the rest of the text steps back.

import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type DecorationAttrs } from '@tiptap/pm/view';

/** The sentence around a place in a line of text. */
function sentenceAt($at: ResolvedPos, sentences: Intl.Segmenter, now: DecorationAttrs): Decoration | null {
  const { parent, parentOffset } = $at;
  const text = parent.textBetween(0, parent.content.size, undefined, '\ufffc');
  if (!text) return null;
  const all = [...sentences.segment(text)];
  // At the end of one it is still that one, until there is more.
  const { index, segment } = all.findLast(({ index: from }) => from < parentOffset) ?? all[0]!;
  return Decoration.inline($at.start() + index, $at.start() + index + segment.length, now);
}

function nowIn(state: EditorState, mode: 'sentence' | 'paragraph', sentences: Intl.Segmenter, now: DecorationAttrs): DecorationSet {
  const { doc, selection: { $from, $to, $head, empty } } = state;
  if (mode === 'sentence' && empty && $head.parent.isTextblock) {
    const sentence = sentenceAt($head, sentences, now);
    return sentence ? DecorationSet.create(doc, [sentence]) : DecorationSet.empty;
  }
  const blocks: Decoration[] = [];
  const last = $to.depth ? $to.index(0) : Math.max($from.index(0), $to.index(0) - 1);
  doc.forEach((node, pos, index) => { if (index >= $from.index(0) && index <= last) blocks.push(Decoration.node(pos, pos + node.nodeSize, now)); });
  return DecorationSet.create(doc, blocks);
}

export interface FocusModeOptions {
  /** What stays in front: the sentence or the block that is written in. `null` while it is off. Asked anew each time. */
  mode: () => 'sentence' | 'paragraph' | null;
  /** The language of the text, for where its sentences end. */
  lang: string;
  /** Put on what stays in front. */
  class: string;
}

/** Marks what is being written now, so that a style can have the rest step back. The text has `data-now` meanwhile. */
export const FocusMode = Extension.create<FocusModeOptions>({
  name: 'focusMode',

  addOptions: () => ({ mode: () => 'sentence', lang: 'en', class: 'now' }),

  addProseMirrorPlugins() {
    const { mode: ask, lang, class: name } = this.options;
    const sentences = new Intl.Segmenter(lang, { granularity: 'sentence' });
    let last: { doc: ProseMirrorNode; from: number; to: number; mode: string; set: DecorationSet } | null = null;
    return [new Plugin({
      key: new PluginKey('focusMode'),
      props: {
        attributes: (): Record<string, string> => (ask() ? { 'data-now': '' } : {}),
        decorations(state) {
          const mode = ask();
          if (!mode) return null;
          const { doc, selection: { from, to } } = state;
          if (last?.doc !== doc || last.from !== from || last.to !== to || last.mode !== mode) last = { doc, from, to, mode, set: nowIn(state, mode, sentences, { class: name }) };
          return last.set;
        },
      },
    })];
  },
});
