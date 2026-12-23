// The edge of a side panel, for dragging it wider or away.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { told } from '../screen.ts';
import { useLatest } from './ui.tsx';

export interface Width { start: number; least: number; most: number }

/** A width chosen on this screen, remembered on it, and set as a variable on the root. */
export function useWidth(name: string, { start, least, most }: Width): [number, (width: number, done?: boolean) => void] {
  const fit = (width: number) => Math.round(Math.min(most, Math.max(least, width)));
  const [width, setWidth] = React.useState(() => fit(Number(localStorage.getItem(`width:${name}`)) || start));
  React.useLayoutEffect(() => { document.documentElement.style.setProperty(`--${name}`, `${width}px`); }, [name, width]);
  return [width, (next, done = false) => {
    const fitted = fit(next);
    setWidth(fitted);
    if (!done) return;
    localStorage.setItem(`width:${name}`, String(fitted));
    told(`width:${name}`, String(fitted));
  }];
}

/** Drag it, or move it with the arrows; twice on it is the first width again. */
export function Edge({ side, width, limits, onWidth, onAway }: {
  /** Which side of the page the panel is on. */
  side: 'left' | 'right';
  width: number;
  limits: Width;
  onWidth: (width: number, done?: boolean) => void;
  /** Dragged well past its least width: it is not wanted. */
  onAway: () => void;
}) {
  const away = useLatest(onAway);
  const [from, setFrom] = React.useState<{ x: number; width: number } | null>(null);
  const at = (event: React.PointerEvent) => from!.width + (event.clientX - from!.x) * (side === 'left' ? 1 : -1);
  React.useEffect(() => {
    document.documentElement.toggleAttribute('data-sizing', from !== null);
    return () => document.documentElement.removeAttribute('data-sizing');
  }, [from]);
  return (
    <div
      className="edge"
      data-side={side}
      role="separator"
      aria-orientation="vertical"
      aria-label={t('Width')}
      aria-valuenow={width}
      aria-valuemin={limits.least}
      aria-valuemax={limits.most}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setFrom({ x: event.clientX, width });
      }}
      onPointerMove={(event) => { if (from) onWidth(at(event)); }}
      onPointerUp={(event) => {
        if (!from) return;
        const wanted = at(event);
        setFrom(null);
        if (wanted < limits.least - 60) { onWidth(from.width, true); away(); } else onWidth(wanted, true);
      }}
      onPointerCancel={() => setFrom(null)}
      onDoubleClick={() => onWidth(limits.start, true)}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0;
        if (!step) return;
        event.preventDefault();
        onWidth(width + step * (side === 'left' ? 1 : -1), true);
      }}
    />
  );
}
