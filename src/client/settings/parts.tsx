// What several pages of the settings do.

import { t } from '#core/shared/words.ts';
import * as React from 'react';
import { Line, SetRow } from '../parts.tsx';
import { Refused } from '../api.ts';
import { NEW_PREFS, type Prefs } from '#core/shared/prefs.ts';
import { prefer, usePrefs } from '../prefs.ts';
import { sure } from '#ui/Over.tsx';
import { Button, say } from '../ui/ui.tsx';

export const failed = (): void => void say(t('Failed, try again'), { bad: true });
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Into sight, once it has opened. */
export const showWhole = (element: HTMLElement | null): void => void requestAnimationFrame(() => {
  void Promise.allSettled((element?.parentElement?.getAnimations() ?? []).map(({ finished }) => finished)).then(() => element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
});

/** Where a service of one's own is. */
export const BaseUrl = ({ value, onSave }: { value: string; onSave: (address: string) => void }) => (
  <SetRow icon="link" name="Base URL">
    <Line
      label="Base URL" placeholder="https://example.com/v1" value={value}
      check={(text) => { const url = text && !/^https?:/iu.test(text) ? `https://${text}` : text; return !url || URL.canParse(url) ? { good: url } : { bad: t('Invalid address') }; }}
      onSave={onSave}
    />
  </SetRow>
);

/** A key goes to the server and is never shown again. `there`: what to say of one that is set. */
export function KeyRow({ name, there, fixed = false, folds = false, placeholder, onSave, saidOf, children }: {
  name: string;
  there: string | null;
  /** It is not from here, so it can be replaced and not deleted. */
  fixed?: boolean;
  /** Few need one, so the field only comes once it is asked for. */
  folds?: boolean;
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
          {!fixed && <Button icon="trash" label={t('Delete')} disabled={busy} onClick={() => void sure(t('Delete the {name}?', { name }), t('Delete')).then((yes) => { if (yes) save(''); })} />}
        </>
      ) : folds && !open ? <Button kind="plain" onClick={() => setOpen(true)}>{t('Add')}</Button> : (
        <form className="set-token" onSubmit={(event) => { event.preventDefault(); if (key.trim()) save(key.trim()); }}>
          {!key && !there && children}
          <input className="field" type="password" autoComplete="off" autoFocus={open} aria-label={name} placeholder={placeholder} value={key} onChange={(event) => setKey(event.target.value)} />
          {(there || folds) && !key && <Button onClick={() => setOpen(false)}>{t('Cancel')}</Button>}
          {(key || !there) && <Button kind={key.trim() ? 'main' : 'plain'} type="submit" disabled={busy || !key.trim()}>{t('Save')}</Button>}
        </form>
      )}
    </SetRow>
  );
}

/** Beside the name of what somebody has set otherwise. `run` brings back how it is for everybody, and hands back how to undo that. */
export const Restore = ({ run }: { run: () => () => void }) => (
  <Button kind="plain" icon="undo" onClick={() => { const undo = run(); say(t('Restored'), { action: { label: t('Undo'), run: undo } }); }}>{t('Restore defaults')}</Button>
);
/** For some of what they prefer. It is not there while all of that is as for everybody. */
export function RestorePrefs({ of, now, set = prefer }: { of: readonly (keyof Prefs)[]; now?: Prefs; set?: (some: Partial<Prefs>) => void }) {
  const prefs = usePrefs();
  const theirs = now ?? prefs;
  const own = of.filter((name) => JSON.stringify(theirs[name]) !== JSON.stringify(NEW_PREFS[name]));
  const from = (some: Prefs) => Object.fromEntries(own.map((name) => [name, some[name]])) as Partial<Prefs>;
  return own.length > 0 && <Restore run={() => { set(from(NEW_PREFS)); return () => set(from(theirs)); }} />;
}
