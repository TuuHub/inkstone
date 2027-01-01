// Small pieces that several windows have.

import type { CSSProperties, ReactNode } from 'react';

import { Icon, type IconName } from '../../packages/ui/src/icons.tsx';

export { Icon, type IconName };

interface Place { x: number; y: number; w?: number | undefined; h?: number | undefined }

export function At({ x, y, w, h, className = '', style, children }: Place & { className?: string; style?: CSSProperties; children?: ReactNode }) {
  return <div className={`abs ${className}`} style={{ left: x, top: y, width: w, height: h, ...style }}>{children}</div>;
}

/** The ring of the logo (public/icon.svg). */
const RING = 'M16 2a14 14 0 1 0 0 28 14 14 0 0 0 0-28Zm1.2 1.9a9.6 9.6 0 1 1 0 19.2 9.6 9.6 0 0 1 0-19.2Z';

export function Ring({ size, style, colour = 'var(--ink)' }: { size: number; style?: CSSProperties; colour?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" style={style}>
      <path fillRule="evenodd" fill={colour} d={RING} />
    </svg>
  );
}

export const PEOPLE = {
  ada: { name: 'Ada', colour: '#5c5954' },
  moss: { name: 'Moss', colour: '#2279dc' },
  wren: { name: 'Wren', colour: '#d76a12' },
  claude: { name: 'Claude', colour: '#279f50' },
} as const;
export type Person = keyof typeof PEOPLE;

export function Avatar({ who, size = 20 }: { who: Person; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.5, background: PEOPLE[who].colour }}>{PEOPLE[who].name[0]}</span>;
}

export function Chip({ x, y, icon, children, style }: { x: number; y: number; icon?: IconName | undefined; children: ReactNode; style?: CSSProperties }) {
  return (
    <At x={x} y={y} className="chip" style={style}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </At>
  );
}
