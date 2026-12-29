import { toPaise } from './money.js';
import { findDate, findDayMonth, findTime } from './dates.js';
import { bankFromStatement } from './banks.js';
import { readNarration } from './labels.js';

// Which column is which, by the words banks use in their headings. First match wins, so order matters.
const COLUMNS = [
  ['value', /value\s*(date|dt)/i], ['date', /\b(txn|tran|trans(action)?|post(ing|ed)?|book(ing)?)?\.?\s*(date|dt)\b(?!.*amount)/i], ['time', /^time$/i],
  ['type', /^(type|dr\s*[/|]\s*cr|cr\s*[/|]\s*dr|(debit|dr)\s*\/\s*(credit|cr)|indicator|txn type|transaction type)$/i],
  ['debit', /withdraw|debit|\bdr\.?\b|paid out|money out/i], ['credit', /deposit|credit|\bcr\.?\b|paid in|money in/i],
  ['balance', /balance|^bal\.?$/i], ['amount', /amount|^amt/i],
  ['ref', /upi ref|ref|chq|cheque|instrument|utr|txn (no|id)|tran(saction)? id|order id/i], ['account', /your account|^account$/i],
  ['desc', /narration|particular|description|remark|details|transaction/i], ['status', /^status$/i],
];
const roleOf = (h) => { const t = String(h || '').replace(/\s+/g, ' ').trim(); if (!t || t.length > 60) return null; return COLUMNS.find(([, re]) => re.test(t))?.[0] || null; };

export function readHeader(cells) {
  const map = {};
  cells.forEach((c, i) => {
    const r = roleOf(c);
    if (!r) return;
    if (r === 'desc' && 'desc' in map) (map.more ||= []).push(i);
    else if (!(r in map)) map[r] = i;
  });
  const money = ('debit' in map && 'credit' in map) || 'amount' in map;
  return ('date' in map || 'value' in map) && money ? map : null;
}

const SKIP = /opening balance|closing balance|brought forward|carried forward|\bb\/f\b|\bc\/f\b|^\s*(grand )?total|page total|statement summary/i;

function money(cell) {
  const t = String(cell ?? '').replace(/\s+/g, ' ').trim();
  if (!t || !/\d/.test(t) || findDate(t)) return null;
  const n = toPaise(t.replace(/^[^\d(+-]*?(?=[\d(+-])/, ''));
  if (n === null) return null;
  const dr = /\bdr\.?\b|\bdebit\b/i.test(t) || /^[^\d]*[-−(]/.test(t), cr = /\bcr\.?\b|\bcredit\b/i.test(t) || /^[^\d]*\+/.test(t);
  return { n, side: dr ? 'out' : cr ? 'in' : null };
}

/** Works out rows from a grid once the columns are known. */
export function readRows(grid, map, startAt = 0) {
  const rows = [];
  let opening = null, skipped = 0;
  for (let i = startAt; i < grid.length; i++) {
    const c = grid[i];
    if (!c?.some((x) => String(x ?? '').trim())) continue;
    const cell = (k) => (k in map ? String(c[map[k]] ?? '').trim() : '');
    const all = c.join(' ');
    const d = findDate(cell('date')) || (!('date' in map) && findDate(cell('value')));
    const desc = [cell('desc'), ...(map.more || []).map((k) => String(c[k] ?? '').trim())].filter(Boolean).join(' ');
    if (SKIP.test(desc) || SKIP.test(cell('date')) || (!d && SKIP.test(all))) { if (/opening|brought|b\/f/i.test(all)) opening = money(cell('balance'))?.n ?? opening; continue; }
    if (!d) {
      if (readHeader(c)) continue;
      // A line with no date and no money carries on the narration above it.
      const last = rows.at(-1);
      if (last && desc && !money(cell('debit')) && !money(cell('credit')) && !money(cell('amount')) && !c.after) last.narration += ` ${desc}`;
      continue;
    }
    if (cell('status') && /fail|declin|pending|revers/i.test(cell('status'))) { skipped++; continue; }
    let amount = null, direction = null;
    const dr = money(cell('debit')), cr = money(cell('credit')), am = money(cell('amount')), bal = money(cell('balance'));
    if (dr?.n) { amount = dr.n; direction = 'out'; } else if (cr?.n) { amount = cr.n; direction = 'in'; } else if (am?.n) {
      amount = am.n;
      const type = cell('type');
      direction = /^(dr?|debit|withdrawal|w|paid|sent)\b/i.test(type) ? 'out' : /^(cr?|credit|deposit|received)\b/i.test(type) ? 'in' : am.side;
    }
    if (!amount) { skipped++; continue; }
    rows.push({ date: d.date, time: findTime(cell('time') || cell('date').slice(d.index + d.length))?.time || null, amount, direction, balance: bal ? (bal.side === 'out' ? -bal.n : bal.n) : null, refCell: cell('ref'), narration: desc, account: cell('account') });
  }
  return { rows, opening, skipped };
}

/**
 * Uses the running balance to prove the reading: each balance must be the one before it, plus or minus the amount.
 * It also settles the direction where a statement doesn't mark it, and notices swapped columns or newest-first order.
 */
export function proveBalance(rows, opening) {
  const withBal = rows.filter((r) => r.balance !== null);
  if (withBal.length < 2 || withBal.length < rows.length * 0.8) return { checked: 0, wrong: [] };
  const score = (list, swap) => {
    let ok = 0; const wrong = [];
    for (let i = 1; i < list.length; i++) {
      const move = list[i].balance - list[i - 1].balance, r = list[i];
      const dir = swap ? (r.direction === 'in' ? 'out' : 'in') : r.direction;
      const fits = dir ? move === (dir === 'in' ? r.amount : -r.amount) : Math.abs(move) === r.amount;
      if (fits) ok++; else wrong.push(r);
    }
    return { ok, wrong, list, swap };
  };
  const up = withBal, down = [...withBal].reverse();
  const known = withBal.every((r) => r.direction);
  const best = [score(up, false), score(down, false), ...(known ? [score(up, true), score(down, true)] : [])].sort((a, b) => b.ok - a.ok)[0];
  if (best.swap && best.ok > 1) for (const r of rows) r.direction = r.direction === 'in' ? 'out' : 'in';
  for (let i = 0; i < best.list.length; i++) {
    const r = best.list[i], before = i ? best.list[i - 1].balance : opening;
    if (!r.direction && before != null) r.direction = r.balance > before ? 'in' : 'out';
  }
  return { checked: best.list.length - 1, wrong: best.wrong.map((r) => ({ date: r.date, amount: r.amount })), newestFirst: best.list === down };
}

function finish(rows, sheet) {
  return rows.filter((r) => r.direction).map((r) => {
    const n = readNarration(r.narration);
    const refCell = /(?<!\d)0*(?!0{12})(\d{12})(?!\d)/.exec(r.refCell || '')?.[1] || null;
    const acc = /(\d{2,4})\D*$/.exec(r.account || '');
    return { date: r.date, time: r.time, amount: r.amount, direction: r.direction, balance: r.balance, ref: n.ref || refCell || (/^[A-Z]{4}[A-Z0-9]\w{10,20}$/.test(r.refCell || '') ? r.refCell : null), payee: n.payee, vpa: n.vpa, isRefund: r.direction === 'in' && n.isRefund, narration: r.narration.slice(0, 400), ...(r.account ? { last4: acc?.[1] || null, bank: bankFromStatement(r.account) } : {}), ...(sheet ? {} : {}) };
  });
}

/** Account number and bank from whatever is printed above the table. Only the last 4 digits leave this function. */
export function readOwner(text) {
  const t = text.replace(/[\s_]+/g, ' ');
  const m = /\b(?:account|a\/c|acct)\b\.?\s*(?:no|number|num|#)?\.?\s*[:\-]?\s*([xX*•\d][xX*•\d -]{4,24}\d)/i.exec(t);
  const digits = m ? m[1].replace(/[^\d]/g, '') : '';
  return { bank: bankFromStatement(text), last4: digits.length >= 3 ? digits.slice(-4) : null };
}

/** Reads a sheet (Excel, CSV) or a table found in a PDF. */
export function readGrid(grid, { map: given = null, startAt = 0, above = '' } = {}) {
  let map = given, start = startAt;
  if (!map) {
    for (let i = 0; i < Math.min(grid.length, 80); i++) {
      const one = readHeader(grid[i] || []);
      if (one) { map = one; start = i + 1; break; }
    }
    if (!map) return { kind: 'unknown', grid };
  }
  const top = above || grid.slice(0, start).map((r) => (r || []).join(' ')).join('\n');
  const { rows, opening, skipped } = readRows(grid, map, start);
  const upiApp = 'account' in map || /paytm|phonepe|google pay/i.test(top.slice(0, 2000));
  const proof = proveBalance(rows, opening);
  return { kind: rows.length ? (upiApp && !rows.some((r) => r.balance !== null) ? 'app' : 'bank') : 'empty', ...readOwner(top), rows: finish(rows), unsure: rows.filter((r) => !r.direction).length, skipped, proof };
}

// ---- Statements from Google Pay, PhonePe and Paytm, which are lists rather than tables ----
const VERB = /\b(paid to|sent to|money sent to|payment to|transfer(?:red)? to|self transfer to|bill paid|received from|money received from|refund from|refund received from|added to|cashback from|paid by you to)\b\s*:?\s*/i;

export function looksLikeUpiApp(text) {
  const verbs = (text.match(/\b(paid to|received from|sent to|money sent to)\b/gi) || []).length;
  return verbs >= 1 && /upi (transaction )?(id|ref)|utr|transaction id/i.test(text) && !/\b(narration|closing balance|withdrawal)\b/i.test(text);
}
export function readUpiApp(lines) {
  const whole = lines.join('\n');
  const app = /phonepe/i.test(whole) ? 'PhonePe' : /paytm/i.test(whole) ? 'Paytm' : /google pay|gpay|g pay/i.test(whole) ? 'Google Pay' : 'UPI app';
  // "01 DEC'26 - 29 DEC'26" gives Paytm's rows their year.
  const span = [...lines.slice(0, 25).join(' ').matchAll(/\d{1,2}(?:st|nd|rd|th)?[ -]?[A-Za-z]{3,9}[, ']*\d{2,4}/g)].map((m) => findDate(m[0])?.date).filter(Boolean).sort();
  const last = span.at(-1);
  const blocks = [];
  for (const line of lines) {
    const d = findDate(line), dm = !d && findDayMonth(line, last);
    const at = d || dm;
    if (at && at.index <= 3 && !/\b(statement|period|page|generated)\b|\s[-–]\s*\d{1,2} ?[A-Za-z]{3}/i.test(line)) blocks.push({ date: at.date, lines: [line.slice(at.index + at.length)] });
    else blocks.at(-1)?.lines.push(line);
  }
  const rows = []; let skipped = 0;
  for (const b of blocks) {
    const t = b.lines.join(' \n ').replace(/[ \t]+/g, ' ');
    const v = VERB.exec(t), m = /([-+−]?)\s*(?:₹|\brs\.?|\binr\b)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(t);
    if (!m) continue;
    if (/\b(failed|declined|pending)\b/i.test(t)) { skipped++; continue; }
    const word = v?.[1].toLowerCase() || '';
    const inn = /received|refund|cashback|added/.test(word) || (!v && (m[1] === '+' || /\bcredit(ed)?\b/i.test(t)));
    const rest = v ? t.slice(v.index + v[0].length) : t;
    const payee = rest.split(/\n|₹|\brs\.?\s?\d|\b(?:debit|credit)\b|\bupi (?:id|ref|transaction)|\btag\b|\bnote\b|[-+]\s*$/i)[0].trim();
    const acc = /(?:paid by|debited from|credited to|paid to your|received in|deposited to|your account)?\s*:?\s*([A-Za-z][A-Za-z &]*?(?:bank|sbi|pnb)[A-Za-z ]*)?\s*(?:a\/c)?\s*[-–:]?\s*(?:[xX*•]+\s*)(\d{2,4})\b/i.exec(rest) || /(?:paid by|paid to|debited from|credited to|deposited to|received in)\s+([A-Za-z][A-Za-z &]*?)?\s*[-–]?\s*[xX*•]*(\d{2,4})\b/i.exec(rest) || /([A-Za-z][A-Za-z &]*bank[A-Za-z ]*?)\s*[-–]\s*(\d{2,4})\b/i.exec(rest);
    const ref = /(?:utr(?: no)?|upi (?:transaction |ref(?:erence)? ?)?(?:id|no)?|ref(?:erence)?(?: no)?)\.?\s*[:.]?\s*(\d{12})\b/i.exec(t)?.[1] || /(?<!\d)(\d{12})(?!\d)/.exec(t)?.[1] || null;
    const vpa = /([a-z0-9][\w.-]{1,60}@[a-z][a-z0-9]{1,20})\b/i.exec(t)?.[1]?.toLowerCase() || null;
    rows.push({ date: b.date, time: findTime(t.replace(m[0], ' '))?.time || null, amount: toPaise(m[2]), direction: inn ? 'in' : 'out', ref, vpa, payee: payee.slice(0, 80) || null, balance: null, isRefund: /refund/.test(word), narration: '', bank: acc?.[1] ? bankFromStatement(acc[1]) : null, last4: acc?.[2] || null, channel: 'UPI' });
  }
  return { kind: rows.length ? 'app' : 'empty', app, rows, unsure: 0, skipped, proof: { checked: 0, wrong: [] }, bank: null, last4: null };
}
