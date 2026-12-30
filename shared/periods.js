import { addDays, addMonths, daysInMonth, monthName } from './dates.js';

// A shared bill runs from one day of the month to the day before it in the next month: 14 Dec to 13 Jan.
// Each such period is kept under the month it starts in ("2026-12"). A bill that starts on the 31st starts on the last day of a shorter month.
const pad = (n) => String(n).padStart(2, '0');
export const periodStart = (month, day = 1) => `${month}-${pad(Math.min(day, daysInMonth(month)))}`;
export const periodEnd = (month, day = 1) => addDays(periodStart(addMonths(month, 1), day), -1);
/** The period a date falls in. */
export function periodOf(date, day = 1) { const m = date.slice(0, 7); return date >= periodStart(m, day) ? m : addMonths(m, -1); }

const short = (d) => `${Number(d.slice(8))} ${monthName(d, true)}`;
function between(a, b) {
  const y = a.slice(0, 4);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${Number(a.slice(8))} to ${short(b)} ${y}`;
  return `${short(a)}${y === b.slice(0, 4) ? '' : ` ${y}`} to ${short(b)} ${b.slice(0, 4)}`;
}
/** "14 Dec 2026 to 13 Jan 2027", or "1 to 31 Dec 2026" inside one month. */
export const periodName = (month, day = 1) => between(periodStart(month, day), periodEnd(month, day));

// Once the bill's own payment is known, its period starts on the day it was paid, so one month can start on the 14th and the next on the 15th.
// `s` is the shared bill: { start_day, bills: { "2026-12": { date } } }.
export function billStart(s, month) {
  const d = s.bills?.[month]?.date;
  return d && d.slice(0, 7) <= month && d >= addDays(`${month}-01`, -10) ? d : periodStart(month, s.start_day);
}
export const billEnd = (s, month) => addDays(billStart(s, addMonths(month, 1)), -1);
export function billPeriod(s, date) {
  const m = periodOf(date, s.start_day);
  return date < billStart(s, m) ? addMonths(m, -1) : date >= billStart(s, addMonths(m, 1)) ? addMonths(m, 1) : m;
}
export const billDates = (s, month) => between(billStart(s, month), billEnd(s, month));
/** For a button or a sentence: "December", or "14 Dec to 13 Jan". */
export const billShort = (s, month) => { const a = billStart(s, month), b = billEnd(s, month); return a === `${month}-01` && b === periodEnd(month) ? monthName(month).split(' ')[0] : `${short(a)} to ${short(b)}`; };
