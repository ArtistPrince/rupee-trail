import { randomUUID } from 'node:crypto';
import { addDays, addMonths, indiaNow, dayName } from '../shared/dates.js';
import { rupees } from '../shared/money.js';
import { comparePayees, payeeKeys } from '../shared/labels.js';
import { personKey } from '../shared/dues.js';
import { billPeriod, billStart, billEnd, billShort } from '../shared/periods.js';
import { listOwes } from './owes.js';
import { syncBills } from './bills.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });

// ---- Dues: money given to a friend that should come back ----

export async function listDues(db) {
  const dues = await db.query(`select d.*, e.label as entry_label, coalesce((select sum(amount) from due_payments p where p.due_id = d.id), 0)::bigint as paid,
    coalesce((select sum(p.amount) from due_payments p join owe_payments o on o.due_payment_id = p.id where p.due_id = d.id), 0)::bigint as settled
    from dues d left join entries e on e.id = d.entry_id where d.status <> 'dropped' order by d.status desc, coalesce(d.due_on, '9999'), d.given_on desc`);
  const open = dues.filter((d) => d.status === 'open');
  // Money that arrived after the due and looks like it came from the same person.
  const since = open.map((d) => d.given_on).sort()[0];
  const incoming = since ? await db.query(`select e.id, e.date, e.amount, e.label, e.payee, e.vpa from entries e where e.direction = 'in' and e.status = 'ok' and e.date >= $1
    and not exists (select 1 from due_payments p where p.entry_id = e.id) and not exists (select 1 from offsets o where o.in_id = e.id) and not exists (select 1 from split_payments s where s.entry_id = e.id) order by e.date desc limit 300`, [since]) : [];
  const no = new Set(incoming.length ? (await db.query('select person, entry_id from due_skips')).map((x) => `${x.entry_id} ${x.person}`) : []);
  const total = new Map(), first = new Map();
  for (const d of open) { const k = personKey(d.person); total.set(k, (total.get(k) || 0) + Number(d.amount) - Number(d.paid)); if (!first.has(k) || d.given_on < first.get(k)) first.set(k, d.given_on); }
  return dues.map((d) => {
    const left = Number(d.amount) - Number(d.paid), k = personKey(d.person);
    const match = d.status === 'open' ? incoming.find((e) => e.date >= first.get(k) && Number(e.amount) <= total.get(k) && !no.has(`${e.id} ${k}`) && samePerson(d.person, e)) : null;
    return { ...d, amount: Number(d.amount), paid: Number(d.paid), settled: Number(d.settled), left, match: match ? { id: match.id, date: match.date, amount: Number(match.amount), label: match.label || match.payee } : null };
  });
}
const samePerson = (person, e) => comparePayees({ payee: person }, { payee: e.label || e.payee, vpa: null }) === 'same' || comparePayees({ payee: person }, { payee: e.payee, vpa: e.vpa }) === 'same';

export async function addDue(db, b) {
  let given = b.given_on, amount = b.amount;
  if (b.entry_id) {
    const [e] = await db.query("select * from entries where id = $1 and direction = 'out'", [b.entry_id]);
    if (!e) throw bad('Choose a payment that went out.');
    const [{ held }] = await db.query("select coalesce(sum(amount), 0)::bigint as held from dues where entry_id = $1 and status <> 'dropped'", [e.id]);
    given = e.date; amount ||= Number(e.amount) - Number(held);
    if (amount > Number(e.amount) - Number(held)) throw bad(`Only ${rupees(Number(e.amount) - Number(held))} of this payment is free to mark as due.`);
  }
  if (!amount) throw bad('Enter the amount.');
  const id = randomUUID();
  await db.query('insert into dues (id, person, amount, given_on, due_on, note, entry_id) values ($1,$2,$3,$4,$5,$6,$7)', [id, b.person, amount, given || indiaNow().date, b.due_on || null, b.note || null, b.entry_id || null]);
  return { id };
}

/** Clears one due, or all of one person's, oldest first. With an entry, that money leaves Earnings and cancels against them. */
export async function payDue(db, ids, { entry_id, amount } = {}) {
  return db.tx(async (t) => {
    const dues = await t.query("select d.*, coalesce((select sum(amount) from due_payments p where p.due_id = d.id), 0)::bigint as paid from dues d where id = any($1::uuid[]) and status = 'open' order by d.given_on, d.created_at", [[ids].flat()]);
    if (!dues.length) throw bad('This due is already closed.');
    if (new Set(dues.map((d) => personKey(d.person))).size > 1) throw bad('Choose the dues of one person.');
    const left = dues.reduce((n, d) => n + Number(d.amount) - Number(d.paid), 0);
    let take = amount || left, on = indiaNow().date;
    if (entry_id) {
      const [e] = await t.query("select e.*, coalesce((select sum(amount) from due_payments p where p.entry_id = e.id), 0)::bigint + coalesce((select sum(amount) from offsets o where o.in_id = e.id), 0)::bigint as used from entries e where id = $1 and direction = 'in'", [entry_id]);
      if (!e) throw bad('Choose money that came in.');
      take = Math.min(take, Number(e.amount) - Number(e.used)); on = e.date;
    }
    take = Math.min(take, left);
    if (take <= 0) throw bad('That money has already been used for something else.');
    const payments = []; let rest = take;
    for (const d of dues) {
      const owed = Number(d.amount) - Number(d.paid), part = Math.min(owed, rest);
      if (part <= 0) continue;
      const pay = randomUUID(); payments.push(pay); rest -= part;
      await t.query('insert into due_payments (id, due_id, entry_id, amount, paid_on) values ($1,$2,$3,$4,$5)', [pay, d.id, entry_id || null, part, on]);
      if (part === owed) await t.query("update dues set status = 'cleared', cleared_on = $2 where id = $1", [d.id, on]);
    }
    return { ok: true, left: left - take, payments };
  });
}
/** What has come back for one due, newest first. */
export async function duePayments(db, id) {
  const rows = await db.query(`select p.id, p.amount, p.paid_on, p.entry_id, coalesce(e.label, e.payee) as label, exists (select 1 from owe_payments o where o.due_payment_id = p.id) as settled
    from due_payments p left join entries e on e.id = p.entry_id where p.due_id = $1 order by p.paid_on desc, p.id`, [id]);
  return rows.map((p) => ({ ...p, amount: Number(p.amount) }));
}
/** Stops suggesting this money for this person's dues, or allows it again. */
export async function skipMatch(db, dueId, entryId, skip) {
  const [d] = await db.query('select person from dues where id = $1', [dueId]), [e] = await db.query("select id from entries where id = $1 and direction = 'in'", [entryId]);
  if (!d || !e) throw bad('Choose a due and money that came in.');
  await db.query(skip ? 'insert into due_skips (person, entry_id) values ($1,$2) on conflict do nothing' : 'delete from due_skips where person = $1 and entry_id = $2', [personKey(d.person), e.id]);
  return { ok: true };
}
/** Takes back exactly these payments, and leaves any earlier ones. */
export async function undoPay(db, payments) {
  await db.tx(async (t) => {
    const gone = await t.query('delete from due_payments where id = any($1::uuid[]) returning due_id', [payments]);
    await t.query("update dues set status = 'open', cleared_on = null where id = any($1::uuid[]) and status = 'cleared'", [gone.map((g) => g.due_id)]);
  });
  return { ok: true };
}
export async function reopenDue(db, id) {
  await db.tx(async (t) => {
    await t.query('delete from due_payments where due_id = $1', [id]);
    await t.query("update dues set status = 'open', cleared_on = null where id = $1", [id]);
  });
  return { ok: true };
}

// ---- Splits: one bill shared every month, like Spotify ----

export async function listSplits(db) {
  const splits = await db.query('select * from splits where active order by created_at');
  const members = await db.query('select * from split_members where active order by sort, name');
  const pays = await db.query('select p.*, e.date, e.label from split_payments p left join entries e on e.id = p.entry_id');
  const bills = await db.query('select b.split_id, b.month, e.id, e.date, e.amount, e.label from split_bills b join entries e on e.id = b.entry_id');
  const loose = await looseMoney(db), today = indiaNow().date;
  return splits.map((s) => {
    s.bills = Object.fromEntries(bills.filter((b) => b.split_id === s.id).map((b) => [b.month, { id: b.id, date: b.date, amount: Number(b.amount), label: b.label }]));
    const now = billPeriod(s, today), from = s.start_month > now ? now : s.start_month;
    const months = []; for (let m = now; m >= from && months.length < 36; m = addMonths(m, -1)) months.unshift(m);
    return { ...s, months, loose: loose.filter((e) => e.split_id === s.id).map((e) => ({ id: e.id, month: e.bill_month, label: e.label || e.payee || e.vpa, date: e.date, amount: Number(e.cancelled) })), members: members.filter((m) => m.split_id === s.id).map((m) => ({ ...m, share: Number(m.share), paid: Object.fromEntries(pays.filter((p) => p.member_id === m.id).map((p) => [p.month, { id: p.id, entry_id: p.entry_id, date: p.date, amount: Number(p.amount), by: p.made_by, label: p.label }])) })) };
  });
}

export async function saveSplit(db, id, b) {
  return db.tx(async (t) => {
    // A new subscription begins with its first payment, which sets its dates and who it is paid to.
    const [first] = !id && b.entry_id ? await t.query("select id, date, payee, vpa from entries where id = $1 and direction = 'out' and status = 'ok'", [b.entry_id]) : [];
    if (!id && b.entry_id && !first) throw bad('Choose a payment that went out.');
    if (first) b = { ...b, start_month: first.date.slice(0, 7), start_day: Number(first.date.slice(8)) };
    // Another name or first month can mean other payments, so the ones found by themselves are looked for again.
    if (id) await t.query("delete from split_bills b using splits s where s.id = b.split_id and s.id = $1 and b.made_by = 'auto' and (s.start_month <> $2 or s.name <> $3)", [id, b.start_month, b.name]);
    if (id) await t.query('update splits set name=$2, icon=$3, category_id=$4, start_month=$5, start_day=coalesce($6, start_day) where id=$1', [id, b.name, b.icon || '🔁', b.category_id || 'subscriptions', b.start_month, b.start_day ?? null]);
    else { id = randomUUID(); await t.query('insert into splits (id, name, icon, category_id, start_month, start_day) values ($1,$2,$3,$4,$5,$6)', [id, b.name, b.icon || '🔁', b.category_id || 'subscriptions', b.start_month || indiaNow().date.slice(0, 7), b.start_day || 1]); }
    const keep = [];
    for (const [i, m] of b.members.entries()) {
      if (m.id) { await t.query('update split_members set name=$2, share=$3, sort=$4 where id=$1 and split_id=$5', [m.id, m.name, m.share, i, id]); keep.push(m.id); }
      else { const mid = randomUUID(); await t.query('insert into split_members (id, split_id, name, share, sort) values ($1,$2,$3,$4,$5)', [mid, id, m.name, m.share, i]); keep.push(mid); }
    }
    await t.query('delete from split_members where split_id = $1 and not (id = any($2::uuid[]))', [id, keep]);
    if (first) {
      await t.query('delete from split_bills where entry_id = $1', [first.id]);
      await t.query("insert into split_bills (split_id, month, entry_id, made_by) values ($1,$2,$3,'you')", [id, b.start_month, first.id]);
      await t.query('update splits set keys = $2::text[] where id = $1', [id, payeeKeys(first)]);
    }
    await matchSplits(t, null);
    return { id };
  });
}

/** Ticks off shares: money in, from that person, for exactly their share (or whole months of it). */
export async function matchSplits(t, sinceDate) {
  await syncBills(t); await tickCancelled(t); await tickShares(t, sinceDate); await syncBills(t);
}
/** Brings the shared bills up to date with what was cancelled, one at a time. `now` is what the person has just cancelled: { in, out, basis }. */
export async function settleSplits(t, now = null) { await t.query('select id from splits order by id for update'); await syncBills(t); await tickCancelled(t, now); await syncBills(t); }
export const freshSplits = (db) => db.tx((t) => settleSplits(t));

/** Money in that the person cancelled by hand against a shared bill's payment, and that nobody is ticked for in that bill's month. */
const LOOSE = `o.made_by = 'you' and not exists (select 1 from split_payments p join split_members m on m.id = p.member_id where p.entry_id = i.id and m.split_id = b.split_id and p.month = b.month)`;
const looseMoney = (t, now) => t.query(`select i.*, b.split_id, b.month as bill_month, o.id as offset_id, o.out_id, o.amount as cancelled,
    i.amount - (select sum(amount) from offsets x where x.in_id = i.id) as spare, (select amount from entries where id = o.out_id) - (select sum(amount) from offsets x where x.out_id = o.out_id) as room from offsets o join split_bills b on b.entry_id = o.out_id join entries i on i.id = o.in_id and i.status = 'ok'
  where (${LOOSE}) ${now ? 'or (o.in_id = $1 and o.out_id = $2)' : ''} order by i.date, o.created_at`, now ? [now.in, now.out] : []);
/** Cancelling by hand is the person's own word, so it ticks the friend it came from, even if that match was turned down before.
 * The bill it was cancelled against is the first month it pays for. Money for several months goes on from there. */
async function tickCancelled(t, now) {
  for (const e of await looseMoney(t, now)) {
    const chosen = now && e.id === now.in && e.out_id === now.out;
    const members = await t.query('select m.*, s.start_month, s.start_day, s.category_id from split_members m join splits s on s.id = m.split_id where m.split_id = $1 and m.active and s.active', [e.split_id]);
    const keys = payeeKeys(e), known = members.filter((m) => m.keys.some((k) => keys.includes(k))), fits = known.length ? known : members.filter((m) => samePerson(m.name, e));
    const [mine] = await t.query('select p.member_id from split_payments p join split_members x on x.id = p.member_id where p.entry_id = $1 and x.split_id = $2 limit 1', [e.id, e.split_id]);
    const m = mine ? members.find((x) => x.id === mine.member_id) : fits.length === 1 ? fits[0] : null;
    if (!m) continue;
    const had = await t.query('select month, entry_id from split_payments where member_id = $1', [m.id]), at = had.find((p) => p.month === e.bill_month);
    if (at?.entry_id && at.entry_id !== e.id) continue;
    // Months whose own bill this money was cancelled against stay as they are. The rest is given out again from this bill on.
    const own = await t.query('select b.month, o.amount from offsets o join split_bills b on b.entry_id = o.out_id where o.in_id = $1 and b.split_id = $2 and b.month <> $3', [e.id, e.split_id, e.bill_month]);
    const kept = own.map((x) => x.month), part = Number(e.spare) > 0 && Number(e.room) > 0;
    // Money left over on both sides means that only a part was meant.
    const basis = chosen ? now.basis : part ? Number(e.cancelled) : Number(e.amount) - own.reduce((n, x) => n + Number(x.amount), 0), enough = basis >= Number(m.share);
    if (!enough && !chosen) continue;
    if (chosen) await t.query("update offsets set made_by = 'you' where id = $1", [e.offset_id]);
    await t.query('delete from split_payments where member_id = $1 and entry_id = $2 and not (month = any($3::text[]))', [m.id, e.id, kept]);
    if (!enough) continue;
    // Marked as paid without a payment before: this is the payment.
    if (at) await t.query('delete from split_payments where member_id = $1 and month = $2', [m.id, e.bill_month]);
    await t.query('delete from split_skips where member_id = $1 and entry_id = $2', [m.id, e.id]);
    const n = basis / Number(m.share);
    await tick(t, m, e, Number.isInteger(n) && n <= 12 ? n : 1, new Set(had.filter((p) => p !== at && (p.entry_id !== e.id || kept.includes(p.month))).map((p) => `${m.id}|${p.month}`)), 'you', e.bill_month);
  }
}
async function tickShares(t, sinceDate) {
  const members = await t.query("select m.*, s.start_month, s.start_day, s.category_id from split_members m join splits s on s.id = m.split_id where m.active and s.active");
  if (!members.length) return;
  const paidOn = await t.query('select b.split_id, b.month, e.date from split_bills b join entries e on e.id = b.entry_id');
  for (const m of members) m.bills = Object.fromEntries(paidOn.filter((b) => b.split_id === m.split_id).map((b) => [b.month, { date: b.date }]));
  const start = members.map((m) => m.start_month).sort()[0];
  const from = sinceDate && sinceDate > `${start}-01` ? sinceDate : `${start}-01`;
  const money = await t.query(`select * from entries e where direction = 'in' and status = 'ok' and date >= $1 and not exists (select 1 from split_payments p where p.entry_id = e.id)
    and not exists (select 1 from due_payments d where d.entry_id = e.id) and not exists (select 1 from offsets o where o.in_id = e.id and not exists (select 1 from split_bills b where b.entry_id = o.out_id)) and pair_id is null order by date, time`, [from]);
  if (!money.length) return;
  const skips = new Set((await t.query('select * from split_skips')).map((s) => `${s.member_id}|${s.entry_id}`));
  const paid = new Set((await t.query('select member_id, month from split_payments')).map((p) => `${p.member_id}|${p.month}`));
  for (const e of money) {
    const keys = payeeKeys(e);
    const fits = members.filter((m) => !skips.has(`${m.id}|${e.id}`) && e.date.slice(0, 7) >= m.start_month && Number(e.amount) % Number(m.share) === 0 && Number(e.amount) / Number(m.share) <= 12
      && (m.keys.some((k) => keys.includes(k)) || samePerson(m.name, e)));
    // Two people who fit equally well are left for the person to settle.
    const exact = fits.filter((m) => m.keys.some((k) => keys.includes(k)));
    const m = exact.length === 1 ? exact[0] : fits.length === 1 ? fits[0] : null;
    if (m) await tick(t, m, e, Number(e.amount) / Number(m.share), paid, 'auto');
  }
}
async function tick(t, m, e, count, paid, by, first = null) {
  // Money that comes a little before the first period starts is for that first period.
  const at = billPeriod(m, e.date), month = first || (at < m.start_month ? m.start_month : at);
  // This month first, then the oldest unpaid month, then months ahead.
  const order = [month]; for (let x = m.start_month; x < month; x = addMonths(x, 1)) order.push(x); for (let i = 1; i <= 12; i++) order.push(addMonths(month, i));
  for (const x of order) {
    if (!count) break;
    if (paid.has(`${m.id}|${x}`)) continue;
    await t.query('insert into split_payments (id, member_id, month, entry_id, amount, made_by) values ($1,$2,$3,$4,$5,$6) on conflict do nothing', [randomUUID(), m.id, x, e.id, m.share, by]);
    paid.add(`${m.id}|${x}`); count--;
  }
  // Counting it under the bill's own category leaves only the person's own share as spending.
  if (e.category_by !== 'you' && m.category_id) await t.query("update entries set category_id = $2, category_by = 'split' where id = $1", [e.id, m.category_id]);
}

export async function markSplit(db, memberId, { month, entry_id }) {
  return db.tx(async (t) => {
    const [m] = await t.query('select m.*, s.category_id, s.start_month from split_members m join splits s on s.id = m.split_id where m.id = $1', [memberId]);
    if (!m) throw bad('Not found', 404);
    await t.query('delete from split_payments where member_id = $1 and month = $2', [memberId, month]);
    await t.query("insert into split_payments (id, member_id, month, entry_id, amount, made_by) values ($1,$2,$3,$4,$5,'you')", [randomUUID(), memberId, month, entry_id || null, m.share]);
    if (entry_id) {
      const [e] = await t.query("select * from entries where id = $1 and direction = 'in'", [entry_id]);
      if (!e) throw bad('Choose money that came in.');
      await t.query('delete from split_skips where member_id = $1 and entry_id = $2', [memberId, entry_id]);
      // Remember how this person's name or UPI ID shows up, so next month is automatic.
      const keys = [...new Set([...m.keys, ...payeeKeys(e)])].slice(-12);
      await t.query('update split_members set keys = $2::text[] where id = $1', [memberId, keys]);
      if (m.category_id) await t.query("update entries set category_id = $2, category_by = 'split' where id = $1", [entry_id, m.category_id]);
    }
    await syncBills(t);
    return { ok: true };
  });
}
/** What cancelling `inId` against `outId` did for a shared bill: whose share it was, or null for nobody known. Nothing if it isn't a shared bill. */
export async function shareOf(t, inId, outId) {
  const [s] = await t.query('select s.id, s.name, b.month from split_bills b join splits s on s.id = b.split_id and s.active where b.entry_id = $1', [outId]);
  if (!s) return null;
  const [m] = await t.query('select m.name from split_payments p join split_members m on m.id = p.member_id where p.entry_id = $1 and m.split_id = $2 limit 1', [inId, s.id]);
  const [{ n }] = await t.query('select count(*)::int as n from split_members m where m.split_id = $1 and m.active and not exists (select 1 from split_payments p where p.member_id = m.id and p.month = $2)', [s.id, s.month]);
  return { id: s.id, name: s.name, person: m?.name || null, unpaid: n };
}
export async function unmarkSplit(db, memberId, month) {
  return db.tx(async (t) => {
    // One payment can cover several months. Turning it down for one takes back the later ones too, unless they were cancelled against a bill of their own.
    const gone = await t.query(`delete from split_payments d where member_id = $1 and (month = $2 or (month > $2 and entry_id = (select entry_id from split_payments where member_id = $1 and month = $2)
      and not exists (select 1 from offsets o join split_bills b on b.entry_id = o.out_id join split_members m on m.split_id = b.split_id where m.id = $1 and b.month = d.month and o.in_id = d.entry_id))) returning entry_id`, [memberId, month]);
    for (const g of gone) if (g.entry_id) {
      await t.query('insert into split_skips (member_id, entry_id) values ($1,$2) on conflict do nothing', [memberId, g.entry_id]);
      await t.query("update entries set category_id = null, category_by = null where id = $1 and category_by = 'split' and not exists (select 1 from split_payments where entry_id = $1)", [g.entry_id]);
    }
    await syncBills(t);
    return { ok: true };
  });
}

// ---- Reminders ----

/** Everything worth reminding about on `today`. Each has a key, so it is only ever sent once. */
export async function remindersFor(db, today = indiaNow().date) {
  const out = [];
  const dues = (await listDues(db)).filter((d) => d.status === 'open');
  for (const d of dues) {
    if (!d.due_on) continue;
    if (today >= addDays(d.due_on, -3) && today < d.due_on) out.push({ key: `due:${d.id}:${d.due_on}:before`, title: `${d.person} owes you ${rupees(d.left)}`, body: `It is due on ${dayName(d.due_on)}.`, url: '/dues' });
    else if (today >= d.due_on && today <= addDays(d.due_on, 7)) out.push({ key: `due:${d.id}:${d.due_on}:day`, title: `${rupees(d.left)} from ${d.person}`, body: `${today === d.due_on ? 'It is due today.' : `It was due on ${dayName(d.due_on)}.`} Mark it cleared once the money is in.`, url: '/dues' });
  }
  for (const o of await listOwes(db)) {
    if (o.status !== 'open' || !o.due_on) continue;
    if (today >= addDays(o.due_on, -3) && today < o.due_on) out.push({ key: `owe:${o.id}:${o.due_on}:before`, title: `You owe ${o.person} ${rupees(o.left)}`, body: `Pay it by ${dayName(o.due_on)}.`, url: '/dues/to' });
    else if (today >= o.due_on && today <= addDays(o.due_on, 7)) out.push({ key: `owe:${o.id}:${o.due_on}:day`, title: `Pay ${o.person} ${rupees(o.left)}`, body: `${today === o.due_on ? 'It is due today.' : `It was due on ${dayName(o.due_on)}.`} Mark it paid once you have.`, url: '/dues/to' });
  }
  const month = today.slice(0, 7);
  if (dues.length && Number(today.slice(8)) <= 7) {
    const total = dues.reduce((s, d) => s + d.left, 0), people = new Set(dues.map((d) => personKey(d.person))).size;
    out.push({ key: `dues-month:${month}`, title: `${rupees(total)} is still to come back`, body: `From ${people} ${people === 1 ? 'person' : 'people'}. Open Dues to see who.`, url: '/dues' });
  }
  // A shared bill: on its last day, who still has to pay. Once the next period has started, a short summary of the one that ended.
  for (const s of await listSplits(db)) {
    const p = billPeriod(s, today), last = today === billEnd(s, p), over = !last && today < addDays(billStart(s, p), 7), ended = last ? p : addMonths(p, -1);
    if ((!last && !over) || s.start_month > ended || !s.members.length) continue;
    const late = s.members.filter((m) => !m.paid[ended]), when = billShort(s, ended), url = `/dues/${s.id}`;
    if (late.length) out.push({ key: `split:${s.id}:${ended}${over ? ':over' : ''}`, title: `${s.name}: ${late.length} of ${s.members.length} ${over ? 'did not pay' : 'still to pay'} for ${when}`, body: `${late.map((m) => m.name).join(', ')}. That's ${rupees(late.reduce((a, m) => a + m.share, 0))}.`, url });
    else if (over) out.push({ key: `split:${s.id}:${ended}:over`, title: `${s.name}: all paid for ${when}`, body: 'The next month has started.', url });
  }
  return out;
}
