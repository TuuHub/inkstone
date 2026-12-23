// What the pages of the settings are made of, beside the rows in parts.tsx.

import * as React from 'react';

import { t } from '../../shared/words.ts';
import type { IconName } from '../icons.tsx';
import { SetRow } from '../parts.tsx';
import { say, Switch } from '../ui/ui.tsx';

export const failed = (): void => void say(t('That did not work, try again'), { bad: true });
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** For what comes up at the foot of a page, and is only there once. */
/** Into sight, once it has opened. */
export const showWhole = (element: HTMLElement | null): void => void requestAnimationFrame(() => {
  void Promise.allSettled((element?.parentElement?.getAnimations() ?? []).map(({ finished }) => finished)).then(() => element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
});

export function SwitchRow({ name, icon, on, onChange }: { name: string; icon?: IconName; on: boolean; onChange: (on: boolean) => void }) {
  const id = React.useId();
  return <SetRow name={name} icon={icon} of={id}><Switch id={id} label={name} on={on} onChange={onChange} /></SetRow>;
}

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

/** Some to choose from by how they look, `inRow` beside each other. */
export function Pics({ label, inRow, tall, children }: { label: string; inRow: number; tall?: number; children: React.ReactNode }) {
  return <div className="pics" role="group" aria-label={label} data-name={label} style={{ '--in-row': inRow, ...(tall ? { '--tall': `${tall}px` } : {}) } as React.CSSProperties}>{children}</div>;
}
export const Pic = ({ name, on, onPick, children, ...rest }: { name: string; on?: boolean; onPick: () => void; children: React.ReactNode } & Omit<React.ComponentProps<'button'>, 'name'>) => (
  <button type="button" className="pic" aria-pressed={on} onClick={onPick} {...rest}><span aria-hidden="true">{children}</span><em>{name}</em></button>
);
