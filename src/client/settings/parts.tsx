// What the pages of the settings are made of, beside the rows in parts.tsx.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import type { IconName } from '../icons.tsx';
import { SetRow } from '../parts.tsx';
import { Refused } from '../api.ts';
import { Button, say, Switch } from '../ui/ui.tsx';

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

/** A key goes to the server and is never shown again. `there`: what to say of one that is set. */
export function KeyRow({ name, there, fixed = false, placeholder, onSave, saidOf, children }: {
  name: string;
  there: string | null;
  /** It is not from here, so it can be replaced and not deleted. */
  fixed?: boolean;
  placeholder: string;
  onSave: (key: string) => Promise<void>;
  /** What to say when the server refuses it, by its word for why. */
  saidOf?: Record<string, string>;
  /** Beside the field while there is no key. */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [key, setKey] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const save = (next: string) => {
    setBusy(true);
    onSave(next).then(() => { setKey(''); setOpen(false); }, (error: unknown) => {
      const why = error instanceof Refused ? String(error.data.error) : '';
      const said = why === 'demo' ? t('The demo keeps no API tokens') : saidOf?.[why];
      if (said) say(said, { bad: true }); else failed();
    }).finally(() => setBusy(false));
  };
  return (
    <SetRow icon="key" name={name}>
      {there && !open ? (
        <>
          <span className="set-aside">{there}</span>
          <Button kind="plain" onClick={() => setOpen(true)}>{t('Replace')}</Button>
          {!fixed && <Button icon="trash" label={t('Delete')} disabled={busy} onClick={() => save('')} />}
        </>
      ) : (
        <form className="set-token" onSubmit={(event) => { event.preventDefault(); if (key.trim()) save(key.trim()); }}>
          {!key && !there && children}
          <input className="field" type="password" autoComplete="off" autoFocus={open} aria-label={name} placeholder={placeholder} value={key} onChange={(event) => setKey(event.target.value)} />
          {(key || !there) && <Button kind={key.trim() ? 'main' : 'plain'} type="submit" disabled={busy || !key.trim()}>{t('Save')}</Button>}
          {there && !key && <Button onClick={() => setOpen(false)}>{t('Cancel')}</Button>}
        </form>
      )}
    </SetRow>
  );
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
  return <div className="pics" role="group" aria-label={label} data-name={label} style={{ '--in-row': inRow, ...(tall ? { '--pic': `${tall}px` } : {}) } as React.CSSProperties}>{children}</div>;
}
export const Pic = ({ name, on, onPick, children, ...rest }: { name: string; on?: boolean; onPick: () => void; children: React.ReactNode } & Omit<React.ComponentProps<'button'>, 'name'>) => (
  <button type="button" className="pic" aria-pressed={on} onClick={onPick} {...rest}><span aria-hidden="true">{children}</span><em>{name}</em></button>
);
