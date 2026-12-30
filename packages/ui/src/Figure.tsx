import * as React from 'react';

const plain = (value: number) => String(Math.round(value * 100) / 100);

/**
 * A number with its name over it. It is taken once somebody is done: with Enter, or on the way out.
 * Escape leaves what was there, and the arrows go a step at a time.
 */
export function Figure({ label, value, least, most, step = 1, unit = '', onChange }: { label: string; value: number | null; least: number; most: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  const [typed, setTyped] = React.useState<string | null>(null);
  const take = (next: number) => {
    const held = Math.max(least, Math.min(most, Math.round(next * 1e6) / 1e6));
    if (Number.isFinite(held) && held !== value) onChange(held);
  };
  const end = () => {
    // A minus sign as people type it, and a comma where others have a point.
    const said = typed?.replace(unit, '').replace(/[−－]/u, '-').replace(',', '.').trim();
    setTyped(null);
    // Letters are no number, and an empty field is not nought.
    if (said) take(Number(said));
  };
  return (
    <label className="labelled">
      <span>{label}</span>
      <input
        className="field" role="spinbutton" inputMode="decimal" autoComplete="off"
        aria-valuenow={value ?? undefined} aria-valuemin={least} aria-valuemax={most}
        value={typed ?? (value === null ? '' : `${plain(value)}${unit}`)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={end}
        onKeyDown={(event) => {
          const way = { ArrowUp: 1, ArrowDown: -1 }[event.key];
          if (way) { event.preventDefault(); setTyped(null); const from = Number.parseFloat(typed ?? ''); take((Number.isFinite(from) ? from : value ?? 0) + way * step * (event.shiftKey ? 10 : 1)); return; }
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
