// Any colour at all: a field for how much of it and how light, a band for the
// hue, and its number to type or paste. On its own, so that any page can use it.

import * as React from 'react';

import { readHex, toHex, toHsv, type Hsv } from '#core/shared/colour.ts';
import { t } from '#core/shared/words.ts';
import { Button, composing } from './ui.tsx';

const within = (n: number, most = 1) => Math.min(most, Math.max(0, n));

/** Follows the pointer from where it goes down until it lets go, wherever it is by then. */
const dragged = (move: (x: number, y: number) => void) => {
  const at = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    move(within((event.clientX - box.left) / box.width), within((event.clientY - box.top) / box.height));
  };
  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => { if (event.button) return; event.currentTarget.setPointerCapture(event.pointerId); at(event); },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) at(event); },
  };
};

interface Dropper { open: () => Promise<{ sRGBHex: string }> }
const EyeDropper = (window as { EyeDropper?: new () => Dropper }).EyeDropper;

/** `value` and what comes out are `#rrggbb`. */
export function Colour({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  // Grey has no hue and black has nothing at all: kept here, they come back when it is a colour again.
  const [own, setOwn] = React.useState<Hsv>(() => toHsv(value));
  const [typed, setTyped] = React.useState<string | null>(null);
  const now = toHex(own) === value ? own : toHsv(value);
  const set = (next: Partial<Hsv>) => {
    const whole = { ...now, ...next };
    setOwn(whole);
    setTyped(null);
    onChange(toHex(whole));
  };
  const pure = toHex({ h: now.h, s: 1, v: 1 });
  const arrows = (event: React.KeyboardEvent, go: (x: number, y: number) => void) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (!step) return;
    event.preventDefault();
    const by = event.shiftKey ? 10 : 1;
    go(step[0]! * by, step[1]! * by);
  };
  return (
    <div className="colour">
      <div
        className="colour-field"
        role="slider"
        tabIndex={0}
        aria-label={t('Shade')}
        aria-valuenow={Math.round(now.s * 100)}
        aria-valuetext={t('Saturation {s}, brightness {v}', { s: Math.round(now.s * 100), v: Math.round(now.v * 100) })}
        style={{ '--pure': pure } as React.CSSProperties}
        {...dragged((x, y) => set({ s: x, v: 1 - y }))}
        onKeyDown={(event) => arrows(event, (x, y) => set({ s: within(now.s + x / 100), v: within(now.v + y / 100) }))}
      >
        <i style={{ left: `${now.s * 100}%`, top: `${(1 - now.v) * 100}%`, background: value }} />
      </div>
      <div
        className="colour-hue"
        role="slider"
        tabIndex={0}
        aria-label={t('Hue')}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(now.h)}
        {...dragged((x) => set({ h: Math.min(359, x * 360) }))}
        onKeyDown={(event) => arrows(event, (x, y) => set({ h: (now.h + x + y + 360) % 360 }))}
      >
        <i style={{ left: `${(now.h / 359) * 100}%`, background: pure }} />
      </div>
      <div className="colour-foot">
        <span className="colour-now" style={{ background: value }} />
        <input
          aria-label={t('Hex')}
          value={typed ?? value.toUpperCase()}
          maxLength={9}
          spellCheck={false}
          autoComplete="off" data-1p-ignore=""
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            setTyped(event.target.value);
            const hex = readHex(event.target.value);
            // Three figures may be the first half of six.
            if (hex && event.target.value.replace('#', '').trim().length === 6) { setOwn(toHsv(hex)); onChange(hex); }
          }}
          onBlur={() => { const hex = typed && readHex(typed); setTyped(null); if (hex && hex !== value) { setOwn(toHsv(hex)); onChange(hex); } }}
          onKeyDown={(event) => { if (event.key === 'Enter' && !composing(event)) event.currentTarget.blur(); }}
        />
        {EyeDropper && <Button icon="dropper" label={t('Pick from the screen')} onClick={() => void new EyeDropper().open().then(({ sRGBHex }) => { const hex = readHex(sRGBHex); if (hex) { setOwn(toHsv(hex)); setTyped(null); onChange(hex); } }, () => {})} />}
      </div>
    </div>
  );
}
