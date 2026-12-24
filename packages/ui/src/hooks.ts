// What several parts need of React and the browser.

import * as React from 'react';

/** A callback whose identity never changes and whose body is always the latest. */
export function useLatest<Args extends unknown[], Result>(fn: (...args: Args) => Result): (...args: Args) => Result {
  const latest = React.useRef(fn);
  React.useLayoutEffect(() => { latest.current = fn; });
  return React.useCallback((...args: Args) => latest.current(...args), []);
}

/** On a server nothing is known of the window, so every answer there is no. */
export function useMedia(query: string): boolean {
  return React.useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', listener);
      return () => list.removeEventListener('change', listener);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
/** Says on a list that there is more of it above or below, so that it is seen to scroll. */
export function useMore(list: React.RefObject<HTMLElement | null>, shown = true): void {
  React.useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const look = () => {
      element.toggleAttribute('data-above', element.scrollTop > 2);
      element.toggleAttribute('data-below', element.scrollTop + element.clientHeight < element.scrollHeight - 2);
    };
    look();
    const size = new ResizeObserver(look);
    size.observe(element);
    const rows = new MutationObserver(look);
    rows.observe(element, { childList: true });
    element.addEventListener('scroll', look, { passive: true });
    return () => { size.disconnect(); rows.disconnect(); element.removeEventListener('scroll', look); };
  }, [list, shown]);
}

/** Whoever wants nothing to move. */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let at = '';
const rested = new WeakSet<Event>();
if (typeof window !== 'undefined') {
  window.addEventListener('pointermove', (event) => {
    const now = `${event.screenX}:${event.screenY}`;
    if (now === at) rested.add(event);
    at = now;
  }, { capture: true, passive: true });
}
/** Whether the pointer itself has moved. What scrolls by under a resting one, or opens there, is told of a movement too, and is not meant. */
export const moved = ({ nativeEvent }: { nativeEvent: Event }): boolean => !rested.has(nativeEvent);
