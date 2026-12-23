// What scrolls. In a window it is a box beside the sidebar. On a phone it is
// the page itself: the browser's own bars then lie over it, and draw back while
// somebody reads. Opened from the home screen there are none, and a text has a
// box again. styles.css says which, and here it is only asked.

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

/** So much further. Not with `scrollBy`: where a box scrolls by itself, Safari on a phone at times does that twice. */
export function scrollOn(node: Element, by: number, behavior: ScrollBehavior): void {
  const scroller = scrollerOf(node);
  scroller.scrollTo({ top: scroller.scrollTop + by, behavior });
}

/** Told of every move of it, whichever of the two it is by then. */
export function onScroll(node: Element, then: () => void): () => void {
  const all = [node, window];
  for (const one of all) one.addEventListener('scroll', then, { passive: true });
  return () => { for (const one of all) one.removeEventListener('scroll', then); };
}
