// A field of several lines, where Enter only makes a new one, and the button that sends what is in it.

import * as React from 'react';

import { useLatest } from './hooks.ts';
import { composing } from './keys.ts';

/** What presses the button from the field. */
export const SENDS = '⌘↵';
const SHOWN_MS = 2400;

/** Words on a second line: whoever wrote them knows what Enter does. */
const hasLines = (text: string) => /\n\s*\S/u.test(text.trimStart());

/**
 * `onKeyDown` goes on the field, or on what holds it. ⌘↵ sends. A bare Enter
 * was perhaps meant to, so `asKeys` is true for a moment after it: the button
 * that is given it stands there as its keys.
 */
export function useSends(send: () => void): { onKeyDown: (event: React.KeyboardEvent) => void; asKeys: boolean } {
  const [asKeys, setAsKeys] = React.useState(false);
  React.useEffect(() => {
    if (!asKeys) return undefined;
    const hide = () => setAsKeys(false);
    let timer = window.setTimeout(hide, SHOWN_MS);
    // Whoever holds the first of the two still looks for the other.
    const look = (event: KeyboardEvent) => {
      const held = event.metaKey || event.ctrlKey;
      if (!held && !/^(?:Meta|Control|Enter)$/u.test(event.key)) return;
      window.clearTimeout(timer);
      if (!held) timer = window.setTimeout(hide, SHOWN_MS);
    };
    document.addEventListener('keydown', look, true);
    document.addEventListener('keyup', look, true);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', look, true);
      document.removeEventListener('keyup', look, true);
      window.removeEventListener('blur', hide);
    };
  }, [asKeys]);
  const onKeyDown = useLatest((event: React.KeyboardEvent) => {
    const field = event.target;
    if (event.key !== 'Enter' || event.defaultPrevented || composing(event) || !(field instanceof HTMLTextAreaElement)) return;
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      setAsKeys(false);
      send();
    } else if (!event.shiftKey && !event.altKey && !field.readOnly && field.value.trim() && !hasLines(field.value) && !matchMedia('(pointer: coarse)').matches) setAsKeys(true);
  });
  return { onKeyDown, asKeys };
}
