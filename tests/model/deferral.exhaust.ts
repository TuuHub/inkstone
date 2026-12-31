// The last few days of each month in a full turn of the Gregorian calendar.

import { isDeferral } from '#core/shared/model.ts';

let tried = 0;
let wrong = 0;
for (let year = 2000; year < 2400; year += 1) {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  for (const [month, end] of last.entries()) for (let day = 28; day <= 32; day += 1) {
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${day}`;
    if (isDeferral(date) !== (day <= end)) wrong += 1;
    tried += 1;
  }
}
console.log(`${tried} days, ${wrong} wrong`);
if (wrong) { console.error('only-days-on-the-calendar'); process.exit(1); }
