// What scrolls. In a window it is a box beside the sidebar. On a phone it is
// the page itself: the browser's own bars then lie over it, and draw back while
// somebody reads. styles.css says which, and here it is only asked.

const page = document.documentElement;

/** What the text in this box scrolls with: the box, or the whole page where the box does not scroll by itself. */
export function scrollerOf(node: Element): Element {
  const box = node.closest('.scroll');
  return box && getComputedStyle(box).overflowY !== 'visible' ? box : page;
}

/** What is seen of it, below the line that stays at the top. */
export function frameOf(node: Element): { top: number; bottom: number; height: number } {
  const scroller = scrollerOf(node);
  if (scroller !== page) return scroller.getBoundingClientRect();
  const top = document.querySelector('.head')?.getBoundingClientRect().bottom ?? 0;
  const bottom = window.innerHeight;
  return { top, bottom, height: bottom - top };
}

/** Told of every move of it, whichever of the two it is by then. */
export function onScroll(node: Element, then: () => void): () => void {
  const all = [node, window];
  for (const one of all) one.addEventListener('scroll', then, { passive: true });
  return () => { for (const one of all) one.removeEventListener('scroll', then); };
}
