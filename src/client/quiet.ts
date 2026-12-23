// In focus mode, all around the text steps back while somebody types, and is
// there again as soon as they reach for it. Nothing moves, and nothing is off:
// it only cannot be seen. With a finger there is no reaching without a press,
// so a phone and a tablet stay as they are.

import * as React from 'react';

import { usePrefs } from './prefs.ts';
import { KIND } from './screen.ts';

const root = document.documentElement;
/** How far a hand on the mouse goes without wanting anything, in pixels. */
const NUDGE = 6;
const back = () => root.removeAttribute('data-quiet');
const inText = (target: EventTarget | null) => target instanceof Element && target.closest('.ed-host .ProseMirror') !== null;

/** `around`: what is there beside the text. Where that changes, by a key too, it is to be seen. */
export function useQuiet(around: string): void {
  const on = usePrefs().focus !== 'off' && KIND === 'desk';
  React.useEffect(() => {
    if (!on) return undefined;
    // Where the pointer lay when it got quiet. A page that scrolls under it says that it moved, too.
    let lay: { x: number; y: number } | null = null;
    const begin = (event: Event) => {
      if (!inText(event.target) || root.hasAttribute('data-quiet')) return;
      lay = null;
      root.setAttribute('data-quiet', '');
    };
    const moved = ({ clientX: x, clientY: y }: PointerEvent) => {
      if (!root.hasAttribute('data-quiet')) return;
      lay ??= { x, y };
      if (Math.hypot(x - lay.x, y - lay.y) > NUDGE) back();
    };
    const left = ({ key }: KeyboardEvent) => { if (key === 'Escape') back(); };
    const went = ({ target }: Event) => { if (!inText(target)) back(); };
    document.addEventListener('beforeinput', begin, true);
    document.addEventListener('pointermove', moved, true);
    document.addEventListener('pointerdown', back, true);
    document.addEventListener('focusin', went, true);
    document.addEventListener('keydown', left, true);
    window.addEventListener('blur', back);
    return () => {
      back();
      document.removeEventListener('beforeinput', begin, true);
      document.removeEventListener('pointermove', moved, true);
      document.removeEventListener('pointerdown', back, true);
      document.removeEventListener('focusin', went, true);
      document.removeEventListener('keydown', left, true);
      window.removeEventListener('blur', back);
    };
  }, [on]);
  React.useEffect(back, [around]);
}
