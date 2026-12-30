// The sidebar that was put away comes out over the page while the mouse is on
// the button that opens it, and stays for as long as something is done in it.

import * as React from 'react';

import { moved, useLatest } from '#ui/hooks.ts';
import { isOver } from './shortcuts.ts';

/** Whoever only comes across the button does not mean it. */
const OUT_AFTER_MS = 150;
/** Whoever slips off it for a moment is not done with it. */
const IN_AFTER_MS = 300;

/** Where the pointer keeps it out: on it, on its button, and in what opened from it. */
const HERE = '.side, .side-switch, .hang, dialog';
/** What in it keeps it out wherever the pointer is: a menu that hangs there, and a field somebody writes in. */
const HOLDS = '[data-opened], [aria-haspopup][aria-expanded="true"], dialog[open], input:focus';

/** What goes on the button. */
export type Peeks = Required<Pick<React.DOMAttributes<HTMLElement>, 'onPointerMove' | 'onPointerLeave' | 'onPointerDown'>>;

/** Whether it is out, and what brings it out. `away`: it is put away, and there is a button for it. */
export function usePeek(away: boolean, app: React.RefObject<HTMLElement | null>): [peek: boolean, peeks: Peeks] {
  const [peek, setPeek] = React.useState(false);
  const timer = React.useRef(0);
  const isAway = useLatest(() => away);
  const peeks = React.useMemo<Peeks>(() => {
    let met: HTMLElement | null = null;
    return {
      // Not on entering: the button also comes to stand under a pointer that rests, once the sidebar is put away with the keys.
      onPointerMove: (event) => {
        if (event.pointerType !== 'mouse' || event.buttons || met === event.currentTarget || !moved(event)) return;
        met = event.currentTarget;
        // Whoever has just put it away with this button is still on it, and has to come anew.
        if (isAway()) timer.current = window.setTimeout(() => setPeek(true), OUT_AFTER_MS);
      },
      onPointerLeave: () => { met = null; window.clearTimeout(timer.current); },
      onPointerDown: () => window.clearTimeout(timer.current),
    };
  }, []);

  React.useEffect(() => {
    if (!away) return;
    return () => {
      window.clearTimeout(timer.current);
      // Opened for good, it stays where it is until the page has made room for it.
      void Promise.allSettled(app.current?.getAnimations().map(({ finished }) => finished) ?? []).then(() => setPeek(false));
    };
  }, [away]);

  React.useEffect(() => {
    if (!peek || !away) return;
    const side = app.current!.querySelector('.side')!;
    let [at, going]: [Element | null, number] = [app.current!.querySelector('.side-switch'), 0];
    const stays = () => Boolean(at?.closest(HERE) ?? side.querySelector(HOLDS));
    const look = () => {
      if (stays()) { window.clearTimeout(going); going = 0; }
      else going ||= window.setTimeout(() => { going = 0; if (!stays()) setPeek(false); }, IN_AFTER_MS);
    };
    // What is carried out of it is still held.
    const follow = (event: PointerEvent) => { if (!event.buttons) { at = event.target as Element; look(); } };
    const leave = () => { at = null; look(); };
    const escape = (event: KeyboardEvent) => {
      // What is open over it goes first, and so does what is written in a field of it.
      if (event.key !== 'Escape' || event.isComposing || isOver() || (side.contains(event.target as Node) && (event.target as HTMLInputElement).value)) return;
      event.preventDefault();
      event.stopPropagation();
      if (side.contains(document.activeElement)) app.current!.querySelector<HTMLElement>('.side-switch > button')?.focus();
      setPeek(false);
    };
    const listening = new AbortController();
    const { signal } = listening;
    for (const name of ['pointermove', 'pointerover'] as const) document.addEventListener(name, follow, { signal, passive: true });
    for (const name of ['focusin', 'focusout'] as const) document.addEventListener(name, look, { signal });
    document.documentElement.addEventListener('pointerleave', leave, { signal });
    document.addEventListener('keydown', escape, { signal, capture: true });
    return () => { window.clearTimeout(going); listening.abort(); };
  }, [peek, away]);
  return [peek, peeks];
}
