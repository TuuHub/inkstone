// What several pages of the settings do.

import { t } from '#core/shared/words.ts';
import { say } from '../ui/ui.tsx';

export const failed = (): void => void say(t('That did not work, try again'), { bad: true });
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Into sight, once it has opened. */
export const showWhole = (element: HTMLElement | null): void => void requestAnimationFrame(() => {
  void Promise.allSettled((element?.parentElement?.getAnimations() ?? []).map(({ finished }) => finished)).then(() => element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
});
