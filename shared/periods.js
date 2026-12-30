import { addDays, addMonths, daysInMonth, monthName } from './dates.js';

// A shared bill runs from one day of the month to the day before it in the next month: 14 Dec to 13 Jan.
// Each such period is kept under the month it starts in ("2026-12"). A bill that starts on the 31st starts on the last day of a shorter month.
const pad = (n) => String(n).padStart(2, '0');
export const periodStart = (month, day = 1) => `${month}-${pad(Math.min(day, daysInMonth(month)))}`;
export const periodEnd = (month, day = 1) => addDays(periodStart(addMonths(month, 1), day), -1);
/** The period a date falls in. */
export function periodOf(date, day = 1) { const m = date.slice(0, 7); return date >= periodStart(m, day) ? m : addMonths(m, -1); }

const short = (d) => `${Number(d.slice(8))} ${monthName(d, true)}`;
/** "14 Dec 2026 to 13 Jan 2027", or "1 to 31 Dec 2026" inside one month. */
export function periodName(month, day = 1) {
  const a = periodStart(month, day), b = periodEnd(month, day), y = a.slice(0, 4);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${Number(a.slice(8))} to ${short(b)} ${y}`;
  return `${short(a)}${y === b.slice(0, 4) ? '' : ` ${y}`} to ${short(b)} ${b.slice(0, 4)}`;
}
/** For a button or a sentence: "December", or "14 Dec to 13 Jan". */
export const periodShort = (month, day = 1) => (day === 1 ? monthName(month).split(' ')[0] : `${short(periodStart(month, day))} to ${short(periodEnd(month, day))}`);
