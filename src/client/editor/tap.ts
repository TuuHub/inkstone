// A tap into a text that nobody writes in yet, on a phone: see `rise` in keyboard.ts.

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

import { rise, touch } from '../keyboard.ts';

/** These do something else when they are tapped. */
const OWN = 'a, button, input, textarea, select, label, summary, audio, video, iframe, img, canvas, [role="button"], [contenteditable="false"], [data-remark]';

export function followTaps({ view }: Editor, page: HTMLElement): () => void {
  const text = view.dom;
  const end = (event: TouchEvent) => {
    const finger = event.changedTouches[0]!;
    if (event.defaultPrevented || view.hasFocus() || !view.editable || !(event.target instanceof Element) || event.target.closest(OWN)) return;
    const at = view.posAtCoords({ left: finger.clientX, top: finger.clientY });
    if (!at) return;
    const caret = TextSelection.near(view.state.doc.resolve(at.pos));
    rise(event, text, page, view.coordsAtPos(caret.head).bottom, () => {
      view.dispatch(view.state.tr.setSelection(caret));
      view.focus();
    });
  };
  text.addEventListener('touchstart', touch, { passive: true });
  text.addEventListener('touchend', end, { passive: false });
  return () => { text.removeEventListener('touchstart', touch); text.removeEventListener('touchend', end); };
}
