import * as React from 'react';

import { still } from './hooks.ts';

/** Something that opens downwards in its place and closes the same way, with what was last in it. */
export function Unfold({ open, className, children }: { open: boolean; className?: string; children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [here, setHere] = React.useState(open);
  const was = React.useRef(open);
  const last = React.useRef(children);
  if (open) last.current = children;
  if (open && !here) setHere(true);
  React.useLayoutEffect(() => {
    const element = box.current;
    if (was.current === open || !element) return;
    was.current = open;
    if (still()) { if (!open) setHere(false); return; }
    // From wherever it was when it is turned around half way.
    const running = element.getAnimations().length > 0;
    const from = running ? element.offsetHeight : open ? 0 : element.scrollHeight;
    const faint = running ? getComputedStyle(element).opacity : open ? '0' : '1';
    element.getAnimations().forEach((animation) => animation.cancel());
    const to = open ? element.scrollHeight : 0;
    const moving = element.animate(
      [{ height: `${from}px`, opacity: faint, overflow: 'clip' }, { height: `${to}px`, opacity: open ? 1 : 0, overflow: 'clip' }],
      { duration: open ? 200 : 150, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)', fill: open ? 'none' : 'forwards' },
    );
    if (!open) moving.onfinish = () => setHere(false);
  }, [open]);
  return here ? <div ref={box} className={className} inert={!open}>{last.current}</div> : null;
}
