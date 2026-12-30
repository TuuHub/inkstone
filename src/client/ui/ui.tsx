// The parts everything else is made of are in packages/ui. Here they are told what to say.

import * as React from 'react';

import { dayOf } from '#core/shared/model.ts';
import type { Prefs } from '#core/shared/prefs.ts';
import { locale, t, tongue } from '#core/shared/words.ts';
import { speak } from '#ui/index.ts';
import { prefs } from '../prefs.ts';

export * from '#ui/index.ts';

speak({
  locale,
  then: t('then'), cancel: t('Cancel'), actions: t('Actions'), known: t('I know this cannot be undone'),
  copied: t('Copied'), failed: t('Failed, try again'),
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
// Making one takes longer than all it writes in a list.
const made = new Map<string, Intl.DateTimeFormat>();
const written = (date: string, how: Intl.DateTimeFormatOptions): string => {
  const key = JSON.stringify(how);
  const format = made.get(key) ?? new Intl.DateTimeFormat(locale, how);
  made.set(key, format);
  // Chinese writes the day of the week after the day, and Intl leaves no room between them.
  return format.format(new Date(date)).replace(/日(?=周)/u, '日 ');
};
const CLOCK = { hour: '2-digit', minute: '2-digit', hour12: false } as const;
/** All of these write a day as whoever is here likes it: see `dates` in prefs.ts. */
export const day = (date: string): string => {
  const { dates } = prefs();
  return dates === 'iso' ? dayOf(new Date(date)) : written(date, { ...year(date), month: dates === 'words' ? 'long' : 'numeric', day: 'numeric' });
};
export const moment = (date: string): string => {
  const { dates } = prefs();
  return dates === 'iso' ? `${dayOf(new Date(date))} ${written(date, CLOCK)}` : written(date, { ...year(date), month: dates === 'words' ? 'short' : 'numeric', day: 'numeric', ...CLOCK });
};
/** Where there is little room. In words another year leaves the day out. `week`: with the day of the week, as in a diary. */
export const shortDay = (date: string, { week = false, dates = prefs().dates }: { week?: boolean; dates?: Prefs['dates'] } = {}): string => {
  if (dates === 'words') return 'year' in year(date) ? written(date, { year: 'numeric', month: 'short' }) : written(date, { month: 'short', day: 'numeric', ...(week ? { weekday: 'short' } : {}) });
  const whole = dates === 'iso' ? dayOf(new Date(date)) : written(date, { ...year(date), month: 'numeric', day: 'numeric' });
  return week ? `${whole} ${written(date, { weekday: 'short' })}` : whole;
};
/** The two lines in the margin of a list. */
export const dayLines = (date: string, week = false): [string, string] => {
  const { dates } = prefs();
  const on = new Date(date);
  return [
    dates === 'words' ? String(on.getDate()) : dates === 'iso' ? dayOf(on).slice(5) : written(date, { month: 'numeric', day: 'numeric' }),
    week ? written(date, { weekday: 'short' }) : dates === 'words' ? written(date, { month: 'short' }) : String(on.getFullYear()),
  ];
};
/** The same to the second, for what happened while somebody looks. */
const FEW_S = 5;
export function agoNow(date: string, now = Date.now()): string {
  const seconds = Math.trunc((now - Date.parse(date)) / 1000);
  return seconds < FEW_S || seconds >= 60 ? ago(date, now) : RELATIVE.format(-seconds, 'second');
}
/** How long ago, and it goes on counting. */
export function Since({ at }: { at: string }) {
  const [now, setNow] = React.useState(Date.now);
  const isFresh = now - Date.parse(at) < 60_000;
  React.useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), isFresh ? 1000 : 20_000);
    return () => window.clearInterval(timer);
  }, [at, isFresh]);
  return <time dateTime={at} data-tip={moment(at)}>{agoNow(at, now)}</time>;
}
/** How long ago, in few words. The day and the hour are behind it. */
export const Ago = ({ at }: { at: string }) => <time dateTime={at} data-tip={moment(at)}>{ago(at)}</time>;
