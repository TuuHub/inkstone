// A month to pick a day from, and a day with its time. The browser's own look
// different in each of them, and like nothing else on the page.

import * as React from 'react';

import { Button } from './Button.tsx';
import { Icon } from './icons.tsx';
import { composing } from './keys.ts';
import { words } from './words.ts';

// A day is written `2026-12-25` and a minute `09:30`, so that they compare as text. Days are counted in UTC, where each has 24 hours.
const two = (n: number) => String(n).padStart(2, '0');
const dateOf = (day: string) => new Date(`${day}T00:00Z`);
const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const today = (now = new Date()) => `${String(now.getFullYear()).padStart(4, '0')}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
export const addDays = (day: string, days: number): string => { const date = dateOf(day); date.setUTCDate(date.getUTCDate() + days); return dayOf(date); };
/** The same day of another month, or the last one there is. */
export const addMonths = (day: string, months: number): string => {
  const date = dateOf(day);
  const on = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(on, last));
  return dayOf(date);
};
const within = (day: string, min?: string, max?: string) => (min && day < min ? min : max && day > max ? max : day);

/** 1 is Monday, 7 is Sunday: by the country the browser is set to, and by the language where it names none. */
function firstOfWeek(locale: string): number {
  try {
    const here = globalThis.navigator?.language ?? '';
    const of = new Intl.Locale(here.split('-')[0] === locale.split('-')[0] ? here : locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    return (of.getWeekInfo?.() ?? of.weekInfo)?.firstDay ?? 1;
  } catch { return 1; }
}

/** The six weeks a month is drawn in, always as many, so that nothing moves from one month to the next. */
export const weeksOf = (month: string, first: number): string[][] => {
  const start = `${month}-01`;
  const from = addDays(start, -((dateOf(start).getUTCDay() - first + 7) % 7));
  return Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (__, day) => addDays(from, week * 7 + day)));
};

/** What a key leads to from a day. */
const STEPS: Record<string, (day: string, first: number) => string> = {
  ArrowLeft: (day) => addDays(day, -1), ArrowRight: (day) => addDays(day, 1), ArrowUp: (day) => addDays(day, -7), ArrowDown: (day) => addDays(day, 7),
  PageUp: (day) => addMonths(day, -1), PageDown: (day) => addMonths(day, 1),
  Home: (day, first) => addDays(day, -((dateOf(day).getUTCDay() - first + 7) % 7)), End: (day, first) => addDays(day, 6 - ((dateOf(day).getUTCDay() - first + 7) % 7)),
};

/** A day out of a month. Its name leads to the months of the year, for what is far away. */
export function Calendar({ value, min, max, onPick, label, autoFocus = false, wide = false }: {
  /** `2026-12-25`, or empty. */
  value: string;
  min?: string;
  max?: string;
  onPick: (day: string) => void;
  label: string;
  autoFocus?: boolean;
  /** Two months side by side, so that the next one is in sight at the end of this one. */
  wide?: boolean;
}) {
  const now = today();
  // Where the keys are.
  const [at, setAt] = React.useState(() => within(value || now, min, max));
  const [month, setMonth] = React.useState(at.slice(0, 7));
  const [far, setFar] = React.useState(false);
  const [way, setWay] = React.useState('');
  const grid = React.useRef<HTMLDivElement>(null);
  const wanted = React.useRef(autoFocus);
  React.useEffect(() => {
    if (!wanted.current) return;
    wanted.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  });
  const show = (day: string) => {
    const next = day.slice(0, 7);
    if (wide && next === addMonths(`${month}-01`, 1).slice(0, 7)) return;
    if (next !== month) setWay(next > month ? 'on' : 'back');
    setMonth(next);
  };
  // Another one was chosen elsewhere.
  const [known, setKnown] = React.useState(value);
  if (value !== known) { setKnown(value); if (value) { setAt(value); show(value); } }

  const { locale } = words;
  const first = firstOfWeek(locale);
  const say = (options: Intl.DateTimeFormatOptions) => { const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }); return (day: string) => format.format(dateOf(day)); };
  const [whole, name, letter, brief, weekday, short, year] = [say({ dateStyle: 'full' }), say({ year: 'numeric', month: 'long' }), say({ weekday: 'narrow' }), say({ weekday: 'short' }), say({ weekday: 'long' }), say({ month: 'short' }), say({ year: 'numeric' })];
  const start = `${month}-01`;
  const shown = wide ? [month, addMonths(start, 1).slice(0, 7)] : [month];
  /** `Mo`, and one sign where that is a word. */
  const head = (day: string) => (/^\p{Script=Latin}/u.test(brief(day)) ? brief(day).slice(0, 2) : letter(day));
  const isWeekend = (day: string) => dateOf(day).getUTCDay() % 6 === 0;
  const months = Array.from({ length: 12 }, (_, index) => `${month.slice(0, 4)}-${two(index + 1)}`);
  /** Whether nothing in that month can be chosen. */
  const shut = (one: string) => Boolean((min && one < min.slice(0, 7)) || (max && one > max.slice(0, 7)));
  const step = far ? 12 : 1;
  const [before, after] = [addMonths(start, -step), addMonths(start, step)];
  const ends = far
    ? [Boolean(min && before.slice(0, 4) < min.slice(0, 4)), Boolean(max && after.slice(0, 4) > max.slice(0, 4))]
    : [shut(before.slice(0, 7)), shut(addMonths(`${shown.at(-1)!}-01`, 1).slice(0, 7))];
  const turn = (to: string) => { const day = within(to, min, max); show(day); setAt(day); };
  const pass = (to: string) => { const next = to.slice(0, 7); setWay(next > month ? 'on' : 'back'); setMonth(next); setAt(within(to, min, max)); };
  // The keys always have somewhere to be, also after the month was turned.
  const stop = shown.includes(at.slice(0, 7)) ? at : within(start, min, max);
  const arrows = (
    <span className="cal-turn">
      <Button icon="left" aria-label={words.before} disabled={ends[0]} onClick={() => pass(before)} />
      <Button icon="right" aria-label={words.after} disabled={ends[1]} onClick={() => pass(after)} />
    </span>
  );

  return (
    <div
      ref={grid}
      className="cal"
      role="group"
      aria-label={label}
      data-wide={wide || undefined}
      onKeyDown={(event) => {
        const to = STEPS[event.key];
        if (!to || event.metaKey || event.ctrlKey || event.altKey || !(event.target as Element).closest('[role="gridcell"]')) return;
        event.preventDefault();
        wanted.current = true;
        turn(to(stop, first));
      }}
    >
      {far ? (
        <div className="cal-month">
          <div className="cal-head"><button type="button" className="cal-name" aria-expanded onClick={() => setFar(false)}>{year(start)}<Icon name="down" small /></button>{arrows}</div>
          <div className="cal-months">
            {months.map((one) => (
              <button key={one} type="button" disabled={shut(one)} aria-pressed={one === value.slice(0, 7)} data-now={one === now.slice(0, 7) ? '' : undefined} onClick={() => { wanted.current = true; turn(`${one}-01`); setFar(false); }}><span>{short(`${one}-01`)}</span></button>
            ))}
          </div>
        </div>
      ) : shown.map((one, index) => (
        <div key={index} className="cal-month">
          <div className="cal-head" aria-live="polite">
            {wide ? <span className="cal-name">{name(`${one}-01`)}</span> : <button type="button" className="cal-name" aria-expanded={false} onClick={() => setFar(true)}>{name(`${one}-01`)}<Icon name="down" small /></button>}
            {index === shown.length - 1 && arrows}
          </div>
          <div key={one} className="cal-days" role="grid" aria-label={name(`${one}-01`)} data-way={way || undefined}>
            <div role="row">{weeksOf(one, first)[0]!.map((day) => <span key={day} role="columnheader" aria-label={weekday(day)}>{head(day)}</span>)}</div>
            {weeksOf(one, first).map((week) => (
              <div key={week[0]} role="row">
                {week.map((day) => (day.startsWith(one) ? (
                  <span key={day} role="gridcell" aria-selected={day === value}>
                    <button
                      type="button"
                      tabIndex={day === stop ? 0 : -1}
                      disabled={Boolean((min && day < min) || (max && day > max))}
                      aria-label={whole(day)}
                      aria-current={day === now ? 'date' : undefined}
                      data-rest={isWeekend(day) ? '' : undefined}
                      onClick={() => { setAt(day); onPick(day); }}
                    >
                      {dateOf(day).getUTCDate()}
                    </button>
                  </span>
                // Of the month before and after. It has a place of its own there.
                ) : <span key={day} role="gridcell" className="cal-out" aria-hidden="true">{dateOf(day).getUTCDate()}</span>))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One of the two numbers of a time. It counts once both signs are typed, or when somebody leaves it. */
function Part({ value, most, label, onChange, onFull, ref }: { value: number; most: number; label: string; onChange: (value: number) => void; onFull?: () => void; ref?: React.Ref<HTMLInputElement> }) {
  const [typed, show] = React.useState<string | null>(null);
  // The focus goes on in the same moment as the second sign is typed, and what is left asks for this before anything is drawn again.
  const pending = React.useRef<string | null>(null);
  const setTyped = (text: string | null) => { pending.current = text; show(text); };
  const take = (text: string | null) => { setTyped(null); if (text && Number(text) !== value) onChange(Math.min(most, Number(text))); };
  return (
    <input
      ref={ref}
      inputMode="numeric"
      autoComplete="off" data-1p-ignore=""
      role="spinbutton"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={most}
      value={typed ?? two(value)}
      onFocus={(event) => event.target.select()}
      // In Safari letting go of the button takes that away again, and what is typed would go in beside what was there.
      onClick={(event) => event.currentTarget.select()}
      onBlur={() => take(pending.current)}
      onChange={(event) => {
        const text = event.target.value.replaceAll(/\D/gu, '').slice(-2);
        // Nothing larger can begin with it, so it is all there is.
        if (text.length < 2 && !(text && Number(text) * 10 > most)) { setTyped(text); return; }
        take(text);
        onFull?.();
      }}
      onKeyDown={(event) => {
        if (composing(event)) return;
        if (event.key === 'Enter') take(typed);
        const by = { ArrowUp: 1, ArrowDown: -1 }[event.key];
        if (!by) return;
        event.preventDefault();
        setTyped(null);
        onChange(((typed ? Number(typed) : value) + by + most + 1) % (most + 1));
      }}
    />
  );
}

/** A time of day, `09:30`. */
export function Clock({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const minutes = React.useRef<HTMLInputElement>(null);
  const [hour = 0, minute = 0] = value.split(':').map(Number);
  return (
    <div className="field clock" role="group" aria-label={label}>
      <Part value={hour} most={23} label={words.hour} onChange={(next) => onChange(`${two(next)}:${two(minute)}`)} onFull={() => minutes.current?.focus()} />
      <span aria-hidden="true">:</span>
      <Part ref={minutes} value={minute} most={59} label={words.minute} onChange={(next) => onChange(`${two(hour)}:${two(next)}`)} />
    </div>
  );
}

/** A day and a time, `2026-12-25T09:30`, as a field for both would have it. Until there is one it is the time it is now. */
export function DayTime({ value, min, max, onChange, label, autoFocus }: { value: string; min?: string; max?: string; onChange: (value: string) => void; label: string; autoFocus?: boolean }) {
  const now = new Date();
  const [day = '', time = `${two(now.getHours())}:${two(now.getMinutes())}`] = value ? value.split('T') : [];
  return (
    <div className="day-time">
      <Calendar label={label} value={day} min={min?.slice(0, 10)} max={max?.slice(0, 10)} autoFocus={autoFocus} onPick={(picked) => onChange(`${picked}T${time}`)} />
      <div className="day-time-foot">
        <span>{words.time}</span>
        <Clock label={words.time} value={time} onChange={(next) => onChange(`${day || today(now)}T${next}`)} />
      </div>
    </div>
  );
}
