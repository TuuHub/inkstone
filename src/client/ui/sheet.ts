// On a phone what opens comes up from the bottom, where the thumb is, and goes
// back down with it. How it looks is in styles.css.

import * as React from 'react';

export const NARROW = '(max-width: 860px)';
export const isNarrow = (): boolean => matchMedia(NARROW).matches;

/** So far down, or so fast, and it goes. */
const FAR_PX = 90;
const FAST_PX_MS = 0.5;
/** Less than this may still become a tap or a scroll. */
const SLACK_PX = 8;

/** Follows a finger that pulls it down from its top. */
export function usePulled(sheet: React.RefObject<HTMLElement | null>, close: () => void): void {
  const done = React.useRef(close);
  done.current = close;
  React.useEffect(() => {
    const element = sheet.current;
    if (!element) return undefined;
    let from: { x: number; y: number; at: number; free: boolean } | null = null;
    let down = 0;
    const start = (event: TouchEvent) => {
      const { clientX: x, clientY: y } = event.touches[0]!;
      const target = event.target as Element;
      let free = isNarrow() && event.touches.length === 1 && !target.closest('input, textarea, [contenteditable="true"], [role="slider"], canvas');
      // What scrolls in it goes first, until it is at its top.
      for (let at: Element | null = target; free && at && element.contains(at); at = at.parentElement) if (at.scrollTop > 0) free = false;
      from = { x, y, at: event.timeStamp, free };
      down = 0;
    };
    const move = (event: TouchEvent) => {
      if (!from?.free) return;
      const { clientX: x, clientY: y } = event.touches[0]!;
      const by = y - from.y;
      if (!down && (Math.abs(by) < SLACK_PX || by < 0 || Math.abs(x - from.x) > by)) { if (by < -SLACK_PX || Math.abs(x - from.x) > SLACK_PX) from.free = false; return; }
      if (event.cancelable) event.preventDefault();
      down = Math.max(1, by);
      element.style.transition = 'none';
      element.style.translate = `0 ${down}px`;
    };
    const end = (event: TouchEvent) => {
      if (!from || !down) return;
      const fast = down / Math.max(1, event.timeStamp - from.at) > FAST_PX_MS;
      from = null;
      if (event.type === 'touchend' && (down > FAR_PX || (fast && down > SLACK_PX * 3))) { done.current(); return; }
      element.style.transition = 'translate 220ms var(--ease)';
      element.style.translate = '';
    };
    element.addEventListener('touchstart', start, { passive: true });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', end);
    return () => {
      element.removeEventListener('touchstart', start);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', end);
    };
  }, [sheet]);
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
