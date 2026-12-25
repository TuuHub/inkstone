// The part of the text that is read out, or open beside it to be.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { glideTo } from '../scroll.ts';

const key = new PluginKey<DecorationSet>('heard');

/** `block`: which one of the text, counted from its start. */
export function showHeard(view: EditorView, block: number | null, scroll = false): void {
  if (view.isDestroyed) return;
  const { doc, tr } = view.state;
  let at = 0;
  if (block !== null) for (let before = 0; before < Math.min(block, doc.childCount); before += 1) at += doc.child(before).nodeSize;
  const there = block !== null && block >= 0 && block < doc.childCount;
  if (!there && !key.getState(view.state)?.find().length) return;
  view.dispatch(tr.setMeta(key, there ? DecorationSet.create(doc, [Decoration.node(at, at + doc.child(block).nodeSize, { class: 'ed-heard' })]) : DecorationSet.empty).setMeta('addToHistory', false));
  if (!there || !scroll) return;
  const dom = view.nodeDOM(at);
  if (dom instanceof HTMLElement) {
    const { top, bottom } = dom.getBoundingClientRect();
    if (top < 60 || bottom > window.innerHeight - 40) glideTo(dom);
  }
}

export const Heard = Extension.create({
  name: 'heard',
  addProseMirrorPlugins: () => [new Plugin<DecorationSet>({
    key,
    state: { init: () => DecorationSet.empty, apply: (tr, now) => (tr.getMeta(key) as DecorationSet | undefined) ?? now.map(tr.mapping, tr.doc) },
    props: { decorations: (state) => key.getState(state) },
  })],
});
