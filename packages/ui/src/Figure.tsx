import * as React from 'react';

import { composing } from './keys.ts';

const plain = (value: number) => String(Math.round(value * 100) / 100);

/** What people type for a number: a minus sign, wide digits, the unit behind it, a comma between thousands or where others have a point. Null: none. */
export function figureIn(typed: string, unit = ''): number | null {
  const said = typed.normalize('NFKC').replace(unit.normalize('NFKC'), '').replaceAll('−', '-').replace(/\s/gu, '');
  const bare = /^[-+]?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?$/u.test(said) ? said.replaceAll(',', '') : said.replace(',', '.');
  const value = Number(bare);
  // Letters are no number, and an empty field is not nought.
  return bare && Number.isFinite(value) ? value : null;
}

/**
 * A number with its name over it. It is taken once somebody is done: with Enter, or on the way out.
 * Escape leaves what was there, and the arrows go a step at a time.
 */
export function Figure({ label, value, least, most, step = 1, unit = '', onChange }: { label: string; value: number | null; least: number; most: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  const [typed, setTyped] = React.useState<string | null>(null);
  const take = (next: number) => {
    const held = Math.max(least, Math.min(most, Math.round(next * 1e6) / 1e6));
    if (held !== value) onChange(held);
  };
  const end = () => {
    const said = figureIn(typed ?? '', unit);
    setTyped(null);
    if (said !== null) take(said);
  };
  return (
    <label className="labelled">
      <span>{label}</span>
      <input
        className="field" role="spinbutton" inputMode="decimal" autoComplete="off"
        aria-valuenow={value ?? undefined} aria-valuetext={value === null || !unit ? undefined : `${plain(value)}${unit}`} aria-valuemin={least} aria-valuemax={most}
        value={typed ?? (value === null ? '' : `${plain(value)}${unit}`)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={end}
        onKeyDown={(event) => {
          if (composing(event)) return;
          const way = { ArrowUp: 1, ArrowDown: -1 }[event.key];
          if (way) { event.preventDefault(); setTyped(null); take((figureIn(typed ?? '', unit) ?? value ?? 0) + way * step * (event.shiftKey ? 10 : 1)); return; }
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          const field = event.currentTarget;
          // Written before it is left, as leaving takes what stands there.
          if (event.key === 'Escape') { setTyped(null); requestAnimationFrame(() => field.blur()); } else field.blur();
        }}
      />
    </label>
  );
}
