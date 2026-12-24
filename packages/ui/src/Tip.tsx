// What an icon does, said beside it, and the keys for it.

import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { homeOf } from './home.ts';
import { keys } from './keys.ts';
import { words } from './words.ts';

const TIP_AFTER_MS = 500;
/** Just after one was read, the next one along needs no waiting. */
const TIP_WARM_MS = 400;

/** All as high and as wide as each other, in a box of 24: they stand in one line and are seen as one set. */
const SIGNS: Record<string, string> = {
  '⌘': 'M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3',
  '⇧': 'M8 20.500v-8H3.500L12 3.500l8.500 9H16v8Z',
  '⌥': 'M3 5h5.500l7 14H21M14 5h7',
  '↑': 'M12 20.500v-17M4.500 11 12 3.500l7.500 7.500',
  '↓': 'M12 3.500v17M4.500 13l7.500 7.500 7.500-7.500',
  '↵': 'M20.500 4v7a3 3 0 0 1-3 3H3.500M9 8.500 3.500 14 9 19.500',
  '⌫': 'M9 4.500h12v15H9L2.500 12ZM17.500 9l-6 6M11.500 9l6 6',
};
const HELD: Record<string, string> = { '⌘': 'mod', Ctrl: 'mod', '⇧': 'shift', Shift: 'shift', '⌥': 'alt', Alt: 'alt' };
/** The keys of a shortcut, each on its own cap. Signs are drawn, as high as the letters beside them. One that is held down lights up. */
export const Keys = ({ of }: { of: string }) => (
  <span className="caps">
    {of.split(' ').map((step, at) => (
      <React.Fragment key={at}>
        {at > 0 && <span className="caps-then">{words.then}</span>}
        {keys(step).match(/Ctrl|Shift|Alt|Esc|\S/gu)?.map((key, index) => (
          <kbd key={index} data-hold={HELD[key]} data-word={key.length > 1 && !SIGNS[key] ? '' : undefined}>{SIGNS[key] ? <><svg viewBox="0 0 24 24" aria-hidden="true"><path d={SIGNS[key]} /></svg><span className="unseen">{key}</span></> : key}</kbd>
        ))}
      </React.Fragment>
    ))}
  </span>
);

/** The words said beside an element, under it or, with `data-tip-side="left"`, before it, while the pointer rests there. They go on what is pressed itself, disabled or not: `<Over />` draws them. */
export const tip = (label: string | undefined, shortcut?: string): Record<`data-${string}`, string | undefined> => (label ? { 'data-tip': label, 'data-tip-keys': shortcut } : {});
/** The same on a sign that stands for a word, which is read out as well. */
export const signOf = (label: string) => ({ role: 'img', 'aria-label': label, 'data-tip': label }) as const;

interface Meant { anchor: HTMLElement; /** Its own words, which are only said while they do not fit. */ cut: boolean }

const isIn = ({ left, right, top, bottom }: DOMRect, x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;
const isCut = (element: HTMLElement) => element.scrollWidth > element.clientWidth;
/** What the pointer is on that has something to say. The innermost of them. */
function meantAt(event: PointerEvent): Meant | null {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return null;
  // A link that takes a whole row lies over the signs in it.
  const [x, y] = [event.clientX, event.clientY];
  const over = target.closest('[data-over]');
  const under = over && document.elementsFromPoint(x, y).map((element) => element.closest<HTMLElement>('[data-tip]')).find((element) => element && !element.contains(over));
  if (under) return { anchor: under, cut: false };
  const said = target.closest<HTMLElement>('[data-tip]');
  const row = target.closest('a, button, li, [role="option"]');
  const words = target.closest<HTMLElement>('[data-whole]') ?? (row && [...row.children].find((child): child is HTMLElement => child.matches('.row-label')));
  if (words && isCut(words) && !(said && said !== words && words.contains(said)) && (!over || isIn(words.getBoundingClientRect(), x, y))) return { anchor: words, cut: true };
  return said ? { anchor: said, cut: false } : null;
}

/** One for the whole page, so that two are never said at once, and moving from one button to the next is not a new beginning. */
export function Tips() {
  const [shown, setShown] = React.useState<(Meant & { warm: boolean }) | null>(null);
  React.useEffect(() => {
    let [meant, open, timer, warmUntil, from]: [Meant | null, boolean, number, number, EventTarget | null] = [null, false, 0, 0, null];
    const hide = () => {
      window.clearTimeout(timer);
      if (open) warmUntil = Date.now() + TIP_WARM_MS;
      open = false;
      setShown(null);
    };
    const look = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.buttons) return;
      if (event.target === from && !(from as Element).closest?.('[data-over]')) return;
      from = event.target;
      const next = meantAt(event);
      if (next?.anchor === meant?.anchor) return;
      meant = next;
      const warm = open || Date.now() < warmUntil;
      if (!next || !warm) hide();
      if (!next) return;
      const show = () => { if (next.anchor.isConnected) { open = true; setShown({ ...next, warm }); } };
      if (warm) show(); else timer = window.setTimeout(show, TIP_AFTER_MS);
    };
    const leave = () => { hide(); meant = from = null; };
    // Whoever presses, types or scrolls has read enough, and is told again only after having been elsewhere.
    const quiet: [keyof DocumentEventMap, () => void][] = [['pointerdown', hide], ['keydown', hide], ['scroll', hide]];
    document.addEventListener('pointermove', look, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    for (const [name, listener] of quiet) document.addEventListener(name, listener, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointermove', look);
      document.documentElement.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
      for (const [name, listener] of quiet) document.removeEventListener(name, listener, { capture: true });
    };
  }, []);
  // What it is said about can go while the pointer rests on it.
  React.useEffect(() => {
    if (!shown) return;
    const gone = new ResizeObserver(() => { if (!shown.anchor.isConnected) setShown(null); });
    gone.observe(shown.anchor);
    return () => gone.disconnect();
  }, [shown]);
  return shown && <Tip {...shown} />;
}

function Tip({ anchor, cut, warm }: Meant & { warm: boolean }) {
  const element = React.useRef<HTMLDivElement>(null);
  const { tip: said, tipKeys: shortcut, tipSide } = anchor.dataset;
  // In a list it stands beside the row: under it, it would lie over the next one.
  const isRow = cut && anchor.matches('.row-label');
  React.useLayoutEffect(() => {
    const box = element.current!;
    // Above what opened under it, when something did.
    const isOpen = anchor.getAttribute('aria-expanded') === 'true';
    void computePosition(anchor, box, { placement: tipSide === 'left' && !cut ? 'left' : isRow ? 'right' : cut ? 'bottom-start' : isOpen ? 'top' : 'bottom', strategy: 'fixed', middleware: [offset(isRow ? 12 : 6), flip({ padding: 8 }), shift({ padding: 8 })] })
      .then(({ x, y }) => { box.style.translate = `${Math.round(x)}px ${Math.round(y)}px`; box.dataset.placed = ''; });
  }, [anchor, cut, isRow, tipSide]);
  return createPortal(<div ref={element} className="tip" role="tooltip" data-warm={warm || undefined}><span>{cut ? anchor.textContent : said}</span>{!cut && shortcut && <Keys of={shortcut} />}</div>, homeOf(anchor));
}
