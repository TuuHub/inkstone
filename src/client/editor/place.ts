// The caret waits where somebody last wrote, when they open a text again.

import type { Editor } from '@tiptap/core';
import { Selection, type Transaction } from '@tiptap/pm/state';
import { ySyncPluginKey } from '@tiptap/y-tiptap';

import { keepLast, lastIn, type Last } from '../places.ts';
import { frameOf } from '../scroll.ts';
import { fromPlace, toPlace } from './carets.ts';

const WAIT_MS = 400;
/** For so long the line stays where it is while what is above it finds its height. */
const SETTLE_MS = 3000;

// --- While it is written ----------------------------------------------------------

/** What others write comes in as a change from outside, and so does what is taken back here. */
export function isFromOthers(tr: Transaction): boolean {
  const from = tr.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean; isUndoRedoOperation?: boolean } | undefined;
  return tr.docChanged && Boolean(from?.isChangeOrigin) && !from?.isUndoRedoOperation;
}

/** Texts in which the last thing was not written here: the caret was put back, or somebody else wrote. */
const untouched = new WeakSet<Element>();
export const isUntouched = (text: Element | null): boolean => text !== null && untouched.has(text);

export function followPlace(editor: Editor, body: string): () => void {
  let last: Last | null = null;
  let timer = 0;
  const put = () => {
    window.clearTimeout(timer);
    if (last) keepLast(body, last);
    last = null;
  };
  const hear = ({ transaction }: { transaction: Transaction }) => {
    if (isFromOthers(transaction)) untouched.add(editor.view.dom);
    if (!transaction.docChanged || isFromOthers(transaction)) return;
    untouched.delete(editor.view.dom);
    // The shared text is brought up to this change right after it.
    queueMicrotask(() => {
      if (editor.isDestroyed) return;
      const { head } = editor.state.selection;
      const place = toPlace(editor.state, head);
      if (!place) return;
      last = { place, pos: head };
      window.clearTimeout(timer);
      timer = window.setTimeout(put, WAIT_MS);
    });
  };
  editor.on('transaction', hear);
  window.addEventListener('pagehide', put);
  return () => {
    editor.off('transaction', hear);
    window.removeEventListener('pagehide', put);
    put();
  };
}

// --- When it is opened again ------------------------------------------------------

/** Somebody is writing somewhere else already, or a panel wants an answer. */
const isTaken = (at: Element | null): boolean => Boolean(at?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]'));

/** Puts the caret where it was, in sight. */
export function returnTo(editor: Editor, body: string, scroller: HTMLElement): (() => void) | undefined {
  const { view } = editor;
  const last = lastIn(body);
  if (!last || isTaken(document.activeElement)) return undefined;
  const { doc, tr } = view.state;
  const pos = Math.min(fromPlace(view.state, last.place) ?? last.pos, doc.content.size);
  // Beside a picture and not on it, or the next letter would take its place.
  const $pos = doc.resolve(pos);
  const there = Selection.findFrom($pos, -1, true) ?? Selection.findFrom($pos, 1, true);
  if (!there) return undefined;
  view.dispatch(tr.setSelection(there).setMeta('addToHistory', false));
  untouched.add(view.dom);
  // With a finger nobody writes before the keyboard is there, and that comes with a tap.
  if (!matchMedia('(pointer: coarse)').matches) view.focus();
  return bringIn(editor, scroller);
}

/** Scrolls to the caret at once, and keeps it at that height until everything above has loaded or somebody scrolls. */
function bringIn({ view }: Editor, scroller: HTMLElement): (() => void) | undefined {
  // The page itself scrolls where the column does not.
  const moves = getComputedStyle(scroller).overflowY === 'visible' ? document.scrollingElement ?? scroller : scroller;
  const frame = moves === scroller ? frameOf(scroller) : { top: 0, height: window.visualViewport?.height ?? window.innerHeight };
  const height = () => {
    const { head } = view.state.selection;
    const { node } = view.domAtPos(head);
    // Folded away, it has no height of its own: what it is folded into has.
    let seen = node instanceof Element ? node : node.parentElement;
    if (seen?.getClientRects().length) return view.coordsAtPos(head).top;
    while (seen && !seen.getClientRects().length) seen = seen.parentElement;
    return seen?.getBoundingClientRect().top ?? frame.top;
  };
  const top = height();
  if (top < frame.top + 48 || top > frame.top + frame.height * 0.5) moves.scrollTop += top - frame.top - frame.height * 0.28;

  const stays = height();
  let at = moves.scrollTop;
  const { head } = view.state.selection;
  const watch = new ResizeObserver(() => {
    if (view.isDestroyed) return;
    const off = height() - stays;
    if (Math.abs(off) >= 1) {
      // Somebody has gone on from here.
      if (Math.abs(moves.scrollTop - at) >= 1 || view.state.selection.head !== head) { stop(); return; }
      moves.scrollTop += off;
    }
    at = moves.scrollTop;
  });
  const timer = window.setTimeout(() => stop(), SETTLE_MS);
  const stop = () => { window.clearTimeout(timer); watch.disconnect(); };
  watch.observe(view.dom);
  return stop;
}
