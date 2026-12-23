// A bar of glass that floats over the foot of a page: a few places, and beside
// them the one thing that is made most. It knows nothing of the app.
//
// Safari bends no light behind an element (`backdrop-filter: url()` is dropped
// there without a word), so it is blur, colour and a lit rim.

import * as React from 'react';

import { Icon, type IconName } from '#ui/icons.tsx';

export interface GlassTab { id: string; label: string; icon: IconName; run: () => void }

/** Until then it is a tap. */
const SLACK_PX = 6;
/** So far down it steps back, and so far up again it returns. */
const DOWN_PX = 28;
const UP_PX = 14;

/** Whether whoever reads goes on down. */
function useReading(key: unknown): [boolean, (small: boolean) => void] {
  const [small, setSmall] = React.useState(false);
  React.useEffect(() => {
    setSmall(false);
    let last: { of: EventTarget; at: number } | null = null;
    let way = 0;
    // The page also moves by itself: back to where it was, and out of the way of the keyboard.
    let moved = false;
    const touch = (event: Event) => { moved = event.type === 'touchmove'; };
    const look = (event: Event) => {
      const box = event.target instanceof Element ? event.target : document.documentElement;
      if (box !== document.documentElement && !box.closest('.side')) return;
      // Safari lets a page be pulled past its ends.
      const at = Math.min(Math.max(0, box.scrollTop), box.scrollHeight - box.clientHeight);
      const by = moved && last?.of === box ? at - last.at : 0;
      last = { of: box, at };
      way = Math.sign(by) === Math.sign(way) ? way + by : by;
      if (at < DOWN_PX || way < -UP_PX) setSmall(false);
      else if (way > DOWN_PX) setSmall(true);
    };
    document.addEventListener('scroll', look, { capture: true, passive: true });
    document.addEventListener('touchstart', touch, { passive: true });
    document.addEventListener('touchmove', touch, { passive: true });
    return () => {
      document.removeEventListener('scroll', look, { capture: true });
      document.removeEventListener('touchstart', touch);
      document.removeEventListener('touchmove', touch);
    };
  }, [key]);
  return [small, setSmall];
}

export function GlassBar({ label, tabs, current, page, away, action }: {
  label: string;
  tabs: GlassTab[];
  current: string;
  /** It is whole again on another one. */
  page: unknown;
  away?: boolean;
  action?: { label: string; icon: IconName; run: () => void };
}) {
  const [small, setSmall] = useReading(page);
  const row = React.useRef<HTMLDivElement>(null);
  const lens = React.useRef<HTMLElement>(null);
  const drag = React.useRef<{ from: number; on: boolean } | null>(null);
  const [held, setHeld] = React.useState<number | null>(null);
  const at = Math.max(0, tabs.findIndex(({ id }) => id === current));

  // It runs like a drop: long on its way, and round again where it stops.
  const was = React.useRef(at);
  React.useEffect(() => {
    const far = Math.abs(was.current - at);
    was.current = at;
    if (far && !matchMedia('(prefers-reduced-motion: reduce)').matches) lens.current?.animate([{ scale: '1' }, { scale: `${1.1 + 0.08 * far} 0.88`, offset: 0.35 }, { scale: '0.98 1.03', offset: 0.75 }, { scale: '1' }], { duration: 460, easing: 'ease-out' });
  }, [at]);

  const under = (x: number): number => {
    const box = row.current!.getBoundingClientRect();
    return Math.min(tabs.length - 1, Math.max(0, ((x - box.left) / box.width) * tabs.length - 0.5));
  };
  const end = (event: React.PointerEvent, take: boolean) => {
    const dragged = drag.current?.on;
    drag.current = null;
    if (!dragged) return;
    setHeld(null);
    if (take) tabs[Math.round(under(event.clientX))]!.run();
  };

  return (
    <div className="glass-bar" data-away={away || undefined} data-small={small || undefined} inert={away} style={{ '--n': tabs.length, '--at': held ?? at } as React.CSSProperties}>
      <nav className="glass glass-tabs" aria-label={label} data-held={held !== null || undefined}>
        <div
          ref={row}
          className="glass-row"
          onPointerDown={(event) => { if (!small && event.isPrimary) drag.current = { from: event.clientX, on: false }; }}
          onPointerMove={(event) => {
            const now = drag.current;
            if (!now || (!now.on && Math.abs(event.clientX - now.from) < SLACK_PX)) return;
            if (!now.on) { now.on = true; row.current!.setPointerCapture(event.pointerId); }
            setHeld(under(event.clientX));
          }}
          onPointerUp={(event) => end(event, true)}
          onPointerCancel={(event) => end(event, false)}
        >
          <i ref={lens} className="glass-lens" aria-hidden="true" />
          {tabs.map(({ id, label: name, icon, run }, place) => (
            <button key={id} type="button" className="glass-tab" aria-current={id === current ? 'page' : undefined} data-lit={place === Math.round(held ?? at) || undefined} tabIndex={small && id !== current ? -1 : undefined} onClick={() => { if (small) setSmall(false); else run(); }}>
              <Icon name={icon} />
              <span>{name}</span>
            </button>
          ))}
        </div>
      </nav>
      {action && <button type="button" className="glass glass-make" aria-label={action.label} onClick={action.run}><Icon name={action.icon} /></button>}
    </div>
  );
}
