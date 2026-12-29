// All money is kept in whole paise so nothing is ever lost to rounding.
export function toPaise(text) {
  if (text === null || text === undefined) return null;
  const clean = String(text).replace(/[₹,\s]/g, '').replace(/^(rs\.?|inr)/i, '');
  const m = clean.match(/^[-+(]*(\d+)(?:\.(\d{1,2})\d*)?/);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0'));
}

const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function rupees(paise, { sign = false } = {}) {
  const abs = Math.abs(paise);
  const body = abs % 100 === 0 ? whole.format(abs / 100) : exact.format(abs / 100);
  const lead = paise < 0 ? '−' : sign && paise > 0 ? '+' : '';
  return `${lead}₹${body}`;
}

export function shortRupees(paise) {
  const r = Math.abs(paise) / 100;
  const lead = paise < 0 ? '−' : '';
  if (r >= 9.95e6) return `${lead}₹${+(r / 1e7).toFixed(1)}Cr`;
  if (r >= 99500) return `${lead}₹${+(r / 1e5).toFixed(1)}L`;
  if (r >= 1e3) return `${lead}₹${+(r / 1e3).toFixed(r >= 1e4 ? 0 : 1)}K`;
  return `${lead}₹${Math.round(r)}`;
}
