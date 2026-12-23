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
let warmUntil = 0;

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

/** Hangs the words on an element for as long as the pointer rests there. */
export function useTip(label: string | undefined, shortcut?: string) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const timer = React.useRef(0);
  const hide = () => {
    window.clearTimeout(timer.current);
    if (anchor) warmUntil = Date.now() + TIP_WARM_MS;
    setAnchor(null);
  };
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  const props = label ? {
    onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== 'mouse') return;
      const element = event.currentTarget;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAnchor(element), Date.now() < warmUntil ? 0 : TIP_AFTER_MS);
    },
    onPointerLeave: hide,
    onPointerDown: hide,
  } : {};
  return { props, tip: anchor && label ? <Tip anchor={anchor} label={label} shortcut={shortcut} /> : null };
}

function Tip({ anchor, label, shortcut }: { anchor: HTMLElement; label: string; shortcut?: string }) {
  const tip = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const element = tip.current!;
    // Above what opened under it, when something did.
    const isOpen = anchor.getAttribute('aria-expanded') === 'true';
    void computePosition(anchor, element, { placement: isOpen ? 'top' : 'bottom', strategy: 'fixed', middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })] })
      .then(({ x, y }) => { element.style.translate = `${Math.round(x)}px ${Math.round(y)}px`; element.dataset.placed = ''; });
  }, [anchor]);
  return createPortal(<div ref={tip} className="tip" role="tooltip">{label}{shortcut && <Keys of={shortcut} />}</div>, homeOf(anchor));
}
