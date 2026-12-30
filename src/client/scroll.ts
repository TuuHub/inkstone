// What scrolls. In a window it is a box beside the sidebar. On a phone it is
// the page itself: the browser's own bars then lie over it, and draw back while
// somebody reads. Opened from the home screen there are none, and a text has a
// box again. styles.css says which, and here it is only asked.

import { still } from '#ui/hooks.ts';

const page = document.documentElement;

/** What the text in this box scrolls with: the box, or the whole page where the box does not scroll by itself. */
export function scrollerOf(node: Element): Element {
  const box = node.closest('.scroll');
  return box && getComputedStyle(box).overflowY !== 'visible' ? box : page;
}

/** Where the line at the top lies over the box, what is under it is not seen. */
const between = ({ top, bottom }: DOMRect, line: number) => ({ top: line < bottom ? Math.max(top, line) : top, bottom });

/** What is seen of it, below the line that stays at the top. */
export function frameOf(node: Element): { top: number; bottom: number; height: number } {
  const scroller = scrollerOf(node);
  const line = document.querySelector('.head')?.getBoundingClientRect().bottom ?? 0;
  const { top, bottom } = scroller === page ? { top: line, bottom: window.innerHeight } : between(scroller.getBoundingClientRect(), line);
  return { top, bottom, height: bottom - top };
}

/** How long a glide takes to come most of the way. */
const GLIDE_MS = 45;
/** Of a longer way only the end is shown, by the height of what is seen. */
const WATCHED = 0.5;
/** What says that somebody goes their own way. */
const OWN_WAY = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
let quit: (() => void) | null = null;

/**
 * Goes as far as `off` says there still is to go, which is asked at every step, as pictures may arrive on the way.
 * Not with a smooth scroll of the browser's: in Chromium that takes more than a second for a long way, and until
 * then a wheel moves nothing. This one is short, and over as soon as somebody scrolls.
 */
export function glide(node: Element, off: () => number): void {
  quit?.();
  // Not with `scrollBy`: where a box scrolls by itself, Safari on a phone at times does that twice.
  const scroller = scrollerOf(node);
  const { height } = frameOf(node);
  const way = off();
  if (still()) { scroller.scrollTop += way; return; }
  if (Math.abs(way) > height * WATCHED) scroller.scrollTop += way - Math.sign(way) * height * WATCHED;
  let then = performance.now();
  let frame = 0;
  const end = () => {
    cancelAnimationFrame(frame);
    for (const one of OWN_WAY) window.removeEventListener(one, left, { capture: true });
    if (quit === end) quit = null;
  };
  // A press on something in the text or over it scrolls nothing, one on the bar at its side does.
  const left = ({ type, target }: Event) => { if (type !== 'pointerdown' || target === scroller) end(); };
  const step = (now: number) => {
    const rest = off();
    const was = scroller.scrollTop;
    // The last bit in whole pixels: less than one of them moves nothing.
    if (Math.abs(rest) >= 1) scroller.scrollTop += Math.sign(rest) * Math.min(Math.abs(rest), Math.max(1, Math.abs(rest) * (1 - Math.exp((then - now) / GLIDE_MS))));
    then = Math.max(then, now);
    if (scroller.scrollTop === was) end();
    else frame = requestAnimationFrame(step);
  };
  for (const one of OWN_WAY) window.addEventListener(one, left, { capture: true, passive: true });
  quit = end;
  frame = requestAnimationFrame(step);
}

/** Until this stands in the middle of what is seen, or at its top. What is higher than that is seen from its beginning. */
export function glideTo(element: Element, block: 'center' | 'start' = 'center'): void {
  if (!element.getClientRects().length) return;
  const below = parseFloat(getComputedStyle(scrollerOf(element)).scrollPaddingBottom) || 0;
  const above = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
  glide(element, () => {
    if (!element.isConnected) return 0;
    const frame = frameOf(element);
    const { top, height } = element.getBoundingClientRect();
    return top - frame.top - (block === 'start' ? above : Math.max(above, (frame.height - below - height) / 2));
  });
}

/** Told of every move of it, whichever of the two it is by then. */
export function onScroll(node: Element, then: () => void): () => void {
  const all = [node, window];
  for (const one of all) one.addEventListener('scroll', then, { passive: true });
  return () => { for (const one of all) one.removeEventListener('scroll', then); };
}

/** Does something to a text that nobody asked for, without moving the lines that are being read. */
export function hold(text: Element, change: () => void): void {
  const scroller = scrollerOf(text);
  const { top } = frameOf(text);
  // At the beginning there is nothing above that could push them away.
  const first = scroller.scrollTop > 0 ? [...text.children].find((block) => block.getBoundingClientRect().bottom > top) : undefined;
  const was = first?.getBoundingClientRect().top ?? 0;
  change();
  if (!first?.isConnected) return;
  const off = first.getBoundingClientRect().top - was;
  if (Math.abs(off) >= 1) scroller.scrollTop += off;
}
