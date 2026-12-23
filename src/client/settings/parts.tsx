// What several pages of the settings do.

import { t } from '#core/shared/words.ts';
import { NEW_PREFS, type Prefs } from '#core/shared/prefs.ts';
import { prefer, usePrefs } from '../prefs.ts';
import { Button, say } from '../ui/ui.tsx';

export const failed = (): void => void say(t('That did not work, try again'), { bad: true });
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Into sight, once it has opened. */
export const showWhole = (element: HTMLElement | null): void => void requestAnimationFrame(() => {
  void Promise.allSettled((element?.parentElement?.getAnimations() ?? []).map(({ finished }) => finished)).then(() => element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
});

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
