// One of a few, all of them in sight: a track with a thumb that goes to the
// one that was chosen. On its own, so that any page can use it.

import * as React from 'react';

export function Segments<Id extends string>({ label, value, options, onChange, className = '' }: {
  label: string;
  /** None is chosen when it is something in between. */
  value: Id | null;
  options: readonly (readonly [Id, string])[];
  onChange: (id: Id) => void;
  className?: string;
}) {
  const at = options.findIndex(([id]) => id === value);
  // Where it was last, so that it fades in its place and not from the start.
  const last = React.useRef(Math.max(0, at));
  if (at >= 0) last.current = at;
  return (
    <div
      className={`segments ${className}`}
      role="group"
      aria-label={label}
      data-none={at < 0 || undefined}
      style={{ '--of': options.length, '--at': last.current } as React.CSSProperties}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const all = [...event.currentTarget.querySelectorAll('button')];
        all[(all.indexOf(event.target as HTMLButtonElement) + step + all.length) % all.length]?.focus();
      }}
    >
      {options.map(([id, name]) => <button key={id} type="button" data-id={id} aria-pressed={value === id} onClick={() => onChange(id)}><span>{name}</span></button>)}
    </div>
  );
}
