// On a phone what opens comes up from the bottom, where the thumb is, and goes
// back down with it. How it looks is in parts.css.

import * as React from 'react';

export const NARROW = '(max-width: 860px)';
export const isNarrow = (): boolean => matchMedia(NARROW).matches;
/** Where a menu comes from below. On a tablet it would be a hand wide and an arm long: there it hangs on what opened it, as on a desk. */
export const SHEET = '(max-width: 640px)';
export const isSheet = (): boolean => matchMedia(SHEET).matches;

/**
 * A finger pulls it down as it would scroll a page, and that is what it is: the
 * sheet lies at the end of a box that scrolls and stops at two places, open and
 * gone. So the browser moves it, as smoothly as anything else on the phone, with
 * no word from the page. What scrolls inside the sheet goes first.
 *
 * `way`: that box. The sheet is the last thing in it, and what darkens the page
 * stands right before it.
 */
export function useSheet(way: React.RefObject<HTMLElement | null>, close: () => void): void {
  const done = React.useRef(close);
  done.current = close;
  React.useLayoutEffect(() => {
    const box = way.current;
    const sheet = box?.lastElementChild;
    // The style says where it is one.
    if (!box || !(sheet instanceof HTMLElement) || getComputedStyle(box).display === 'contents') return undefined;
    const shade = box.previousElementSibling;
    let open = true;
    const whole = () => sheet.offsetTop + sheet.offsetHeight - box.clientHeight;
    const up = () => { box.style.setProperty('--sheet-high', `${sheet.offsetHeight}px`); box.scrollTop = whole(); };
    const look = () => {
      const part = Math.min(1, Math.max(0, box.scrollTop / Math.max(1, whole())));
      open = part > 0.98;
      if (shade instanceof HTMLElement) shade.style.opacity = open ? '' : part.toFixed(3);
      if (part > 0.01 || box.hasAttribute('data-gone')) return;
      box.dataset.gone = '';
      done.current();
    };
    up();
    // More has come into it, or the keyboard has.
    const size = new ResizeObserver(() => { if (open) up(); });
    size.observe(sheet);
    size.observe(box);
    box.addEventListener('scroll', look, { passive: true });
    return () => { size.disconnect(); box.removeEventListener('scroll', look); };
  }, [way]);
}

const PRESS_MS = 600;
/** The tap beside a sheet closes it, and does nothing to what lies there. */
export function swallowTap(): void {
  const stop = (event: Event) => { event.preventDefault(); event.stopPropagation(); done(); };
  const done = () => { document.removeEventListener('click', stop, true); document.removeEventListener('pointerdown', done, true); };
  document.addEventListener('click', stop, true);
  // The next tap is meant.
  document.addEventListener('pointerdown', done, true);
  window.setTimeout(done, PRESS_MS);
}
