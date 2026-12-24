// A panel hung on something: on a desk beside it, on a phone from below.

import { autoUpdate, computePosition, flip, offset, shift, size, type Placement } from '@floating-ui/dom';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { homeOf, type Spot } from './home.ts';
import { still, useLatest } from './hooks.ts';
import { composing } from './keys.ts';
import { isNarrow, isSheet, swallowTap, useSheet } from './sheet.ts';
import { sprung } from './spring.ts';

/** What stood there fades away after it is gone, so that nothing waits for it. */
export function fadeOut(element: HTMLElement): void {
  // A finger has taken it out of sight already.
  if (still() || !element.isConnected || element.hasAttribute('data-gone')) return;
  const shade = element.cloneNode(true) as HTMLElement;
  const scrolled = element.querySelectorAll('*');
  shade.classList.add('leaving');
  shade.inert = true;
  for (const attribute of ['id', 'role', 'aria-label']) shade.removeAttribute(attribute);
  shade.querySelectorAll('[id]').forEach((inside) => inside.removeAttribute('id'));
  document.body.append(shade);
  shade.scrollTop = element.scrollTop;
  const down = [...scrolled].flatMap(({ scrollTop }, index) => (scrollTop ? [[index, scrollTop] as const] : []));
  if (down.length) { const inside = shade.querySelectorAll('*'); for (const [index, to] of down) inside[index]!.scrollTop = to; }
  if (shade.matches('.shade')) {
    void shade.animate({ opacity: 0 }, { duration: 200, fill: 'forwards' }).finished.finally(() => shade.remove());
    return;
  }
  // What came up from below goes back there.
  const high = shade.matches('.hang-way') ? parseFloat(shade.style.getPropertyValue('--sheet-high')) : isNarrow() && shade.matches('.dock') ? shade.offsetHeight : 0;
  const [frames, how] = high ? sprung((left) => ({ translate: `0 ${high * (1 - left)}px` }), { response: 0.3 }) : [{ opacity: 0, scale: 0.98 }, { duration: 90, easing: 'ease-out' }];
  void shade.animate(frames, { ...how, fill: 'forwards' }).finished.finally(() => shade.remove());
}

/** Whether Tab would lead out of this panel. */
const edgeOf = (panel: HTMLElement, back: boolean) => {
  const at = document.activeElement;
  const all = [...panel.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]')]
    .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
  return back ? at === panel || at === all[0] : !all.length || at === all.at(-1);
};

/** What each panel hangs on. */
const hungOn = new WeakMap<Element, HTMLElement>();

/**
 * What Safari on a phone takes the colour of its bars from: what is fixed at the top and at the bottom, but for
 * what is seen through, as anything that darkens the page. So these carry the darkened colour, and draw nothing.
 */
export const Tint = () => <><i className="tint" aria-hidden="true" /><i className="tint tint-low" aria-hidden="true" /></>;

/** On a phone, what darkens the page under a sheet. It stands right before the box the sheet lies in. */
export function Shade() {
  const shade = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => { const element = shade.current!; return () => { if (element.getClientRects().length) fadeOut(element); }; }, []);
  return <div ref={shade} className="shade"><Tint /></div>;
}

/** A panel hung on something. Closes on a click elsewhere, on Escape and when focus leaves. */
export function Hang({ anchor, onClose, placement = 'bottom-start', gap = 6, className = '', children, label }: {
  anchor: HTMLElement | Spot | null;
  onClose: () => void;
  placement?: Placement;
  gap?: number;
  className?: string;
  children: React.ReactNode;
  label: string;
}) {
  const panel = React.useRef<HTMLDivElement>(null);
  const close = useLatest(onClose);
  const way = React.useRef<HTMLDivElement>(null);
  useSheet(way, close);
  React.useLayoutEffect(() => {
    const [element, box] = [panel.current!, way.current!];
    return () => fadeOut(isSheet() ? box : element);
  }, []);
  React.useLayoutEffect(() => {
    const element = panel.current;
    if (!element || !anchor) return;
    // There it comes from below, whatever it belongs to.
    if (isSheet()) { element.dataset.side = 'bottom'; element.dataset.placed = ''; return; }
    const at = anchor instanceof HTMLElement ? anchor : { getBoundingClientRect: () => new DOMRect(anchor.x, anchor.y, 0, 0) };
    return autoUpdate(at, element, () => {
      void computePosition(at, element, {
        placement,
        strategy: 'fixed',
        middleware: [offset(gap), flip({ padding: 12 }), shift({ padding: 8 }), size({
          padding: 12,
          apply: ({ availableHeight }) => element.style.setProperty('--room', `${Math.floor(availableHeight)}px`),
        })],
      }).then(({ x, y, placement: side }) => {
        element.style.left = `${Math.round(x)}px`;
        element.style.top = `${Math.round(y)}px`;
        element.dataset.side = side;
        element.dataset.placed = '';
      });
    });
  }, [anchor, placement, gap]);
  // What was pressed to open it may be gone, as a row of a menu is. Escape has to be heard all the same.
  // Whoever opened it with a key goes on with Tab in here, though it stands at the end of the page.
  React.useEffect(() => {
    const at = document.activeElement;
    if (at === document.body || (at === anchor && at?.matches(':focus-visible'))) panel.current?.focus({ preventScroll: true });
  }, []);
  // A button that goes once it is pressed takes the focus with it, and nothing in here hears a key then.
  React.useEffect(() => {
    const adrift = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.activeElement !== document.body || [...document.querySelectorAll('.hang')].at(-1) !== panel.current) return;
      event.preventDefault();
      close();
      if (anchor instanceof HTMLElement) anchor.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', adrift);
    return () => document.removeEventListener('keydown', adrift);
  }, [anchor, close]);
  // And comes back to where they were, unless what they chose has taken them elsewhere. A hand on the mouse wants no ring there.
  React.useLayoutEffect(() => {
    if (!(anchor instanceof HTMLElement) || !anchor.matches(':focus-visible')) return;
    const element = panel.current!;
    return () => { if (element.contains(document.activeElement)) anchor.focus({ preventScroll: true }); };
  }, [anchor]);
  React.useLayoutEffect(() => { if (anchor instanceof HTMLElement) hungOn.set(panel.current!, anchor); }, [anchor]);
  React.useEffect(() => {
    const outside = (event: PointerEvent) => {
      // A menu that hangs on something in here is a part of it.
      for (let at: Element | null | undefined = event.target as Element; at; at = hungOn.get(at.closest('.hang')!)) {
        if (panel.current?.contains(at) || (anchor instanceof HTMLElement && anchor.contains(at))) return;
      }
      if (isNarrow() && event.pointerType !== 'mouse') swallowTap();
      close();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [anchor, close]);
  return createPortal(<>
    <Shade />
    <div ref={way} className="hang-way"><div
      ref={panel}
      className={`hang ${className}`}
      tabIndex={-1}
      role="dialog"
      aria-label={label}
      onKeyDown={(event) => {
        if (composing(event)) return;
        if (event.key === 'Tab' && anchor instanceof HTMLElement && edgeOf(panel.current!, event.shiftKey)) {
          // The way out leads on from what it hangs on. Forward is the browser's own step from there.
          event.stopPropagation();
          if (event.shiftKey) event.preventDefault();
          anchor.focus();
          close();
        }
        if (event.key !== 'Escape') return;
        // The dialog it was opened in stays.
        event.preventDefault();
        event.stopPropagation();
        close();
        if (anchor instanceof HTMLElement) anchor.focus();
      }}
    >
      {children}
    </div></div></>,
    homeOf(anchor),
  );
}

/** A button and what it opens. */
export function Pop({ button, children, label, placement, className, open: held, onOpen }: {
  button: (props: { ref: React.RefCallback<HTMLElement>; onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'dialog' }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  label: string;
  placement?: Placement;
  className?: string;
  open?: boolean;
  onOpen?: (open: boolean) => void;
}) {
  const [own, setOwn] = React.useState(false);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const open = held ?? own;
  const set = (next: boolean) => { setOwn(next); onOpen?.(next); };
  return (
    <>
      {button({ ref: setAnchor, onClick: () => set(!open), 'aria-expanded': open, 'aria-haspopup': 'dialog' })}
      {open && anchor && <Hang anchor={anchor} label={label} placement={placement} className={className} onClose={() => set(false)}>{children(() => set(false))}</Hang>}
    </>
  );
}
