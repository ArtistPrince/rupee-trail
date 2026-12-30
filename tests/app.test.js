import { periodOf, periodName, periodStart, periodEnd, billDates, billPeriod } from '../shared/periods.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';
import { takeMessage } from '../server/ingest.js';
import { dailyReminders } from '../server/push.js';
import { remindersFor, listSplits, matchSplits } from '../server/dues.js';
import { indiaNow, addDays, addMonths } from '../shared/dates.js';

let s; const today = indiaNow().date, M = addMonths(today.slice(0, 7), -1); // last month, so every date is in the past
const D = (n) => `${M}-${String(n).padStart(2, '0')}`;
const dmy = (d) => `${d.slice(8)}-${d.slice(5, 7)}-${d.slice(2, 4)}`;
const at = (d, t = '12:00') => new Date(`${d}T${t}:00+05:30`);
const pnb = ({ amt, d, t = '10:15:00', ref, acc = '1234', to = '' }) => `A/c XX${acc} debited INR ${amt} Dt ${dmy(d)} ${t} ${to}thru UPI:${ref}.Bal INR 5000.00 Not u?-PNB`;
const pnbIn = ({ amt, d, t = '10:15:00', ref, acc = '1234', from }) => `Ac XXXXXXXX0000${acc} Credited with Rs.${amt} , ${dmy(d)} ${t} thru UPI/${ref} From ${from}/. Aval Bal 6000.00 CR -PNB`;
const sms = (text, d) => takeMessage(s.db, text, { receivedAt: at(d) });
const row = (o) => ({ time: null, ref: null, balance: null, payee: null, vpa: null, narration: '', direction: 'out', ...o });
const upload = (rows, more = {}) => s.ok('POST', '/api/imports', { kind: 'bank', name: 'statement.pdf', bank: 'PNB', last4: '1234', rows, ...more });
const sum = (q = '') => s.ok('GET', `/api/summary?month=${M}${q}`);
const list = (q = '') => s.ok('GET', `/api/entries?month=${M}${q}`);

before(async () => { s = await start(); await s.signIn(); });
after(() => s.stop());
beforeEach(() => s.ok('POST', '/api/erase', { password: process.env.APP_PASSWORD }));

test('a payment seen in SMS, PDF and Excel is counted once', async () => {
  assert.equal((await sms(pnb({ amt: '250.00', d: D(5), ref: '600000000001', to: 'to SWIGGY ' }), D(5))).result, 'added');
  const pdf = await upload([row({ date: D(5), amount: 25000, ref: '600000000001', balance: 500000, narration: 'UPI/DR/600000000001/SWIGGY/YESB/swiggy@yesb' })]);
  assert.deepEqual([pdf.added, pdf.joined], [0, 1]);
  const xls = await upload([row({ date: D(5), amount: 25000, balance: 500000, narration: 'UPI/DR/6000 00000001/SWIGGY' })], { name: 'statement.xls' });
  assert.deepEqual([xls.added, xls.joined], [0, 1]);
  assert.equal((await sum()).now.spent, 25000);
});
test('the same file twice adds nothing', async () => {
  const rows = [row({ date: D(3), amount: 2000, narration: 'TEA' }), row({ date: D(3), amount: 2000, narration: 'TEA' })];
  assert.equal((await upload(rows)).added, 2);
  const again = await upload(rows);
  assert.deepEqual([again.added, again.joined, again.repeated], [0, 0, 2]);
  assert.equal((await sum()).now.spent, 4000);
});
test('several automations firing for one SMS save it once', async () => {
  const m = pnb({ amt: '99.00', d: D(5), ref: '600000000009' });
  const r = await Promise.all([sms(m, D(5)), sms(m, D(5)), sms(m, D(5))]);
  assert.deepEqual(r.map((x) => x.result).sort(), ['added', 'repeated', 'repeated']);
  assert.equal((await list()).length, 1);
});
test('same amount, date and minute but different UPI references stay two payments', async () => {
  await sms(pnb({ amt: '10.00', d: D(5), ref: '600000000011' }), D(5));
  await sms(pnb({ amt: '10.00', d: D(5), ref: '600000000012' }), D(5));
  assert.equal((await list()).length, 2);
});
test('no reference anywhere: same amount, date and time is one', async () => {
  await sms(`Rs.75.00 debited from A/c XX1234 on ${dmy(D(5))} 10:15 -PNB`, D(5));
  const r = await upload([row({ date: D(5), time: '10:15', amount: 7500, narration: 'SHOP' })]);
  assert.equal(r.joined, 1);
});
test('no reference and a clearly different time is two', async () => {
  await sms(`Rs.75.00 debited from A/c XX1234 on ${dmy(D(5))} 10:15 -PNB`, D(5));
  assert.equal((await upload([row({ date: D(5), time: '18:40', amount: 7500, narration: 'SHOP' })])).added, 1);
});
test('money in and money out of the same amount and minute stay separate', async () => {
  await sms(pnb({ amt: '500.00', d: D(5), ref: '600000000021', to: 'to ANITA ' }), D(5));
  await sms(pnbIn({ amt: '500.00', d: D(5), ref: '600000000022', from: 'ROHIT SINGH' }), D(5));
  const x = await sum();
  assert.equal(x.now.spent, 50000); assert.equal(x.now.earned, 50000);
});
test('two equal teas on one day in both SMS and statement stay two', async () => {
  await sms(`Rs.20.00 debited from A/c XX1234 on ${dmy(D(6))} 09:00 -PNB`, D(6));
  await sms(`Rs.20.00 debited from A/c XX1234 on ${dmy(D(6))} 17:00 -PNB`, D(6));
  const r = await upload([row({ date: D(6), amount: 2000, narration: 'TEA', balance: 9000 }), row({ date: D(6), amount: 2000, narration: 'TEA', balance: 7000 })]);
  assert.deepEqual([r.joined, r.added], [2, 0]);
  assert.equal((await sum()).now.spent, 4000);
});
test('an unclear match is asked about, held out of the total, and both answers work', async () => {
  for (const same of [true, false]) {
    await s.ok('POST', '/api/erase', { password: process.env.APP_PASSWORD });
    await sms(`Rs.300.00 debited from A/c XX1234 on ${dmy(D(5))} 10:15 to RAMESH KUMAR -PNB`, D(5));
    const r = await upload([row({ date: D(5), amount: 30000, payee: 'SUNITA DEVI', narration: 'IMPS SUNITA DEVI' })]);
    assert.equal(r.asked, 1);
    assert.equal((await sum()).now.spent, 30000);
    const t = await s.ok('GET', '/api/todo');
    await s.ok('POST', `/api/asks/${t.asks[0].id}`, { same_as: same ? t.asks[0].others[0].id : null });
    assert.equal((await sum()).now.spent, same ? 30000 : 60000);
  }
});
test('a wrong join can be split', async () => {
  await sms(`Rs.75.00 debited from A/c XX1234 on ${dmy(D(5))} 10:15 -PNB`, D(5));
  await upload([row({ date: D(5), amount: 7500, narration: 'SHOP' })]);
  const [e] = await list(); const full = await s.ok('GET', `/api/entries/${e.id}`);
  assert.equal(full.facts.length, 2);
  await s.ok('POST', `/api/facts/${full.facts[1].id}/split`);
  assert.equal((await sum()).now.spent, 15000);
});
test('a removed payment stays removed when its statement comes', async () => {
  await sms(pnb({ amt: '40.00', d: D(5), ref: '600000000031' }), D(5));
  await s.ok('DELETE', `/api/entries/${(await list())[0].id}`);
  await upload([row({ date: D(5), amount: 4000, ref: '600000000031' })]);
  assert.equal((await list()).length, 0);
});
test('each bank account gets its own place, and any can be switched off', async () => {
  await sms(pnb({ amt: '100.00', d: D(5), ref: '600000000041' }), D(5));
  await sms(pnb({ amt: '900.00', d: D(5), ref: '600000000042', acc: '9876' }), D(5));
  await sms(`ICICI Bank Acct XX555 debited for Rs 50.00 on ${dmy(D(5))}; ZOMATO credited. UPI:600000000043.`, D(5));
  const { accounts } = await s.ok('GET', '/api/base');
  assert.deepEqual(accounts.map((a) => `${a.bank} ${a.last4}`).sort(), ['ICICI 555', 'PNB 1234', 'PNB 9876']);
  assert.equal((await sum()).now.spent, 105000);
  const dad = accounts.find((a) => a.last4 === '9876');
  await s.ok('PATCH', `/api/accounts/${dad.id}`, { owner: 'father' });
  assert.equal((await sum(`&off=${dad.id}`)).now.spent, 15000);
  assert.equal((await list(`&off=${dad.id}`)).length, 2);
});
test('money moved between two of the accounts is neither spending nor earning', async () => {
  await sms(pnb({ amt: '2000.00', d: D(5), ref: '600000000051' }), D(5));
  await sms(pnbIn({ amt: '2000.00', d: D(5), ref: '600000000051', acc: '7777', from: 'SELF TRANSFER' }), D(5));
  let x = await sum(); assert.deepEqual([x.now.spent, x.now.earned], [0, 0]);
  const { accounts } = await s.ok('GET', '/api/base'); const a = accounts.find((y) => y.last4 === '7777');
  // Father to son: with the father's account off, the money really did arrive from outside.
  x = await sum(`&off=${accounts.find((y) => y.last4 === '1234').id}`); assert.equal(x.now.earned, 200000);
  // Both marked as the same person's: never counted, whichever is switched off.
  for (const y of accounts) await s.ok('PATCH', `/api/accounts/${y.id}`, { owner: 'me' });
  x = await sum(`&off=${a.id}`); assert.equal(x.now.spent, 0);
});
test('a refund lowers spending in its category and is not earning', async () => {
  await sms(pnb({ amt: '1000.00', d: D(5), ref: '600000000061', to: 'to MYNTRA ' }), D(5));
  await sms(`Refund of Rs.400.00 from MYNTRA has been credited to your A/c XX1234 on ${dmy(D(6))}. UPI Ref 600000000062 -PNB`, D(6));
  const x = await sum();
  assert.deepEqual([x.now.spent, x.now.earned, x.now.back], [60000, 0, 40000]);
});
test('a failed payment that bounces straight back cancels itself', async () => {
  await sms(pnb({ amt: '700.00', d: D(5), ref: '600000000071', to: 'to ZOMATO ' }), D(5));
  await sms(`Rs 700.00 debited from A/c XX1234 on ${dmy(D(5))} has been reversed. UPI Ref 600000000071 -PNB`, D(5));
  const x = await sum(); assert.deepEqual([x.now.spent, x.now.earned], [0, 0]);
});
test('dragging money in onto an expense cancels equal amounts to zero and leaves the rest', async () => {
  await sms(pnbIn({ amt: '5000.00', d: D(5), ref: '600000000081', from: 'ROHIT SINGH' }), D(5));
  await sms(pnb({ amt: '5000.00', d: D(5), ref: '600000000082', to: 'to MANISH GUPTA ' }), D(5));
  await sms(pnb({ amt: '800.00', d: D(5), ref: '600000000083', to: 'to KIRAN ' }), D(5));
  await sms(pnbIn({ amt: '1000.00', d: D(5), ref: '600000000084', from: 'DEEPAK' }), D(5));
  const l = await list(); const by = (n) => l.find((e) => e.label?.startsWith(n)).id;
  const o = await s.ok('POST', '/api/offsets', { in_id: by('Rohit'), out_id: by('Manish') });
  assert.equal(o.amount, 500000);
  let x = await sum(); assert.deepEqual([x.now.spent, x.now.earned], [80000, 100000]);
  await s.ok('POST', '/api/offsets', { in_id: by('Deepak'), out_id: by('Kiran') });
  x = await sum(); assert.deepEqual([x.now.spent, x.now.earned], [0, 20000]);
  await s.ok('DELETE', `/api/offsets/${o.id}`);
  x = await sum(); assert.deepEqual([x.now.spent, x.now.earned], [500000, 520000]);
  assert.equal((await s.call('POST', '/api/offsets', { in_id: by('Manish'), out_id: by('Rohit') })).status, 400);
});
test('labels are remembered for the same person, past and future', async () => {
  await sms(pnb({ amt: '100.00', d: D(4), ref: '600000000091', to: 'to RAKESH YADAV ' }), D(4));
  await sms(pnb({ amt: '120.00', d: D(5), ref: '600000000092', to: 'to RAKESH YADAV ' }), D(5));
  const [e] = await list();
  const r = await s.ok('PATCH', `/api/entries/${e.id}`, { label: 'Milk', category_id: 'groceries', remember: true });
  assert.equal(r.also, 1);
  await sms(pnb({ amt: '130.00', d: D(6), ref: '600000000093', to: 'to RAKESH YADAV ' }), D(6));
  assert.deepEqual((await list()).map((x) => [x.label, x.category_id]), Array(3).fill(['Milk', 'groceries']));
});
test('an investment account sends its money to Investments; saved = earned - spent - invested', async () => {
  await sms(`Your A/c XX1234 is credited with INR 50,000.00 on ${dmy(D(1))} by NEFT from ACME LTD Ref PUNBN52026120112345 SALARY -PNB`, D(1));
  await sms(pnb({ amt: '10000.00', d: D(2), ref: '600000000101', to: 'to LANDLORD RENT ' }), D(2));
  await sms(pnb({ amt: '5000.00', d: D(3), ref: '600000000102', acc: '4444' }), D(3));
  const { accounts } = await s.ok('GET', '/api/base');
  await s.ok('PATCH', `/api/accounts/${accounts.find((a) => a.last4 === '4444').id}`, { is_invest: true });
  const x = await sum();
  assert.deepEqual([x.now.earned, x.now.spent, x.now.flat, x.now.invested, x.now.saved], [5000000, 1000000, 1000000, 500000, 3500000]);
});
test('a due leaves spending, and clearing it with the returned money leaves earning too', async () => {
  await sms(pnb({ amt: '2000.00', d: D(3), ref: '600000000111', to: 'to AMAN VERMA ' }), D(3));
  const [e] = await list();
  await s.ok('POST', '/api/dues', { person: 'Aman Verma', entry_id: e.id, due_on: addDays(D(3), 10) });
  assert.equal((await sum()).now.spent, 0);
  await sms(pnbIn({ amt: '2000.00', d: D(9), ref: '600000000112', from: 'AMAN VERMA' }), D(9));
  let { dues } = await s.ok('GET', '/api/dues');
  assert.equal(dues[0].left, 200000); assert.equal(dues[0].match.amount, 200000);
  await s.ok('POST', `/api/dues/${dues[0].id}/clear`, { entry_id: dues[0].match.id });
  const x = await sum(); assert.deepEqual([x.now.spent, x.now.earned], [0, 0]);
  ({ dues } = await s.ok('GET', '/api/dues')); assert.equal(dues[0].status, 'cleared');
  await s.ok('DELETE', `/api/dues/${dues[0].id}`);
  const y = await sum(); assert.deepEqual([y.now.spent, y.now.earned], [200000, 200000]);
});
test('part of a payment can be due, and part of a due can be paid', async () => {
  await sms(pnb({ amt: '1000.00', d: D(3), ref: '600000000121', to: 'to PIZZA HUT ' }), D(3));
  const [e] = await list();
  const { id } = await s.ok('POST', '/api/dues', { person: 'Neha', entry_id: e.id, amount: 60000 });
  assert.equal((await sum()).now.spent, 40000);
  assert.equal((await s.call('POST', '/api/dues', { person: 'Ravi', entry_id: e.id, amount: 50000 })).status, 400);
  assert.equal((await s.ok('POST', `/api/dues/${id}/clear`, { amount: 20000 })).left, 40000);
});
test('the Spotify split ticks people off by name and leaves only your own share as spending', async () => {
  await sms(pnb({ amt: '180.00', d: D(2), ref: '600000000131', to: 'to SPOTIFY INDIA ' }), D(2));
  await sms(pnbIn({ amt: '30.00', d: D(4), ref: '600000000132', from: 'RAHUL SHARMA' }), D(4));
  const names = ['Rahul', 'Sneha', 'Vikas', 'Aditya', 'Pooja'];
  await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: M, members: names.map((name) => ({ name, share: 3000 })) });
  await sms(pnbIn({ amt: '30.00', d: D(5), ref: '600000000133', from: 'SNEHA PATEL' }), D(5));
  await sms(pnbIn({ amt: '45.00', d: D(5), ref: '600000000134', from: 'VIKAS RAO' }), D(5)); // not his share
  await matchSplits(s.db, null);
  let [sp] = (await s.ok('GET', '/api/dues')).splits;
  assert.deepEqual(sp.members.filter((m) => m.paid[M]).map((m) => m.name), ['Rahul', 'Sneha']);
  assert.equal((await sum()).now.spent, 12000);
  // Aditya pays from an account with only a phone number: matched by hand once, then by itself.
  await sms(pnbIn({ amt: '30.00', d: D(6), ref: '600000000135', from: '9000000001@ybl' }), D(6));
  const e = (await list('&direction=in')).find((x) => x.vpa); const adi = sp.members.find((m) => m.name === 'Aditya');
  await s.ok('POST', `/api/members/${adi.id}/paid`, { month: M, entry_id: e.id });
  await sms(pnbIn({ amt: '30.00', d: D(8), ref: '600000000136', from: '9000000001@ybl' }), D(8)); await matchSplits(s.db, null);
  [sp] = await listSplits(s.db);
  // The UPI ID is remembered, and paying twice in one month doesn't tick the next.
  const again = sp.members.find((m) => m.name === 'Aditya'); assert.ok(again.keys.includes('vpa:9000000001@ybl')); assert.deepEqual(Object.keys(again.paid), [M]);
  // A wrong tick can be undone and doesn't come back.
  const rahul = sp.members[0]; await s.ok('DELETE', `/api/members/${rahul.id}/paid/${M}`); await matchSplits(s.db, null);
  assert.equal((await listSplits(s.db))[0].members[0].paid[M], undefined);
});
test('reminders: 3 days before a due date, month end for a split, and never twice', async () => {
  await s.ok('POST', '/api/dues', { person: 'Aman', amount: 50000, given_on: '2027-01-02', due_on: '2027-01-20' });
  await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: M, members: [{ name: 'Rahul', share: 3000 }] });
  const keys = async (d) => (await remindersFor(s.db, d)).map((r) => r.key.split(':')[0] + (r.key.endsWith('before') ? '-before' : ''));
  assert.deepEqual(await keys('2027-01-16'), []);
  assert.deepEqual(await keys('2027-01-17'), ['due-before']);
  assert.deepEqual(await keys('2027-01-20'), ['due']);
  assert.deepEqual(await keys('2027-01-31'), ['split']);
  assert.deepEqual((await keys('2027-02-01')).sort(), ['dues-month', 'split']);
  await s.db.query("insert into push_devices (endpoint, keys) values ('https://web.push.apple.com/x', '{}'::jsonb) on conflict do nothing");
  const got = []; const send = async (d, body) => got.push(JSON.parse(body).title);
  assert.equal(await dailyReminders(s.db, '2027-01-17', send), 1);
  assert.equal(await dailyReminders(s.db, '2027-01-18', send), 0);
  assert.deepEqual(got, ['Aman owes you ₹500']);
});
test('finishing a month clears stored texts and keeps the numbers and duplicate check', async () => {
  await upload([row({ date: D(5), amount: 25000, ref: '600000000141', narration: 'UPI/DR/600000000141/SWIGGY' })]);
  await sms('Dear customer your account has been debited, please check your PNB passbook', today);
  assert.equal((await s.ok('GET', '/api/todo')).unread.length, 1);
  assert.equal((await s.ok('POST', `/api/months/${M}/close`)).cleared, 1);
  assert.equal((await s.ok('POST', `/api/months/${today.slice(0, 7)}/close`)).cleared, 1);
  assert.equal((await s.db.query('select count(*)::int as n from facts where narration is not null'))[0].n, 0);
  assert.equal((await sms(pnb({ amt: '250.00', d: D(5), ref: '600000000141' }), D(5))).result, 'joined');
  assert.equal((await sum()).now.spent, 25000);
});
test('old months come in from a statement and land in the right month', async () => {
  const jul = `${addMonths(M, -5)}-14`;
  await upload([row({ date: jul, amount: 11100, narration: 'OLD' }), row({ date: D(5), amount: 22200, narration: 'NEW' })]);
  const x = await sum();
  assert.equal(x.now.spent, 22200); assert.equal(x.months.find((m) => m.month === addMonths(M, -5)).spent, 11100);
});
test('OTPs and personal messages leave nothing behind', async () => {
  for (const m of ['482913 is your OTP for Rs 500 on A/c XX1234 -PNB', 'bhai Rs. 500 credited kar diye']) assert.equal((await sms(m, today)).result, 'ignored');
  for (const t of ['entries', 'facts', 'unread', 'accounts']) assert.equal((await s.db.query(`select count(*)::int as n from ${t}`))[0].n, 0, t);
});
test('deleting an upload takes back only what it alone added', async () => {
  await sms(pnb({ amt: '60.00', d: D(5), ref: '600000000151' }), D(5));
  const r = await upload([row({ date: D(5), amount: 6000, ref: '600000000151' }), row({ date: D(6), amount: 7000 })]);
  assert.equal((await s.ok('DELETE', `/api/imports/${r.importId}`)).removed, 1);
  assert.equal((await sum()).now.spent, 6000);
});

test('the phone key can add but never read, and everything else needs the password', async () => {
  const { key } = await s.ok('POST', '/api/phone-keys', { name: 'iPhone' });
  s.signOut();
  const auth = { authorization: `Bearer ${key}` };
  const m = pnb({ amt: '10.00', d: today, ref: '600000000161' });
  assert.deepEqual((await s.call('POST', '/api/sms', { message: m, sender: 'VM-PNBSMS-S' }, auth)).data, { ok: true });
  assert.equal((await s.call('POST', '/api/sms', m, { ...auth, 'content-type': 'text/plain' })).status, 200);
  assert.equal((await s.call('POST', '/api/sms', { message: 'Rupee Trail test' }, auth)).data.note, 'Connected');
  for (const h of [{}, { authorization: 'Bearer rt_wrong' }, { authorization: `Bearer rt_${'a'.repeat(43)}` }]) assert.equal((await s.call('POST', '/api/sms', { message: m }, h)).status, 401);
  for (const p of ['/api/summary', '/api/entries', '/api/base', '/api/export.csv', '/api/phone-keys', '/api/dues']) assert.equal((await s.call('GET', p, undefined, auth)).status, 401, p);
  await s.signIn();
  assert.equal((await s.call('POST', '/api/months/2026-12/close', {}, { 'x-rupee-trail': '' })).status, 403);
  assert.equal((await s.ok('GET', `/api/entries?day=${today}`)).length, 1);
  const stored = JSON.stringify(await s.root.query('select * from diary.phone_keys')); assert.ok(!stored.includes(key));
});
test('wrong passwords are limited', async () => {
  s.signOut();
  const tries = []; for (let i = 0; i < 8; i++) tries.push((await s.call('POST', '/api/login', { email: s.email, password: `wrong ${i}` })).status);
  assert.deepEqual(tries, [401, 401, 401, 401, 401, 401, 429, 429]);
  await s.root.query('delete from diary.tries'); await s.signIn();
});
test('a spreadsheet export cannot run a label as a formula', async () => {
  await s.ok('POST', '/api/entries', { direction: 'out', amount: 100, label: '=1+1', date: D(5) });
  assert.match(await s.ok('GET', '/api/export.csv'), /'=1\+1/);
});

test('a theme is saved for every device, and an unknown one is refused', async () => {
  const { THEMES } = await import('../shared/themes.js');
  assert.equal(THEMES.length, 20); assert.equal(new Set(THEMES.map((t) => t.id)).size, 20);
  for (const { id } of THEMES) { await s.ok('POST', '/api/theme', { theme: id }); assert.equal((await s.ok('GET', '/api/base')).theme, id); }
  assert.equal((await s.call('POST', '/api/theme', { theme: 'nope' })).status, 400);
  assert.equal((await s.ok('GET', '/api/base')).theme, THEMES.at(-1).id);
  await s.ok('POST', '/api/theme', { theme: 'classic' });
});
test('the spending of each day adds up to the month', async () => {
  await upload([row({ date: D(3), amount: 2000, narration: 'TEA' }), row({ date: D(3), amount: 45000, narration: 'UPI/SWIGGY' }), row({ date: D(9), amount: 7500, narration: 'SHOP' }), row({ date: D(9), amount: 90000, direction: 'in', narration: 'SALARY' })]);
  const r = await sum(), day = (d) => ['flat', 'normal', 'extra', 'unsorted'].reduce((n, k) => n + (d[k] || 0), 0);
  assert.equal(r.days.reduce((n, d) => n + day(d), 0), r.now.spent); assert.equal(day(r.days[2]), 47000); assert.equal(day(r.days[8]), 7500);
});
test('dues of one person are paid together, oldest first, and an undo takes back only that payment', async () => {
  const a = (await s.ok('POST', '/api/dues', { person: 'Karan', amount: 70000, given_on: D(1) })).id, b = (await s.ok('POST', '/api/dues', { person: ' karan ', amount: 20000, given_on: D(2) })).id, c = (await s.ok('POST', '/api/dues', { person: 'Meena', amount: 5000, given_on: D(2) })).id;
  const left = async () => { const { dues } = await s.ok('GET', '/api/dues'); return [a, b, c].map((i) => dues.find((d) => d.id === i).left); };
  await sms(pnbIn({ amt: '900.00', d: D(4), ref: '600000000191', from: 'KARAN' }), D(4));
  const { dues } = await s.ok('GET', '/api/dues'); assert.equal(dues.find((d) => d.id === a).match.amount, 90000, 'one payment for both is recognised');
  assert.equal((await s.ok('POST', '/api/dues/clear', { ids: [a, b], amount: 10000 })).left, 80000);
  assert.deepEqual(await left(), [60000, 20000, 5000]);
  const r = await s.ok('POST', '/api/dues/clear', { ids: [b, a], entry_id: dues.find((d) => d.id === a).match.id });
  assert.equal(r.left, 0); assert.deepEqual(await left(), [0, 0, 5000]);
  await s.ok('POST', '/api/dues/undo', { payments: r.payments });
  assert.deepEqual(await left(), [60000, 20000, 5000], 'the ₹100 paid earlier stays');
  assert.equal((await s.call('POST', '/api/dues/clear', { ids: [a, c], amount: 100 })).status, 400);
  assert.equal((await s.call('POST', '/api/dues/clear', { ids: [] })).status, 400);
});

test('cash counts in the month, never in a bank, and is never taken for a bank payment', async () => {
  await sms(pnb({ amt: '100.00', d: D(4), ref: '600000000401' }), D(4));
  const [bank] = (await s.ok('GET', '/api/base')).accounts, of = (x, i) => x.accounts.find((a) => a.id === i), before = await sum();
  await s.ok('POST', '/api/entries', { direction: 'out', amount: 50000, label: 'Vegetables', date: D(5), category_id: 'groceries', cash: true, account_id: bank.id });
  await s.ok('POST', '/api/entries', { direction: 'in', amount: 20000, label: 'Old books', date: D(5), cash: true });
  let now = await sum();
  assert.deepEqual([now.now.spent - before.now.spent, now.now.earned - before.now.earned], [50000, 20000]);
  assert.deepEqual([of(now, bank.id).spent, of(now, bank.id).earned], [of(before, bank.id).spent, of(before, bank.id).earned]);
  assert.equal((await s.ok('GET', '/api/base')).accounts[0].balance.balance, bank.balance.balance);
  // The same amount on the same day from the bank is a second payment.
  const up = await upload([row({ date: D(5), amount: 50000, narration: 'UPI/DR/SOMEONE' })]);
  assert.deepEqual([up.added, up.joined, up.asked], [1, 0, 0]);
  now = await sum(); assert.equal(now.now.spent - before.now.spent, 100000);
  assert.equal((await list('&account=none')).filter((e) => e.channel === 'Cash').length, 2);
  // Added by hand as a bank payment, it still joins its statement row, as before.
  await s.ok('POST', '/api/entries', { direction: 'out', amount: 70000, label: 'Shoes', date: D(8), account_id: bank.id });
  const two = await upload([row({ date: D(8), amount: 70000, narration: 'POS' })], { name: 'b.pdf' });
  assert.deepEqual([two.added, two.joined], [0, 1]);
});

test('each month shows the balance it closed with', async () => {
  const P = addMonths(M, -1), p = (n) => `${P}-${String(n).padStart(2, '0')}`, of = async (m) => (await s.ok('GET', `/api/balances?month=${m}`)).map((b) => [b.balance, b.date]);
  await upload([row({ date: p(3), amount: 10000, balance: 90000 }), row({ date: p(20), amount: 20000, balance: 70000 }), row({ date: p(20), amount: 30000, balance: 40000 })]);
  await sms(pnb({ amt: '100.00', d: D(9), ref: '600000000501' }), D(9));
  assert.deepEqual(await of(P), [[40000, p(20)]]);
  assert.deepEqual(await of(M), [[500000, D(9)]]);
  assert.deepEqual(await of(addMonths(P, -1)), []);
  assert.deepEqual((await s.ok('GET', '/api/base')).accounts[0].balance, { id: (await s.ok('GET', '/api/base')).accounts[0].id, balance: 500000, date: D(9) });
  assert.equal((await s.call('GET', '/api/balances?month=abc')).status, 400);
});

test('stats add each month up day by day, and match the month itself', async () => {
  const P = addMonths(M, -1), T = addMonths(M, 1);
  await s.ok('POST', '/api/entries', { direction: 'out', amount: 10000, label: 'A', date: `${P}-02`, category_id: 'groceries' });
  await s.ok('POST', '/api/entries', { direction: 'out', amount: 5000, label: 'B', date: `${P}-10`, category_id: 'groceries' });
  await s.ok('POST', '/api/entries', { direction: 'in', amount: 90000, label: 'C', date: D(3) });
  await s.ok('POST', '/api/entries', { direction: 'out', amount: 7000, label: 'D', date: D(28), category_id: 'groceries' });
  const r = await s.ok('GET', `/api/stats?from=${addMonths(T, -5)}&to=${T}`), [p, m, t] = r.months.slice(-3);
  assert.deepEqual([r.months.length, r.first, p.month, m.month, t.month], [6, P, P, M, T]);
  assert.deepEqual([p.running[0], p.running[1], p.running[8], p.running[9], p.running.at(-1), p.spent], [0, 10000, 10000, 15000, 15000, 15000]);
  assert.deepEqual([m.earned, m.spent, m.saved, m.running.at(-1)], [90000, 7000, 83000, (await sum()).now.spent]);
  assert.equal(t.running.length, Number(today.slice(8)));
  // Months still to come are left out, and too wide a range is refused.
  assert.equal((await s.ok('GET', `/api/stats?from=${T}&to=${addMonths(T, 3)}`)).months.length, 1);
  assert.equal((await s.call('GET', `/api/stats?from=${addMonths(T, -12)}&to=${T}`)).status, 400);
});

test('what you owe a friend is settled against what they owe you, and undoing either side corrects both', async () => {
  const due = (amount, d, person = 'Shwetank Mishra') => s.ok('POST', '/api/dues', { person, amount, given_on: d }).then((r) => r.id), owe = (amount, d, person = 'shwetank  mishra') => s.ok('POST', '/api/owes', { person, amount, given_on: d }).then((r) => r.id);
  const see = async () => { const { dues, owes } = await s.ok('GET', '/api/dues'), f = (l, ids) => ids.map((i) => l.find((x) => x.id === i)).map((x) => x && [x.left, x.status, x.settled]); return [f(dues, [a, b]), f(owes, [x])]; };
  // They owe more: yours is cleared, theirs goes down, oldest first.
  const a = await due(60000, D(1)), b = await due(840000, D(2)), x = await owe(100000, D(3));
  const r = await s.ok('POST', '/api/owes/settle', { owes: [x], dues: [b, a] });
  assert.deepEqual([r.amount, r.youOwe, r.owedToYou], [100000, 0, 800000]);
  const after = [[[0, 'cleared', 60000], [800000, 'open', 40000]], [[0, 'cleared', 100000]]], fresh = [[[60000, 'open', 0], [840000, 'open', 0]], [[100000, 'open', 0]]];
  assert.deepEqual(await see(), after);
  await s.ok('POST', '/api/owes/undo', { payments: r.payments }); assert.deepEqual(await see(), fresh);
  await s.ok('POST', '/api/owes/settle', { owes: [x], dues: [a, b] }); await s.ok('POST', `/api/owes/${x}/reopen`); assert.deepEqual(await see(), fresh);
  // Reopening only one of their dues gives back only its part.
  await s.ok('POST', '/api/owes/settle', { owes: [x], dues: [a, b] }); await s.ok('POST', `/api/dues/${a}/reopen`);
  assert.deepEqual(await see(), [[[60000, 'open', 0], [800000, 'open', 40000]], [[60000, 'open', 40000]]]);
  await s.ok('DELETE', `/api/owes/${x}`); assert.deepEqual(await see(), [fresh[0], [undefined]]);
  // You owe more: theirs is cleared and yours goes down.
  const c = await due(5000, D(1), 'Neha'), y = await owe(20000, D(1), 'Neha');
  assert.equal((await s.call('POST', '/api/owes/settle', { owes: [y], dues: [a] })).status, 400, 'two different people');
  const q = await s.ok('POST', '/api/owes/settle', { owes: [y], dues: [c] }); assert.deepEqual([q.youOwe, q.owedToYou], [15000, 0]);
  assert.equal((await s.call('POST', '/api/owes/settle', { owes: [y], dues: [c] })).status, 400, 'nothing left on their side');
  // Paying the rest, part in cash and part with a payment that keeps counting as spending.
  assert.equal((await s.ok('POST', '/api/owes/pay', { ids: [y], amount: 4000 })).left, 11000);
  const { id } = await s.ok('POST', '/api/entries', { direction: 'out', amount: 11000, label: 'Neha', date: D(9) }), spent = (await sum()).now.spent;
  const paid = await s.ok('POST', '/api/owes/pay', { ids: [y], entry_id: id }); assert.equal(paid.left, 0); assert.equal((await sum()).now.spent, spent);
  await s.ok('POST', '/api/owes/undo', { payments: paid.payments });
  assert.deepEqual((await s.ok('GET', '/api/dues')).owes.map((o) => [o.left, o.settled]), [[11000, 5000]]);
  await s.ok('PATCH', `/api/owes/${y}`, { person: 'Neha K', due_on: '2027-01-20' });
  assert.deepEqual((await remindersFor(s.db, '2027-01-17')).map((n) => n.title), ['You owe Neha K ₹110']);
  await s.ok('POST', '/api/erase', { password: process.env.APP_PASSWORD }); assert.deepEqual((await s.ok('GET', '/api/dues')).owes, []);
});

test('a suggested payment can be turned down for one person, and the next one is suggested', async () => {
  const a = (await s.ok('POST', '/api/dues', { person: 'Karan', amount: 70000, given_on: D(1) })).id, match = async () => (await s.ok('GET', '/api/dues')).dues.find((d) => d.id === a).match;
  await sms(pnbIn({ amt: '100.00', d: D(4), ref: '600000000601', from: 'KARAN' }), D(4)); await sms(pnbIn({ amt: '200.00', d: D(5), ref: '600000000602', from: 'KARAN' }), D(5));
  const one = await match(); assert.equal(one.amount, 20000);
  await s.ok('POST', `/api/dues/${a}/skip`, { entry_id: one.id }); await s.ok('POST', `/api/dues/${a}/skip`, { entry_id: one.id });
  const two = await match(); assert.equal(two.amount, 10000);
  await s.ok('POST', `/api/dues/${a}/skip`, { entry_id: two.id }); assert.equal(await match(), null);
  await s.ok('POST', '/api/dues', { person: ' karan', amount: 50000, given_on: D(2) }); assert.equal(await match(), null, 'stays turned down for the same person');
  await s.ok('POST', `/api/dues/${a}/skip`, { entry_id: one.id, skip: false }); assert.equal((await match()).id, one.id);
  // It can still be chosen by hand, and turning it down changes no totals.
  assert.equal((await s.ok('POST', `/api/dues/${a}/clear`, { entry_id: two.id })).left, 60000);
  assert.equal((await s.call('POST', `/api/dues/${a}/skip`, { entry_id: a })).status, 400);
});

test('a due shows what has come back for it, and how', async () => {
  const pay = (await s.ok('POST', '/api/entries', { direction: 'out', amount: 500000, label: 'Dinner', date: D(2), category_id: 'groceries' })).id;
  const a = (await s.ok('POST', '/api/dues', { person: 'Karan', amount: 200000, entry_id: pay })).id, o = (await s.ok('POST', '/api/owes', { person: 'Karan', amount: 30000, given_on: D(3) })).id;
  await s.ok('POST', '/api/dues', { person: 'Neha', amount: 100000, entry_id: pay });
  const came = (await s.ok('POST', '/api/entries', { direction: 'in', amount: 50000, label: 'Karan UPI', date: D(4) })).id;
  await s.ok('POST', '/api/owes/settle', { owes: [o], dues: [a] }); await s.ok('POST', `/api/dues/${a}/clear`, { entry_id: came }); await s.ok('POST', `/api/dues/${a}/clear`, { amount: 10000 });
  const got = (await s.ok('GET', `/api/dues/${a}/payments`)).map((p) => [p.amount, p.label, p.settled]).sort((x, y) => x[0] - y[0]);
  assert.deepEqual(got, [[10000, null, false], [30000, null, true], [50000, 'Karan UPI', false]]);
  const e = await s.ok('GET', `/api/entries/${pay}`); assert.deepEqual([e.remaining, e.dues.length], [200000, 2]);
});

test('a shared bill can start on any day, and its payments, dates and reminders follow it', async () => {
  const P = addMonths(M, -1), first = { name: 'Spotify', start_month: P, start_day: 14, members: [{ name: 'Rahul', share: 3000 }] }, got = async () => (await listSplits(s.db))[0];
  const { id } = await s.ok('POST', '/api/splits', first), come = (date, label = 'Rahul') => s.ok('POST', '/api/entries', { direction: 'in', amount: 3000, label, date });
  await come(`${P}-20`); await matchSplits(s.db, null); assert.deepEqual(Object.keys((await got()).members[0].paid), [P]);
  // The 5th belongs to the period that began the month before. That one is paid, and the next hasn't come, so nothing is ticked.
  await come(D(5)); await matchSplits(s.db, null); assert.deepEqual(Object.keys((await got()).members[0].paid), [P]);
  await come(D(15)); await matchSplits(s.db, null); assert.deepEqual(Object.keys((await got()).members[0].paid).sort(), [P, M]);
  const now = await got(); assert.equal(now.months.at(-1), periodOf(indiaNow().date, 14)); assert.equal(now.start_day, 14);
  // Saving without a day keeps it, and changing the day keeps who has paid.
  const members = now.members.map((m) => ({ id: m.id, name: m.name, share: m.share }));
  await s.ok('PATCH', `/api/splits/${id}`, { ...first, start_day: undefined, members }); assert.equal((await got()).start_day, 14);
  await s.ok('PATCH', `/api/splits/${id}`, { ...first, start_day: 10, members }); assert.deepEqual(Object.keys((await got()).members[0].paid).sort(), [P, M]);
  assert.equal((await s.call('PATCH', `/api/splits/${id}`, { ...first, start_day: 32, members })).status, 400);
  await s.ok('DELETE', `/api/splits/${id}`);
  await s.ok('POST', '/api/splits', { ...first, start_month: '2026-12', members: [{ name: 'Sneha', share: 3000 }] });
  const says = async (d) => (await remindersFor(s.db, d)).map((r) => r.title);
  assert.deepEqual(await says('2026-12-31'), []); assert.deepEqual(await says('2027-01-12'), []);
  assert.deepEqual(await says('2027-01-13'), ['Spotify: 1 of 1 still to pay for 14 Dec to 13 Jan']);
  for (const d of ['2027-01-14', '2027-01-20']) assert.deepEqual(await says(d), ['Spotify: 1 of 1 did not pay for 14 Dec to 13 Jan']);
  // The last-day reminder and the summary are each sent once. When all have paid, only the summary comes.
  await s.db.query('delete from push_devices'); await s.db.query("insert into push_devices (endpoint, keys) values ('https://web.push.apple.com/y', '{}'::jsonb)");
  const sent = []; for (const d of ['2027-01-13', '2027-01-14', '2027-01-15']) await dailyReminders(s.db, d, async (x, body) => sent.push(JSON.parse(body).title));
  assert.deepEqual(sent, ['Spotify: 1 of 1 still to pay for 14 Dec to 13 Jan', 'Spotify: 1 of 1 did not pay for 14 Dec to 13 Jan']);
  await s.ok('POST', `/api/members/${(await got()).members[0].id}/paid`, { month: '2026-12' });
  assert.deepEqual(await says('2027-01-13'), []); assert.deepEqual(await says('2027-01-14'), ['Spotify: all paid for 14 Dec to 13 Jan']);
  assert.deepEqual(await says('2027-01-21'), []);
});
test('periods cover every day once, over short months and new years', () => {
  assert.equal(periodName('2026-12', 14), '14 Dec 2026 to 13 Jan 2027'); assert.equal(periodName('2027-01', 14), '14 Jan to 13 Feb 2027'); assert.equal(periodName('2026-12', 1), '1 to 31 Dec 2026');
  assert.equal(periodName('2027-02', 31), '28 Feb to 30 Mar 2027'); assert.equal(periodName('2027-01', 31), '31 Jan to 27 Feb 2027');
  for (const day of [1, 14, 28, 29, 30, 31]) for (let d = '2027-01-01'; d < '2028-04-01'; d = addDays(d, 1)) { const p = periodOf(d, day); assert.ok(periodStart(p, day) <= d && d <= periodEnd(p, day), `${d} ${day}`); }
});

test('a share of a shared bill is always a refund, never earning, whatever category it was given', async () => {
  const [earn] = await s.db.query("select id from categories where grp = 'earning' limit 1");
  await s.ok('POST', '/api/entries', { direction: 'out', amount: 18000, label: 'Spotify', date: D(2), category_id: 'subscriptions' });
  const e = (await s.ok('POST', '/api/entries', { direction: 'in', amount: 3000, label: 'Arjun', date: D(4), category_id: earn.id })).id, before = await sum();
  await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: M, category_id: 'subscriptions', members: [{ name: 'Arjun', share: 3000 }] });
  const check = async () => { const now = await sum(), row = (await list('&direction=in')).find((x) => x.id === e); assert.deepEqual([now.now.earned - before.now.earned, now.now.spent - before.now.spent, row.is_refund, row.category_id], [-3000, -3000, true, 'subscriptions']); assert.ok(!['earning', 'unsorted', 'none'].includes(row.bucket)); };
  await check();
  assert.deepEqual((await s.ok('GET', `/api/entries/${e}`)).bill, { name: 'Spotify', person: 'Arjun' });
  await s.ok('PATCH', `/api/entries/${e}`, { is_refund: false, category_id: earn.id }); await check();
  // Unticked, it is ordinary money in again.
  const m = (await listSplits(s.db))[0].members[0]; await s.ok('DELETE', `/api/members/${m.id}/paid/${M}`);
  assert.equal((await sum()).now.earned, before.now.earned); assert.equal((await s.ok('GET', `/api/entries/${e}`)).bill, null);
});

test("a shared bill finds its own payment, and each friend's share cancels part of it", async () => {
  const { id } = await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: M, category_id: 'subscriptions', members: ['Arjun', 'Rahul'].map((name) => ({ name, share: 3000 })) });
  const out = (label, amount, d) => s.ok('POST', '/api/entries', { direction: 'out', label, amount, date: D(d), category_id: 'subscriptions' }).then((r) => r.id), see = async () => (await s.ok('GET', '/api/dues')).splits[0], rem = async (i) => (await s.ok('GET', `/api/entries/${i}`)).remaining;
  await out('Spotify gift', 500, 1); const bill = await out('SPOTIFY INDIA', 17900, 2), other = await out('Shoes', 90000, 3);
  let sp = await see(); assert.deepEqual([sp.bills[M].id, sp.bills[M].amount], [bill, 17900], 'found by name, and too small a payment is not taken');
  const before = await sum(); await sms(pnbIn({ amt: '30.00', d: D(4), ref: '600000000701', from: 'ARJUN PILLAI' }), D(4));
  await matchSplits(s.db, null); sp = await see(); const sur = sp.members[0], came = sur.paid[M].entry_id;
  assert.ok(came); assert.equal(await rem(bill), 14900); assert.equal(await rem(came), 0);
  let now = await sum(); assert.deepEqual([now.now.spent - before.now.spent, now.now.earned - before.now.earned], [-3000, 0], 'counted once');
  await see(); await matchSplits(s.db, null); assert.equal(await rem(bill), 14900, 'running again changes nothing');
  // Undoing it on the payment unticks the person, and it stays undone.
  const [o] = (await s.ok('GET', `/api/entries/${bill}`)).offsets; assert.equal(o.made_by, 'split');
  await s.ok('DELETE', `/api/offsets/${o.id}`); await matchSplits(s.db, null); assert.equal((await see()).members[0].paid[M], undefined); assert.equal(await rem(bill), 17900);
  await s.ok('POST', `/api/members/${sur.id}/paid`, { month: M, entry_id: came }); assert.equal(await rem(bill), 14900);
  // Another payment can be chosen, or none, and a guess never replaces that.
  await s.ok('POST', `/api/splits/${id}/bill`, { month: M, entry_id: other }); assert.deepEqual([await rem(bill), await rem(other)], [17900, 87000]); assert.equal((await see()).bills[M].id, other);
  await s.ok('POST', `/api/splits/${id}/bill`, { month: M, entry_id: null }); assert.equal((await see()).bills[M], undefined); assert.deepEqual([await rem(other), await rem(came)], [90000, 3000]);
  assert.equal((await s.call('POST', `/api/splits/${id}/bill`, { month: M, entry_id: came })).status, 400);
  await s.ok('POST', `/api/splits/${id}/bill`, { month: M, entry_id: bill });
  // A share already cancelled by hand against the bill is ticked too, and not cancelled twice.
  await sms(pnbIn({ amt: '30.00', d: D(5), ref: '600000000702', from: 'RAHUL SHARMA' }), D(5)); const r = (await list('&direction=in')).find((e) => e.ref === '600000000702').id;
  await s.ok('POST', '/api/offsets', { in_id: r, out_id: bill, amount: 3000 }); await matchSplits(s.db, null);
  assert.equal((await see()).members[1].paid[M].entry_id, r); assert.equal(await rem(bill), 11900);
  now = await sum(); assert.equal(now.now.spent - before.now.spent, -6000);
  // Removing the bill payment frees the shares, and putting it back links it again. Removing the shared bill frees them for good.
  await s.ok('DELETE', `/api/entries/${bill}`); assert.equal((await see()).bills[M], undefined); await s.ok('POST', `/api/entries/${bill}/restore`); assert.equal((await see()).bills[M].id, bill); assert.equal(await rem(bill), 11900);
  await s.ok('DELETE', `/api/splits/${id}`); assert.equal(await rem(bill), 17900);
});
test('each period starts on the day the bill was really paid', async () => {
  const pay = (date, label = 'Spotify', direction = 'out', amount = 17900) => s.ok('POST', '/api/entries', { direction, label, amount, date }).then((r) => r.id);
  await s.db.query('delete from push_devices'); await s.db.query("insert into push_devices (endpoint, keys) values ('https://web.push.apple.com/z', '{}'::jsonb)");
  const ids = []; for (const d of ['2026-10-14', '2026-11-15', '2026-12-14']) ids.push(await pay(d));
  await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: '2026-10', members: [{ name: 'Rahul', share: 3000 }] });
  const see = async () => (await listSplits(s.db))[0]; let sp = await see();
  assert.deepEqual(['2026-10', '2026-11', '2026-12'].map((m) => [sp.bills[m].id, billDates(sp, m)]), [[ids[0], '14 Oct to 14 Nov 2026'], [ids[1], '15 Nov to 13 Dec 2026'], [ids[2], '14 Dec 2026 to 13 Jan 2027']]);
  assert.equal(sp.start_day, 14, 'no date had to be set');
  assert.deepEqual(['2026-11-14', '2026-11-15', '2026-12-13', '2026-12-14', '2027-01-13', '2027-01-14'].map((d) => billPeriod(sp, d)), ['2026-10', '2026-11', '2026-11', '2026-12', '2026-12', '2027-01']);
  // A friend who pays on 14 November pays for the period that began in October.
  const f = await pay('2026-11-14', 'Rahul', 'in', 3000); await matchSplits(s.db, null); assert.equal((await see()).members[0].paid['2026-10'].entry_id, f);
  // January is paid a day later than expected, so December runs a day longer and its summary comes when January starts.
  await pay('2027-01-15'); await s.ok('GET', '/api/dues'); sp = await see(); assert.equal(billDates(sp, '2026-12'), '14 Dec 2026 to 14 Jan 2027');
  const says = []; for (const d of ['2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16']) await dailyReminders(s.db, d, async (x, body) => says.push(`${d} ${JSON.parse(body).title}`));
  assert.deepEqual(says, ['2027-01-14 Spotify: 1 of 1 still to pay for 14 Dec to 14 Jan', '2027-01-15 Spotify: 1 of 1 did not pay for 14 Dec to 14 Jan']);
  // 1 and 31 March are two different months of the bill.
  const [m1, m2] = [await pay('2027-03-01'), await pay('2027-03-31')]; await s.ok('GET', '/api/dues'); sp = await see(); assert.deepEqual([sp.bills['2027-03'].id, sp.bills['2027-04'].id], [m1, m2]);
});
test('a new subscription starts from its first payment, and the next ones to the same payee are linked', async () => {
  const P = addMonths(M, -1), p = (n) => `${P}-${String(n).padStart(2, '0')}`, up = (d, amount, narration) => upload([row({ date: d, amount, narration, payee: 'NFX MEDIA' })], { name: `${d}${amount}.pdf` });
  await up(p(9), 64900, 'POS'); const first = (await s.db.query("select id from entries where direction = 'out' and amount = 64900"))[0].id;
  const body = { name: 'Movies at home', category_id: 'subscriptions', entry_id: first, members: [{ name: 'Rahul', share: 16000 }] }, { id } = await s.ok('POST', '/api/splits', body), see = async () => (await s.ok('GET', '/api/dues')).splits.find((x) => x.id === id);
  let sp = await see(); assert.deepEqual([sp.start_month, sp.start_day, sp.bills[P].id], [P, 9, first]);
  await up(D(5), 500000, 'POS'); assert.equal((await see()).bills[M], undefined, 'the same payee, but a very different amount');
  await up(D(10), 69900, 'POS'); sp = await see(); assert.equal(sp.bills[M].amount, 69900, 'the same payee, at a new price'); assert.equal(billDates(sp, P).startsWith('9 '), true); assert.equal(sp.start_day, 10);
  assert.equal((await s.call('POST', '/api/splits', { ...body, entry_id: id })).status, 400);
  // Only subscriptions look for their payment.
  await s.ok('POST', '/api/entries', { direction: 'out', label: 'Maid', amount: 90000, date: D(3) });
  const maid = await s.ok('POST', '/api/splits', { name: 'Maid', category_id: 'groceries', start_month: M, members: [{ name: 'Neha', share: 30000 }] });
  assert.deepEqual((await s.ok('GET', '/api/dues')).splits.find((x) => x.id === maid.id).bills, {});
});
test('what is left to label is counted for each month, and matches the list on the page', async () => {
  const P = addMonths(M, -1), off = async (q = '') => (await s.ok('GET', `/api/base${q}`)).todo.months;
  const need = async (m) => (await s.ok('GET', `/api/entries?month=${m}`)).filter((e) => e.bucket !== 'none' && e.remaining > 0 && (!e.label || (!e.category_id && !e.is_refund))).length;
  await upload([row({ date: D(2), amount: 11100, narration: 'POS A1' }), row({ date: D(3), amount: 22200, narration: 'POS B2' }), row({ date: `${P}-05`, amount: 33300, narration: 'POS C3' })]);
  assert.deepEqual(await off(), { [M]: 2, [P]: 1 }); assert.deepEqual([await need(M), await need(P)], [2, 1]);
  const e = (await list()).find((x) => x.amount === 11100); await s.ok('PATCH', `/api/entries/${e.id}`, { label: 'Tea', category_id: 'groceries' });
  assert.deepEqual(await off(), { [M]: 1, [P]: 1 }, 'only its own month goes down');
  assert.deepEqual(await off(`?off=${e.account_id}`), {}, 'a bank that is switched off is not counted');
});
test('the log says where each payment came from, once each', async () => {
  const log = (q = '') => s.ok('GET', `/api/logs${q}`);
  const m = pnbIn({ amt: '30.00', d: D(4), ref: '600000000801', from: 'ARJUN PILLAI' });
  await sms(m, D(4)); await sms(m, D(4)); await sms(m.replace('Aval Bal 6000.00', 'Aval Bal 6000.0'), D(4));
  let l = await log(); assert.equal(l.items.length, 1, 'the same payment, told three times'); assert.equal(l.items[0].kind, 'message'); assert.equal(l.items[0].pasted, false); assert.match(l.items[0].at, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  await s.ok('POST', '/api/paste', { text: pnbIn({ amt: '60.00', d: D(5), ref: '600000000802', from: 'RAHUL SHARMA' }) });
  await s.ok('POST', '/api/entries', { direction: 'out', label: 'Tea', amount: 2000, date: D(5), cash: true });
  await upload([row({ date: D(4), amount: 3000, direction: 'in', ref: '600000000801' }), row({ date: D(6), amount: 45000, payee: 'SHOP' })], { name: 'dec.pdf' });
  l = await log(); assert.deepEqual(l.items.map((i) => i.kind), ['statement', 'hand', 'message', 'message']); assert.equal(l.items[2].pasted, true); assert.equal(l.items[3].file, 'dec.pdf'); assert.deepEqual([l.items[0].added, l.items[0].joined], [1, 1]);
  assert.deepEqual((await s.ok('GET', `/api/logs/${l.items[0].id}`)).map((e) => [e.amount, e.by_message]), [[45000, false], [3000, true]]);
  for (const [k, n] of [['message', 2], ['statement', 1], ['hand', 1]]) assert.equal((await log(`?show=${k}`)).items.length, n);
  const part = await log('?limit=2'); assert.deepEqual([part.items.length, part.total], [2, 4]);
  await s.ok('DELETE', `/api/entries/${l.items[3].id}`); assert.equal((await log()).items[3].status, 'removed');
});
test("cancelling a friend's payment against a shared bill by hand ticks that friend", async () => {
  const { id } = await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: M, category_id: 'subscriptions', members: ['Kavya', 'Rahul', 'Sneha', 'Neha'].map((name) => ({ name, share: 3000 })) });
  const pay = (direction, label, amount, d) => s.ok('POST', '/api/entries', { direction, label, amount, date: D(d) }).then((r) => r.id), see = async () => (await s.ok('GET', '/api/dues')).splits[0], who = async (n) => (await see()).members.find((m) => m.name === n);
  const entry = (i) => s.ok('GET', `/api/entries/${i}`), join = (a, b) => s.ok('POST', '/api/offsets', { in_id: a, out_id: b });
  const bill = await pay('out', 'Spotify', 17900, 2), before = await sum();
  // Found by itself, turned down, then cancelled by hand: the last word counts.
  await sms(pnbIn({ amt: '30.00', d: D(4), ref: '600000000901', from: 'KAVYA MENON' }), D(4)); await matchSplits(s.db, null); const p = (await who('Kavya')).paid[M].entry_id;
  await s.ok('DELETE', `/api/offsets/${(await entry(p)).offsets[0].id}`); await matchSplits(s.db, null); assert.equal((await who('Kavya')).paid[M], undefined);
  let r = await join(p, bill); assert.equal(r.bill.person, 'Kavya'); assert.equal((await who('Kavya')).paid[M].entry_id, p); assert.equal((await entry(bill)).remaining, 14900); assert.equal((await entry(p)).remaining, 0);
  assert.equal((await sum()).now.spent - before.now.spent, -3000, 'taken off once');
  // One undo takes back both, and it stays so.
  await s.ok('DELETE', `/api/offsets/${r.id}`); await matchSplits(s.db, null); assert.equal((await who('Kavya')).paid[M], undefined); assert.equal((await entry(bill)).remaining, 17900);
  await join(p, bill); await s.ok('DELETE', `/api/members/${(await who('Kavya')).id}/paid/${M}`); assert.equal((await entry(bill)).remaining, 17900); assert.equal((await who('Kavya')).paid[M], undefined);
  // What was cancelled before this version, with the old refusal still kept, is put right when the page opens.
  await s.db.query("insert into offsets (id, in_id, out_id, amount) values (gen_random_uuid(), $1, $2, 3000)", [p, bill]); assert.equal((await who('Kavya')).paid[M].entry_id, p);
  // Marked as cash first: the payment takes its place. An amount that isn't exactly the share still counts, but less than the share doesn't.
  await s.ok('POST', `/api/members/${(await who('Rahul')).id}/paid`, { month: M }); const h = await pay('in', 'Rahul', 3500, 5); await join(h, bill); assert.equal((await who('Rahul')).paid[M].entry_id, h);
  const few = await pay('in', 'Neha', 1000, 5); await join(few, bill); assert.equal((await who('Neha')).paid[M], undefined);
  // A name that fits nobody is asked about, and then remembered.
  const x = await pay('in', 'Papa Traders', 3000, 6); r = await join(x, bill); assert.deepEqual([r.bill.person, r.bill.unpaid], [null, 2]); assert.deepEqual((await see()).loose.map((e) => e.id).sort(), [few, x].sort());
  await s.ok('POST', `/api/members/${(await who('Sneha')).id}/paid`, { month: M, entry_id: x }); assert.deepEqual((await see()).loose.map((e) => e.id), [few]); assert.equal((await entry(bill)).remaining, 17900 - 3000 - 3500 - 1000 - 3000);
  // Other expenses are left alone.
  const o = await join(await pay('in', 'Sneha', 500, 7), await pay('out', 'Lunch', 900, 7)); assert.equal(o.bill, null); assert.equal((await see()).id, id);
});
test('one payment ticks one month, never a month ahead, however much it was', async () => {
  const P = addMonths(M, -1);
  await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: P, category_id: 'subscriptions', members: ['Kavya', 'Ishita', 'Tanvi'].map((name) => ({ name, share: 3000 })) });
  const pay = (direction, label, amount, d) => s.ok('POST', '/api/entries', { direction, label, amount, date: D(d) }).then((r) => r.id), who = async (n) => (await s.ok('GET', '/api/dues')).splits[0].members.find((m) => m.name === n);
  const months = async (n) => Object.entries((await who(n)).paid).filter(([, p]) => p.entry_id).map(([k]) => k).sort(), entry = (i) => s.ok('GET', `/api/entries/${i}`), join = (a, b, amount) => s.ok('POST', '/api/offsets', { in_id: a, out_id: b, amount });
  const bill = await pay('out', 'Spotify', 17900, 2), p = await pay('in', 'Kavya Menon', 6000, 4); await matchSplits(s.db, null); await matchSplits(s.db, null); assert.deepEqual(await months('Kavya'), [M]); assert.equal((await entry(p)).remaining, 3000, 'the rest is left alone');
  await s.ok('DELETE', `/api/offsets/${(await entry(p)).offsets[0].id}`); assert.deepEqual(await months('Kavya'), []); await join(p, bill); assert.deepEqual(await months('Kavya'), [M]);
  // Marked as paid first: the payment takes the place of the mark, whatever its size.
  await s.ok('POST', `/api/members/${(await who('Ishita')).id}/paid`, { month: M }); const t = await pay('in', 'Ishita', 9000, 5); await join(t, bill); assert.deepEqual(await months('Ishita'), [M]);
  // The extra was for the month before: cancelling part of it against that bill ticks that month.
  const old = await s.ok('POST', '/api/entries', { direction: 'out', label: 'Spotify', amount: 17900, date: `${P}-02` }).then((r) => r.id); await s.ok('GET', '/api/dues');
  const [line] = (await entry(t)).offsets; await s.ok('PATCH', `/api/offsets/${line.id}`, { amount: 3000 }); await join(t, old, 3000); assert.deepEqual(await months('Ishita'), [P, M]); assert.equal((await entry(t)).remaining, 3000);
  // Paying again in a month that is paid ticks nothing else, not even an unpaid month before it.
  for (const d of [6, 7, 8]) { await pay('in', 'Tanvi', 3000, d); await matchSplits(s.db, null); } assert.deepEqual(await months('Tanvi'), [M]);
  // As it was left before: next month ticked by a payment that was turned down for this one. The new version drops the tick and puts it right.
  const m = (await who('Kavya')).id, N = addMonths(M, 1); await s.db.query('update split_payments set month = $2 where member_id = $1', [m, N]); await s.db.query('insert into split_skips (member_id, entry_id) values ($1,$2)', [m, p]); await s.db.query("update offsets set made_by = 'you' where in_id = $1", [p]);
  assert.deepEqual(await months('Kavya'), [M]);
});
test('part of the money can be cancelled, either way, and a shared bill counts only that part', async () => {
  const N = addMonths(M, 1);
  const pay = (direction, label, amount, d) => s.ok('POST', '/api/entries', { direction, label, amount, date: D(d) }).then((r) => r.id), rem = async (i) => (await s.ok('GET', `/api/entries/${i}`)).remaining, off = (a, b, amount) => s.ok('POST', '/api/offsets', { in_id: a, out_id: b, amount });
  const a = await pay('in', 'Asha', 9000, 2), b = await pay('out', 'Dinner', 20000, 2);
  let r = await off(a, b, 3000); assert.deepEqual([r.amount, await rem(a), await rem(b)], [3000, 6000, 17000]); assert.equal((await s.call('POST', '/api/offsets', { in_id: a, out_id: b, amount: 6001 })).status, 400);
  r = await off(a, b, 2000); assert.deepEqual([r.was, await rem(a)], [3000, 4000]); await s.ok('PATCH', `/api/offsets/${r.id}`, { amount: 9000 }); assert.deepEqual([await rem(a), await rem(b)], [0, 11000]);
  assert.equal((await s.call('PATCH', `/api/offsets/${r.id}`, { amount: 9001 })).status, 400); const [line] = (await s.ok('GET', `/api/entries/${a}`)).offsets; assert.equal(line.other_free, 11000);
  // A due can be cleared with part of the money.
  const { id: due } = await s.ok('POST', '/api/dues', { person: 'Ravi', amount: 5000, given_on: D(1) }), v = await pay('in', 'Ravi', 5000, 3); r = await s.ok('POST', '/api/dues/clear', { ids: [due], entry_id: v, amount: 2000 }); assert.deepEqual([r.left, await rem(v)], [3000, 3000]);
  // A shared bill: only its own month is ticked, whatever the amount, and less than a share ticks nothing.
  await s.ok('POST', '/api/splits', { name: 'Spotify', start_month: M, category_id: 'subscriptions', members: ['Ishita', 'Neha'].map((name) => ({ name, share: 3000 })) });
  const months = async (n = 'Ishita') => Object.keys((await s.ok('GET', '/api/dues')).splits[0].members.find((m) => m.name === n).paid).sort();
  const bill = await pay('out', 'Spotify', 17900, 4), t = await pay('in', 'Ishita', 9000, 5); r = await off(t, bill, 3000); assert.deepEqual([await months(), await rem(t), await rem(bill)], [[M], 6000, 14900]);
  const to = async (amount) => { await s.ok('PATCH', `/api/offsets/${r.id}`, { amount }); return [await months(), await rem(t), await rem(bill)]; };
  assert.deepEqual(await to(6000), [[M], 3000, 11900]); assert.deepEqual(await to(9000), [[M], 0, 8900]); assert.deepEqual(await to(1000), [[], 8000, 16900]); assert.deepEqual(await to(3000), [[M], 6000, 14900]);
  await matchSplits(s.db, null); assert.deepEqual([await months(), await rem(t)], [[M], 6000], 'the rest is left for the person to use');
  // The rest can go to the next month's bill, and undoing one leaves the other.
  const next = await s.ok('POST', '/api/entries', { direction: 'out', label: 'Spotify', amount: 17900, date: `${N}-04` }).then((x) => x.id); await s.ok('GET', '/api/dues'); const r2 = await off(t, next, 3000);
  assert.deepEqual([await months(), await rem(t), await rem(bill), await rem(next)], [[M, N], 3000, 14900, 14900]);
  await s.ok('DELETE', `/api/offsets/${r.id}`); assert.deepEqual([await months(), await rem(t), await rem(bill)], [[N], 6000, 17900]); await s.ok('DELETE', `/api/offsets/${r2.id}`); assert.deepEqual([await months(), await rem(t)], [[], 9000]);
  // The next bill doesn't take what is left by itself.
  await off(t, bill, 6000); assert.deepEqual([await months(), await rem(t), await rem(next)], [[M], 3000, 17900]);
});
