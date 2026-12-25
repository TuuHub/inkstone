// A tap into a text that nobody writes in yet, on a phone: see `rise` in keyboard.ts.

import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

import { isPhoneSafari, isTap, rise, touch } from '../keyboard.ts';

/** These do something of their own when they are tapped, and marked words only the first time. */
const OWN = '.ed-piece, a, button, input, textarea, select, label, summary, audio, video, iframe, [role="button"], [data-remark]:not([data-active])';

type View = Editor['view'];

/** Puts the caret where the finger was, or chooses what is no text. `target`: what was under it. */
function tapped(view: View, event: TouchEvent, target = event.target): void {
  const text = view.dom;
  const finger = event.changedTouches[0]!;
  if (event.defaultPrevented || view.hasFocus() || !view.editable || !(target instanceof Element) || !text.contains(target) || target.closest(OWN)) return;
  const at = view.posAtCoords({ left: finger.clientX, top: finger.clientY });
  if (!at) return;
  const { doc } = view.state;
  if (target.closest('[contenteditable]')!.getAttribute('contenteditable') === 'false') {
    // What is no text is chosen whole.
    const shown = at.inside < 0 ? null : view.nodeDOM(at.inside);
    if (!(shown instanceof HTMLElement) || !NodeSelection.isSelectable(doc.nodeAt(at.inside)!)) return;
    rise(event, text, shown.getBoundingClientRect(), () => {
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(doc, at.inside)));
      view.focus();
      // It may want to hear of it too, and does not where Safari is kept from it.
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    return;
  }
  const caret = TextSelection.near(doc.resolve(at.pos));
  rise(event, text, view.coordsAtPos(caret.head), () => {
    view.dispatch(view.state.tr.setSelection(caret));
    view.focus();
    // As after any other: what was open for the words that were tapped before may go.
    view.someProp('handleClick', (then) => then(view, at.pos, event as unknown as MouseEvent));
  });
}

export function followTaps({ view }: Editor): () => void {
  const text = view.dom;
  const end = (event: TouchEvent) => tapped(view, event);
  // Whoever taps a film wants to see it. It is chosen, for what can be done with it, and nobody asked for the keyboard.
  const press = (event: MouseEvent) => {
    const { target } = event;
    if (!isPhoneSafari() || view.hasFocus() || !(target instanceof Element) || !target.closest('video, audio')) return;
    event.preventDefault();
    event.stopPropagation();
    const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.inside ?? -1;
    const { doc, tr } = view.state;
    if (at >= 0 && NodeSelection.isSelectable(doc.nodeAt(at)!)) view.dispatch(tr.setSelection(NodeSelection.create(doc, at)));
  };
  text.addEventListener('touchstart', touch, { passive: true });
  text.addEventListener('touchend', end, { passive: false });
  text.addEventListener('mousedown', press, { capture: true });
  return () => { text.removeEventListener('touchstart', touch); text.removeEventListener('touchend', end); text.removeEventListener('mousedown', press, { capture: true }); };
}

/**
 * The same for a text the editor has yet to take over, see First.tsx. What a finger came down on hears of it when that is
 * lifted, also where it is no longer on the page by then. `build` puts the editor there at once, if it is not there yet:
 * Safari opens its keyboard only for what is chosen while it tells of the finger.
 */
export function followFirst(text: HTMLElement, build: () => void): void {
  const place = text.closest('.page')!;
  text.addEventListener('touchstart', touch, { passive: true });
  text.addEventListener('touchend', (event) => {
    const finger = event.changedTouches[0]!;
    if (!isTap(event) || (event.target as Element).closest(OWN)) return;
    if (text.isConnected) build();
    const editor = place.querySelector<HTMLElement & { editor?: Editor }>('.prose[contenteditable]')?.editor;
    if (!editor) return;
    // However long that took, it was a tap.
    touch({ touches: event.changedTouches });
    tapped(editor.view, event, document.elementFromPoint(finger.clientX, finger.clientY));
  }, { passive: false });
}
