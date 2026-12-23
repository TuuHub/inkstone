// A tap into a text that nobody writes in yet, on a phone: see `rise` in keyboard.ts.

import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

import { rise, touch } from '../keyboard.ts';

/** These do something of their own when they are tapped. */
const OWN = '.ed-piece, a, button, input, textarea, select, label, summary, audio, video, iframe, [role="button"], [data-remark]';

export function followTaps({ view }: Editor): () => void {
  const text = view.dom;
  const end = (event: TouchEvent) => {
    const { target } = event;
    const finger = event.changedTouches[0]!;
    if (event.defaultPrevented || view.hasFocus() || !view.editable || !(target instanceof Element) || target.closest(OWN)) return;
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
    });
  };
  text.addEventListener('touchstart', touch, { passive: true });
  text.addEventListener('touchend', end, { passive: false });
  return () => { text.removeEventListener('touchstart', touch); text.removeEventListener('touchend', end); };
}
