// The looks pages can have, each as a small page of it.

import type * as React from 'react';

import { LOOKS, type Look } from '#core/shared/sheet.ts';
import { t } from '#core/shared/words.ts';

export const LOOK_NAMES: Record<Look, string> = { plain: t('Plain@look'), academic: t('Academic@look'), worksheet: t('Worksheet@look'), book: t('Book@look') };

/** Lines of text: how far down, from where, how long. */
const text = (rows: readonly (readonly [number, number, number])[]) => <path strokeWidth="1.5" opacity="0.4" d={rows.map(([y, x, w]) => `M${x} ${y}h${w}`).join('')} />;
const strong = (rows: readonly (readonly [number, number, number])[], width = 2.4) => <path strokeWidth={width} d={rows.map(([y, x, w]) => `M${x} ${y}h${w}`).join('')} />;
const PAGES: Record<Look, React.ReactElement> = {
  plain: <>
    {strong([[10, 8, 20]], 3.4)}{text([[16, 8, 12], [25, 8, 32], [29, 8, 32], [33, 8, 21], [46, 8, 32], [50, 8, 32], [54, 8, 26]])}{strong([[40.5, 8, 12]])}
  </>,
  academic: <>
    {strong([[10, 14, 20]], 2.8)}{text([[15.5, 18, 12], [24, 12, 28], [28, 8, 32], [32, 8, 24], [43, 12, 28], [47, 8, 32], [51, 8, 32], [55, 8, 18]])}{strong([[38, 8, 13]], 2)}
  </>,
  worksheet: <>
    {strong([[11, 6, 15]], 3.4)}{text([[8, 32, 10], [12, 32, 10], [24, 16, 26], [28, 16, 26], [32, 16, 17], [42, 16, 26], [46, 16, 26], [50, 16, 21]])}{strong([[24, 6, 6], [42, 6, 6]], 2)}<path strokeWidth="1" d="M6 16.5h36" />
  </>,
  book: <>
    <path strokeWidth="2.4" opacity="0.8" d="M15 14h18" /><path strokeWidth="0.8" d="M20.5 20h7" />{text([[30, 14, 23], [34.5, 11, 26], [39, 11, 26], [43.5, 11, 16], [48, 14, 23], [52.5, 11, 20]])}
  </>,
};

export function Looks({ value, onChange }: { value: Look; onChange: (look: Look) => void }) {
  return (
    <div
      className="paper-looks"
      role="group"
      aria-label={t('Look@sheet')}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const all = [...event.currentTarget.querySelectorAll('button')];
        all[(all.indexOf(event.target as HTMLButtonElement) + step + all.length) % all.length]?.focus();
      }}
    >
      {LOOKS.map((look) => (
        <button key={look} type="button" data-id={look} aria-pressed={look === value} onClick={() => onChange(look)}>
          <svg viewBox="0 0 48 64" fill="none" stroke="currentColor" aria-hidden="true">{PAGES[look]}</svg>
          <span>{LOOK_NAMES[look]}</span>
        </button>
      ))}
    </div>
  );
}
