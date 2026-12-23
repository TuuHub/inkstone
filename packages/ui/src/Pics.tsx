import type * as React from 'react';

/** Some to choose from by how they look, `inRow` beside each other. */
export function Pics({ label, inRow, tall, children }: { label: string; inRow: number; tall?: number; children: React.ReactNode }) {
  return <div className="pics" role="group" aria-label={label} data-name={label} style={{ '--in-row': inRow, ...(tall ? { '--pic': `${tall}px` } : {}) } as React.CSSProperties}>{children}</div>;
}
export const Pic = ({ name, on, onPick, children, ...rest }: { name: string; on?: boolean; onPick: () => void; children: React.ReactNode } & Omit<React.ComponentProps<'button'>, 'name'>) => (
  <button type="button" className="pic" aria-pressed={on} onClick={onPick} {...rest}><span aria-hidden="true">{children}</span><em>{name}</em></button>
);
