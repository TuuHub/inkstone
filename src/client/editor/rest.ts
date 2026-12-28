// What is said of something in a text while the pointer rests on it, and as long
// as the pointer is on what is said.

import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import * as React from 'react';

import { useLatest } from '../ui/ui.tsx';

const AFTER_MS = 400;
/** As long as the way over to it may take. */
const LEAVE_MS = 160;

export interface Rest<T> {
  /** The text it is about. */
  text: HTMLElement;
  /** What of it is meant, of what the pointer is on. */
  on: (target: Element) => HTMLElement | null;
  /** What to keep of that, once the pointer has rested there. Null for nothing to be said after all. */
  keep: (element: HTMLElement, y: number) => T | null;
  /** Where to put what is said. */
  beside: (kept: T) => DOMRect;
}

export function useRest<T>({ text, on, keep, beside }: Rest<T>): { kept: T | null; show: (kept: T | null) => void; box: React.RefObject<HTMLDivElement | null> } {
  const [kept, show] = React.useState<T | null>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const meant = useLatest(on);
  const keeps = useLatest(keep);
  const place = useLatest(beside);

  React.useEffect(() => {
    let timer = 0;
    let now: Element | null = null;
    const later = (then: () => void, ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(then, ms); };
    const close = () => { window.clearTimeout(timer); now = null; show(null); };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const target = event.target instanceof Element ? event.target : null;
      if (target && box.current?.contains(target)) { window.clearTimeout(timer); now = box.current; return; }
      const next = target && text.contains(target) ? meant(target) : null;
      if (next === now) return;
      now = next;
      if (!next || event.buttons) { later(() => show(null), LEAVE_MS); return; }
      const y = event.clientY;
      later(() => { if (next.isConnected) show(keeps(next, y)); }, box.current ? LEAVE_MS : AFTER_MS);
    };
    const elsewhere = (event: Event) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener('pointerover', over);
    document.documentElement.addEventListener('pointerleave', close);
    document.addEventListener('pointerdown', elsewhere, true);
    document.addEventListener('keydown', close, true);
    document.addEventListener('scroll', elsewhere, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.documentElement.removeEventListener('pointerleave', close);
      document.removeEventListener('pointerdown', elsewhere, true);
      document.removeEventListener('keydown', close, true);
      document.removeEventListener('scroll', elsewhere, { capture: true });
    };
  }, [text, meant, keeps]);

  React.useLayoutEffect(() => {
    const element = box.current;
    if (kept === null || !element) return;
    void computePosition({ getBoundingClientRect: () => place(kept) }, element, { placement: 'bottom-start', strategy: 'fixed', middleware: [offset(6), flip({ padding: 12 }), shift({ padding: 8 })] })
      .then(({ x, y, placement }) => { element.style.left = `${Math.round(x)}px`; element.style.top = `${Math.round(y)}px`; element.dataset.side = placement; element.dataset.placed = ''; });
  }, [kept, place]);

  return { kept, show, box };
}
