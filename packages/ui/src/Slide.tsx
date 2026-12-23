import type * as React from 'react';

/** A number, by how far along the line it is. */
export function Slide({ label, value, least, most, step, onChange }: { label: string; value: number; least: number; most: number; step: number; onChange: (value: number) => void }) {
  return (
    <>
      <input
        type="range"
        className="slider"
        aria-label={label}
        min={least}
        max={most}
        step={step}
        value={value}
        style={{ '--part': `${(value - least) / (most - least) * 100}%` } as React.CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="slider-now">{value}</span>
    </>
  );
}
