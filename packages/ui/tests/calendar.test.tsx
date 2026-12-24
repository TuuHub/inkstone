import { expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';

import { addDays, addMonths, weeksOf } from '../src/Calendar.tsx';
import { DayTime } from '../src/index.ts';

test('days and months are counted as on a calendar', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  // The night the clocks change is a day like any other.
  expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
  expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  expect(addMonths('2028-02-29', -12)).toBe('2027-02-28');
  expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
});

test('a month is six weeks, from the day a week begins with', () => {
  for (const [first, from] of [[1, '2026-11-30'], [7, '2026-11-29'], [6, '2026-11-28']] as const) {
    const weeks = weeksOf('2026-12', first);
    expect([weeks.length, weeks[0]![0], weeks.flat().length]).toEqual([6, from, 42]);
  }
  // One that begins with the week itself starts at once.
  expect(weeksOf('2026-06', 1)[0]![0]).toBe('2026-06-01');
});

test('what cannot be chosen cannot be pressed, and one day has the keys', () => {
  const html = renderToString(<DayTime label="When" value="2026-12-25T09:30" min="2026-12-24T08:00" onChange={() => {}} />);
  expect(html).toContain('December 2026');
  expect(html.match(/aria-selected="true"/gu)).toHaveLength(1);
  expect(html.match(/tabindex="0"/giu)).toHaveLength(1);
  // 29 November to 23 December, and the way back.
  expect(html.match(/<button[^>]* disabled=""/gu)!.length).toBeGreaterThanOrEqual(24);
  for (const part of ['value="09"', 'value="30"']) expect(html).toContain(part);
});
