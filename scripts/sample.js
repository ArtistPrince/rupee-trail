// Made-up payments for the demo and the pictures. Every name, number and amount is invented.
import { takeMessage, takeStatement } from '../server/ingest.js';
import { addDue, saveSplit, matchSplits } from '../server/dues.js';
import { indiaNow, addMonths, daysInMonth } from '../shared/dates.js';

let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const dmy = (d) => `${d.slice(8)}-${d.slice(5, 7)}-${d.slice(2, 4)}`;

export async function fill(db) {
  const today = indiaNow().date, now = today.slice(0, 7); let ref = 610000000000;
  const next = () => String((ref += 1000 + Math.floor(rnd() * 9000)));
  const pnb = (d, t, amt, to, acc = '4821') => [`A/c XX${acc} debited INR ${amt.toFixed(2)} Dt ${dmy(d)} ${t}:09 to ${to} thru UPI:${next()}.Bal INR ${(8000 + rnd() * 30000).toFixed(2)} Not u?-PNB`, d, t];
  const pnbIn = (d, t, amt, from, acc = '4821') => [`Ac XXXXXXXX0000${acc} Credited with Rs.${amt.toFixed(2)} , ${dmy(d)} ${t}:20 thru UPI/${next()} From ${from}/. Aval Bal ${(8000 + rnd() * 30000).toFixed(2)} CR -PNB`, d, t];
  const out = [];
  for (let k = 5; k >= 0; k--) {
    const m = addMonths(now, -k), last = k ? daysInMonth(m) : Number(today.slice(8)), D = (n) => `${m}-${String(n).padStart(2, '0')}`, grow = 1 + (5 - k) * 0.035;
    const add = (n, x) => n <= last && out.push(x);
    add(1, [`Your A/c XX4821 is credited with INR 62,000.00 on ${dmy(D(1))} by NEFT from BLUEPEAK SOFTWARE Ref BLUEN5202612${1000 + k} SALARY. Bal INR 71,240.00 -PNB`, D(1), '09:40']);
    add(2, pnb(D(2), '10:05', 14500, 'HOUSE RENT SURESH')); add(3, pnb(D(3), '20:14', 179, 'SPOTIFY INDIA')); add(4, pnb(D(4), '11:30', 799, 'ACT FIBERNET')); add(5, pnb(D(5), '18:22', 1180 + Math.floor(rnd() * 420), 'BESCOM')); add(6, pnb(D(6), '09:12', 299, 'AIRTEL PREPAID')); add(8, pnb(D(8), '08:30', 1500, 'LAKSHMI MAID'));
    add(5, [`ICICI Bank Acct XX307 debited for Rs 5000.00 on ${dmy(D(5))}; GROWW MUTUAL FUND credited. UPI:${next()}.`, D(5), '10:00']); add(10, [`ICICI Bank Acct XX307 debited for Rs 2500.00 on ${dmy(D(10))}; ZERODHA BROKING credited. UPI:${next()}.`, D(10), '10:00']);
    for (let d = 1; d <= last; d++) {
      const t = (h) => `${String(h).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}`;
      if (rnd() < 0.42 * grow) out.push(pnb(D(d), t(20), Math.round(180 + rnd() * 320), rnd() < 0.55 ? 'SWIGGY' : 'ZOMATO'));
      if (rnd() < 0.3) out.push(pnb(D(d), t(18), Math.round(150 + rnd() * 600), rnd() < 0.7 ? 'BLINKIT' : 'ZEPTO'));
      if (rnd() < 0.45) out.push(pnb(D(d), t(9), Math.round(40 + rnd() * 130), 'RAPIDO BIKE'));
      if (rnd() < 0.5) out.push(pnb(D(d), t(16), [15, 20, 30, 40][Math.floor(rnd() * 4)], 'SRI SAI TEA STALL'));
      if (rnd() < 0.06) out.push(pnb(D(d), t(19), Math.round(400 + rnd() * 1800), ['AMAZON', 'MYNTRA', 'DECATHLON'][Math.floor(rnd() * 3)]));
      if (rnd() < 0.1) out.push([`A/c XX7754 debited INR ${Math.round(200 + rnd() * 2600)}.00 Dt ${dmy(D(d))} 12:15:00 to ${['SHARMA KIRANA STORE', 'UPPCL', 'INDIAN OIL PUMP', 'VERMA MEDICAL'][Math.floor(rnd() * 4)]} thru UPI:${next()}.Bal INR 41210.00-PNB`, D(d), '12:15']);
    }
    add(1, [`Your A/c XX7754 is credited with INR 38,000.00 on ${dmy(D(1))} by NEFT from PENSION OFFICE Ref PENSN520261${20000 + k}. Bal INR 52,000.00 -PNB`, D(1), '08:00']);
    [['RAHUL SHARMA', 4], ['SNEHA PATIL', 5], ['VIKAS RAO', 6], ['ADITYA NAIR', 7], ['POOJA MEHTA', 9]].forEach(([n, d], i) => { if (k || i < 3) add(d, pnbIn(D(d), '21:05', 30, n)); });
  }
  const D = (n) => `${now}-${String(Math.min(n, Number(today.slice(8)))).padStart(2, '0')}`;
  out.push(pnbIn(D(12), '11:20', 5000, 'ROHIT SINGH'), pnb(D(12), '13:02', 5000, 'MANISH GUPTA'), pnb(D(14), '20:40', 2000, 'AMAN VERMA'), pnb(D(15), '21:10', 1840, 'BARBEQUE NATION'), pnbIn(D(16), '10:10', 460, 'NEHA KAPOOR'), pnb(D(18), '15:22', 2499, 'BOAT LIFESTYLE'), pnb(D(20), '17:30', 640, 'KIRAN TRADERS'), pnb(D(21), '12:00', 350, '9000000123@ybl'), [`Refund of Rs.899.00 from MYNTRA has been credited to your A/c XX4821 on ${dmy(D(19))}. UPI Ref ${next()} -PNB`, D(19), '14:00']);
  for (const [text, d, t] of out) await takeMessage(db, text, { receivedAt: new Date(`${d}T${t}:30+05:30`) });
  await db.query("update accounts set owner = 'me' where last4 in ('4821', '307')");
  const [aman] = await db.query("select id from entries where label = 'Aman Verma' and direction = 'out'");
  await addDue(db, { person: 'Aman Verma', entry_id: aman.id, due_on: `${addMonths(now, 1)}-05` });
  await addDue(db, { person: 'Neha Kapoor', amount: 46000, given_on: D(15), note: 'Share of dinner' });
  await saveSplit(db, null, { name: 'Spotify', icon: '🎵', category_id: 'subscriptions', start_month: addMonths(now, -5), members: ['Rahul Sharma', 'Sneha Patil', 'Vikas Rao', 'Aditya Nair', 'Pooja Mehta'].map((name) => ({ name, share: 3000 })) });
  await matchSplits(db, null);
  // One row that might be a repeat, so the question can be seen.
  const [chk] = await db.query("select date, amount from entries where label = 'Kiran Traders'");
  await takeStatement(db, { name: 'sample-statement.pdf', kind: 'bank', bank: 'PNB', last4: '4821', rows: [{ date: chk.date, time: null, amount: Number(chk.amount), direction: 'out', ref: null, balance: null, payee: 'K R ENTERPRISES', vpa: null, narration: 'IMPS K R ENTERPRISES', isRefund: false }] });
}
