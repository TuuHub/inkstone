// The parts everything else is made of are in packages/ui. Here they are told what to say.

import { locale, t, tongue } from '#core/shared/words.ts';
import { speak } from '#ui/index.ts';

export * from '#ui/index.ts';

speak({
  locale,
  then: t('then'), cancel: t('Cancel'), actions: t('Actions'),
  icon: t('Icon'), emoji: t('Other emoji'), none: t('None'),
  time: t('Time'), hour: t('Hour'), minute: t('Minute'), before: t('Earlier'), after: t('Later@dates'),
  shade: t('Shade'), hue: t('Hue'), hex: t('Hex'), dropper: t('Pick from the screen'),
  strength: (s, v) => t('Saturation {s}, brightness {v}', { s, v }),
});

// --- Time, said the way people say it ------------------------------------------------

const RELATIVE_FORMAT = new Intl.RelativeTimeFormat(tongue, { numeric: 'auto', style: 'short' });
// “5 min ago”: without the full stop American English puts after it. In Chinese there is a blank between figures and Han, as in the rest of the interface, and in Japanese none.
const RELATIVE = { format: (n: number, unit: Intl.RelativeTimeFormatUnit) => RELATIVE_FORMAT.format(n, unit).replace('.', '').replace(/(\d)\s*(?=\p{Script=Han})/gu, tongue === 'ja' ? '$1' : '$1 ') };
export function ago(date: string, now = Date.now()): string {
  const minutes = Math.trunc((Date.parse(date) - now) / 60_000);
  if (minutes > -1) return t('just now');
  if (minutes > -60) return RELATIVE.format(minutes, 'minute');
  if (minutes > -60 * 24) return RELATIVE.format(Math.trunc(minutes / 60), 'hour');
  // By the calendar: what was written last night was written yesterday.
  const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 60_000 / 60 / 24);
  if (days > -7) return RELATIVE.format(days, 'day');
  return day(date);
}
/** A moment as `DayTime` has it, by the clock of this device. */
export const asLocal = (date: Date): string => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const year = (date: string) => (new Date(date).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' } as const);
export const day = (date: string) => new Intl.DateTimeFormat(locale, {
  ...year(date), month: 'long', day: 'numeric',
}).format(new Date(date));
export const moment = (date: string) => new Intl.DateTimeFormat(locale, { ...year(date), month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(date));
/** How long ago, in few words. The day and the hour are behind it. */
export const Ago = ({ at }: { at: string }) => <time dateTime={at} data-tip={moment(at)}>{ago(at)}</time>;
