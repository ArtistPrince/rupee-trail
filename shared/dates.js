// Dates are plain "YYYY-MM-DD" text and times plain "HH:MM", always Indian time.
// Nothing is converted to a JavaScript Date for storage, so no time zone can move a payment to another day.
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const pad = (n) => String(n).padStart(2, '0');

function build(y, m, d) {
  y = Number(y); m = Number(m); d = Number(d);
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate() || y < 2000 || y > 2099) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
const monthNo = (t) => MONTHS[t.slice(0, 3).toLowerCase()];

const PATTERNS = [
  [/(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/, (m) => build(m[1], m[2], m[3])],
  [/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})(?!\d)/, (m) => build(m[3], m[2], m[1])],
  [new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[-/ ]?(${MON})[-/, ']{0,3}(20\\d{2}|\\d{2})(?!\\d)`, 'i'), (m) => build(m[3], monthNo(m[2]), m[1])],
  [new RegExp(`\\b(${MON})[ -](\\d{1,2})(?:st|nd|rd|th)?,? ?(20\\d{2})(?!\\d)`, 'i'), (m) => build(m[3], monthNo(m[1]), m[2])],
];

/** First real date in the text: { date, index, length } or null. Day comes before month, as Indian banks write it. */
export function findDate(text) {
  let best = null;
  for (const [re, make] of PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const date = make(m);
    if (date && (!best || m.index < best.index)) best = { date, index: m.index, length: m[0].length };
  }
  return best;
}

/** "12 Dec" with no year, as Paytm writes it. The year is the latest one that isn't after `notAfter`. */
export function findDayMonth(text, notAfter) {
  const m = new RegExp(`(?<!\\d)(\\d{1,2})[ -](${MON})\\b`, 'i').exec(text);
  if (!m || !notAfter) return null;
  const y = Number(notAfter.slice(0, 4));
  const date = build(y, monthNo(m[2]), m[1]);
  if (!date) return null;
  return { date: date <= notAfter ? date : build(y - 1, monthNo(m[2]), m[1]), index: m.index, length: m[0].length };
}

export function findTime(text) {
  const m = /(?<![\d.])([01]?\d|2[0-3])[:.]([0-5]\d)(?::([0-5]\d))?\s*([ap])?\.?(?:m\b)?/i.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[4]) {
    if (h > 12) return null;
    h = (h % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0);
  }
  return { time: `${pad(h)}:${m[2]}`, index: m.index, length: m[0].length };
}

export function indiaNow(at = new Date()) {
  const t = new Date(at.getTime() + 330 * 60000).toISOString();
  return { date: t.slice(0, 10), time: t.slice(11, 16) };
}
export function dayNumber(date) { return Math.round(Date.parse(`${date}T00:00:00Z`) / 864e5); }
export function addDays(date, n) { return new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10); }
export function minutes(time) { return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)); }
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const k = y * 12 + (m - 1) + n;
  return `${Math.floor(k / 12)}-${pad((k % 12) + 1)}`;
}
export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (month, short) => (short ? NAMES[Number(month.slice(5, 7)) - 1].slice(0, 3) : `${NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`);
export function dayName(date) {
  const d = new Date(`${date}T00:00:00Z`);
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]}, ${d.getUTCDate()} ${NAMES[d.getUTCMonth()].slice(0, 3)}`;
}
