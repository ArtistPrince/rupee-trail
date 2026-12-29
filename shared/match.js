import { dayNumber, minutes } from './dates.js';
import { comparePayees } from './labels.js';

const upiRef = (r) => (r && /^\d{12}$/.test(r) ? r : null);
const suffix = (a, b) => { const n = Math.min(a.length, b.length); return a.slice(-n) === b.slice(-n); };

/** Two account tails clash only when both are known and one can't be the end of the other. */
export function accountsClash(a, b) {
  if (a.bank && b.bank && a.bank !== b.bank) return true;
  return Boolean(a.last4 && b.last4 && !suffix(a.last4, b.last4));
}

/**
 * Decides whether a newly read record is a payment the app already has.
 *
 * `rec`   { source, importId, date, time, timeApprox, amount, direction, ref, bank, last4, balance, payee, vpa, narration }
 * `known` existing payments, each { id, amount, direction, facts: [records already joined to it] }
 *
 * Returns { action: 'join', id } | { action: 'new' } | { action: 'ask', ids, why }
 *
 * The order is the rule chosen for this app with the bank's own reference number put first:
 *  1. Same UPI reference, amount and direction: one payment.
 *  2. Two different UPI references: two payments, even with the same amount and time.
 *  3. Same amount, date and time: one payment.
 *  4. Same amount and date but no time on one side (statements rarely show it): one payment,
 *     unless the names disagree, and then the app asks.
 *  5. Money in and money out are never joined.
 */
export function decide(rec, known) {
  const pool = known.filter((k) => k.amount === rec.amount && k.direction === rec.direction && !k.facts.some((f) => f.importId && f.importId === rec.importId));
  const ref = upiRef(rec.ref);

  if (rec.ref) {
    const hit = pool.find((k) => k.facts.some((f) => f.ref === rec.ref && !accountsClash(f, rec)));
    if (hit) return { action: 'join', id: hit.id, why: 'same reference' };
    const odd = known.filter((k) => k.direction === rec.direction && k.amount !== rec.amount && !k.facts.some((f) => f.importId && f.importId === rec.importId)
      && k.facts.some((f) => ref && f.ref === rec.ref && !accountsClash(f, rec)));
    if (odd.length) return { action: 'ask', ids: odd.map((k) => k.id), why: 'Same reference number, but the amounts differ' };
  }

  const day = dayNumber(rec.date);
  const same = [], near = [];
  for (const k of pool) {
    if (k.facts.some((f) => accountsClash(f, rec))) continue;
    if (ref && k.facts.some((f) => upiRef(f.ref) && f.ref !== ref)) continue;

    // Statements of the same account carry a running balance, which settles it either way.
    const bal = k.facts.find((f) => f.source === rec.source && rec.source !== 'sms' && f.balance != null && rec.balance != null);
    const gap = Math.min(...k.facts.map((f) => Math.abs(dayNumber(f.date) - day)));
    if (bal) {
      if (bal.balance === rec.balance && gap === 0) return { action: 'join', id: k.id, why: 'same balance after it' };
      continue;
    }
    const who = k.facts.map((f) => comparePayees(f, rec)).reduce((a, b) => (a === 'same' || b === 'same' ? 'same' : a === 'different' || b === 'different' ? 'different' : 'unknown'));

    // Compare clocks where both sides have one.
    let clock = null;
    for (const f of k.facts) {
      if (!f.time || !rec.time) continue;
      const d = Math.abs((dayNumber(f.date) - day) * 1440 + minutes(f.time) - minutes(rec.time));
      const loose = f.timeApprox || rec.timeApprox;
      const c = d <= (loose ? 5 : 2) ? 'same' : d <= 10 || loose ? 'close' : 'far';
      if (!clock || c === 'same' || (c === 'close' && clock === 'far')) clock = c;
    }
    if (clock === 'far') continue;
    if (clock === 'same' && gap <= 1) { if (who === 'different') near.push(k); else same.push({ k, rank: who === 'same' ? 0 : 1 }); continue; }

    // From here one side has no exact time. One statement row can stand for one payment only.
    if (k.facts.some((f) => f.source === rec.source) && !(rec.source === 'bank' && who === 'same' && gap === 0)) {
      if (rec.source === 'sms' && gap === 0 && who !== 'different' && clock === 'close') near.push(k);
      continue;
    }
    if (gap === 0) { if (who === 'different') near.push(k); else same.push({ k, rank: who === 'same' ? 0 : 1 }); }
    else if (gap === 1 && who !== 'different') near.push(k);
  }
  if (same.length) {
    same.sort((a, b) => a.rank - b.rank);
    return { action: 'join', id: same[0].k.id, why: 'same amount and date' };
  }
  if (near.length) {
    const other = near[0].facts[0];
    return { action: 'ask', ids: near.map((k) => k.id), why: other.date !== rec.date ? 'Same amount, one day apart' : 'Same amount and day, but the names differ' };
  }
  return { action: 'new' };
}
