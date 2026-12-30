import { randomUUID } from 'node:crypto';
import { addDays, addMonths } from '../shared/dates.js';
import { payeeKeys } from '../shared/labels.js';

// ---- The payment a shared bill was paid with, and the friends' shares that cancel part of it ----

const words = (t) => ` ${String(t || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;
/** "SPOTIFY INDIA" and "spotify.bdsi@icici" both belong to a bill named Spotify. */
export const namesBill = (name, e) => { const n = words(name); return n.length > 3 && [e.label, e.payee, e.vpa].some((x) => words(x).includes(n)); };

/**
 * For a subscription, finds each period's payment: to the same payee as the one the person chose, or with the bill's name. Then makes the cancelled amounts agree with who is ticked.
 * It can be run at any time: it only adds what is missing and removes what no longer holds.
 */
export async function syncBills(t) {
  await t.query("delete from split_bills b using entries e where e.id = b.entry_id and e.status <> 'ok'");
  const splits = await t.query('select s.*, (select coalesce(sum(share), 0) from split_members m where m.split_id = s.id and m.active)::bigint as total from splits s where s.active order by s.created_at');
  if (splits.length) {
    const from = addDays(`${splits.map((s) => s.start_month).sort()[0]}-01`, -3), have = await t.query('select b.split_id, b.month, b.entry_id, e.date, e.amount from split_bills b left join entries e on e.id = b.entry_id');
    const used = new Set(have.map((b) => b.entry_id)), filled = new Map(have.map((b) => [`${b.split_id}|${b.month}`, b.date]));
    const out = await t.query("select id, date, amount, label, payee, vpa from entries where direction = 'out' and status = 'ok' and pair_id is null and date >= $1 order by date, time nulls last, created_at", [from]);
    for (const s of splits) { if (s.category_id !== 'subscriptions') continue; let last = Number(have.filter((b) => b.split_id === s.id && b.entry_id).sort((a, b) => (a.month < b.month ? 1 : -1))[0]?.amount) || null; for (const e of out) {
      // A bill is at least what the friends pay together. It belongs to the month it was paid in. When that month has one already, as with 1 and 31 March, it is the next month's.
      if (used.has(e.id) || Number(e.amount) < Number(s.total) * 0.9) continue;
      // One payee can take many kinds of payments, as an app store does, so without the name the amount has to be close too.
      const same = last && Number(e.amount) >= last * 0.7 && Number(e.amount) <= last * 1.5 && payeeKeys(e).some((k) => s.keys.includes(k));
      if (!same && !namesBill(s.name, e)) continue;
      let month = e.date.slice(0, 7); const first = filled.get(`${s.id}|${month}`);
      if (first && e.date >= addDays(first, 20)) month = addMonths(month, 1);
      if (month < s.start_month || filled.has(`${s.id}|${month}`)) continue;
      await t.query("insert into split_bills (split_id, month, entry_id, made_by) values ($1,$2,$3,'auto') on conflict do nothing", [s.id, month, e.id]);
      used.add(e.id); filled.set(`${s.id}|${month}`, e.date); last = Number(e.amount);
    } }
    // Months without a payment yet are expected on the same day as the latest one.
    await t.query(`update splits s set start_day = x.day from (select distinct on (b.split_id) b.split_id, substr(e.date, 9, 2)::int as day from split_bills b join entries e on e.id = b.entry_id where substr(e.date, 1, 7) = b.month order by b.split_id, b.month desc) x where x.split_id = s.id and s.start_day <> x.day`);
  }
  const want = await t.query(`select p.entry_id as in_id, b.entry_id as out_id, sum(p.amount)::bigint as amount from split_payments p join split_members m on m.id = p.member_id
    join split_bills b on b.split_id = m.split_id and b.month = p.month join entries i on i.id = p.entry_id and i.status = 'ok' where b.entry_id is not null group by 1, 2 order by min(i.date), 1`);
  // One the person cancelled by hand, for someone who is ticked, belongs to the tick from then on: undoing either undoes both.
  await t.query(`update offsets o set made_by = 'split' from split_payments p join split_members m on m.id = p.member_id join split_bills b on b.split_id = m.split_id and b.month = p.month
    where o.made_by = 'you' and o.in_id = p.entry_id and o.out_id = b.entry_id`);
  const pair = (o) => `${o.in_id}|${o.out_id}`, wanted = new Set(want.map(pair)), now = await t.query('select id, in_id, out_id, made_by from offsets');
  const stale = now.filter((o) => o.made_by === 'split' && !wanted.has(pair(o))).map((o) => o.id);
  if (stale.length) await t.query('delete from offsets where id = any($1::uuid[])', [stale]);
  const there = new Set(now.map(pair));
  for (const w of want) {
    if (there.has(pair(w))) continue;
    const [{ i, o }] = await t.query(`with used as (select in_id as id, amount from offsets union all select out_id, amount from offsets union all select entry_id, amount from dues where entry_id is not null and status <> 'dropped' union all select entry_id, amount from due_payments where entry_id is not null)
      select (select amount from entries where id = $1) - coalesce((select sum(amount) from used where id = $1), 0) as i, (select amount from entries where id = $2) - coalesce((select sum(amount) from used where id = $2), 0) as o`, [w.in_id, w.out_id]);
    // What was already cancelled for the months this payment covers, perhaps all against one bill, is not cancelled again.
    const [{ due }] = await t.query(`select (select coalesce(sum(p.amount), 0) from split_payments p where p.entry_id = $1) - (select coalesce(sum(x.amount), 0) from offsets x where x.in_id = $1 and x.out_id in (select entry_id from split_bills)) as due`, [w.in_id]);
    const amount = Math.min(Number(w.amount), Number(i), Number(o), Number(due));
    if (amount > 0) await t.query("insert into offsets (id, in_id, out_id, amount, made_by) values ($1,$2,$3,$4,'split') on conflict do nothing", [randomUUID(), w.in_id, w.out_id, amount]);
  }
}
/** The person's own choice of payment for a period, or none. It is never replaced by a guess. */
export async function chooseBill(db, splitId, month, entryId) {
  return db.tx(async (t) => {
    const [s] = await t.query('select id from splits where id = $1 for update', [splitId]), [e] = entryId ? await t.query("select id, payee, vpa from entries where id = $1 and direction = 'out' and status = 'ok'", [entryId]) : [true];
    if (!s || !e) throw Object.assign(new Error('Choose a payment that went out.'), { status: 400 });
    if (entryId) await t.query('delete from split_bills where entry_id = $1', [entryId]);
    await t.query("insert into split_bills (split_id, month, entry_id, made_by) values ($1,$2,$3,'you') on conflict (split_id, month) do update set entry_id = excluded.entry_id, made_by = 'you'", [splitId, month, entryId]);
    if (entryId) await t.query('update splits set keys = $2::text[] where id = $1', [splitId, payeeKeys(e)]);
    await syncBills(t);
    return { ok: true };
  });
}
