import { addMonths, daysInMonth, indiaNow } from '../shared/dates.js';
import { rupees } from '../shared/money.js';

/**
 * How every payment counts, in one place.
 *  value  = amount left after anything it was cancelled against
 *  bucket = flat | normal | extra | invest | unsorted (spending with no category) | earning | none
 * Money coming in under a spending category (a refund, or a friend paying back their share) lowers that category.
 * Money lent to a friend is held under Dues: it leaves spending, and the money that comes back leaves earnings.
 * A friend's share of a shared bill is never earning: whatever category it was given, it lowers the bill's own category.
 * A move between two accounts that are both switched on is not spending or earning.
 */
const COUNTED = `
  used as (select id, sum(amount)::bigint as used from (
    select in_id as id, amount from offsets union all select out_id, amount from offsets
    union all select entry_id, amount from dues where entry_id is not null and status <> 'dropped'
    union all select entry_id, amount from due_payments where entry_id is not null) x group by id),
  counted as (
    select e.id, e.date, substr(e.date, 1, 7) as month, substr(e.date, 9, 2)::int as day, e.direction, e.amount, e.label, case when sp.id is not null and coalesce(c.grp, 'earning') = 'earning' then sp.category_id else e.category_id end as category_id, e.is_refund or sp.id is not null as is_refund, e.account_id, e.payee,
      greatest(e.amount - coalesce(u.used, 0), 0) as remaining,
      case
        when p.id is not null and (coalesce(p.account_id::text, 'none') <> all($1::text[]) or (a.owner is not null and a.owner = pa.owner)) then 'none'
        when sp.id is not null and coalesce(c.grp, 'earning') = 'earning' then coalesce(sp.grp, 'unsorted')
        when c.grp is not null then c.grp
        when e.direction = 'out' or e.is_refund then 'unsorted'
        else 'earning' end as bucket
    from entries e
    left join categories c on c.id = e.category_id
    left join (select distinct on (q.entry_id) q.entry_id as id, b.category_id, bc.grp from split_payments q join split_members m on m.id = q.member_id join splits b on b.id = m.split_id left join categories bc on bc.id = b.category_id where q.entry_id is not null order by q.entry_id) sp on sp.id = e.id
    left join used u on u.id = e.id
    left join accounts a on a.id = e.account_id
    left join entries p on p.id = e.pair_id and p.status = 'ok'
    left join accounts pa on pa.id = p.account_id
    where e.status = 'ok' and coalesce(e.account_id::text, 'none') <> all($1::text[])
  ),
  v as (select *, case when (bucket = 'earning') = (direction = 'in') then remaining else -remaining end as value from counted)`;

const SPEND = "('flat','normal','extra','unsorted')";
export const withCounted = (sql) => `with ${COUNTED} ${sql}`;

export async function summary(db, { month, off = [] }) {
  const today = indiaNow().date;
  month ||= today.slice(0, 7);
  const prev = addMonths(month, -1), from = addMonths(month, -11);
  const current = month === today.slice(0, 7);
  const cut = current ? Number(today.slice(8)) : 31;
  const q = (sql, more = []) => db.query(withCounted(sql), [off, ...more]);

  const [byMonth, byCategory, byDay, payees, byAccount, biggest, small, todo] = await Promise.all([
    q(`select month, bucket, sum(value)::bigint as v, coalesce(sum(value) filter (where day <= $4), 0)::bigint as v_cut, coalesce(sum(remaining) filter (where direction = 'in' and bucket <> 'earning' and bucket <> 'none'), 0)::bigint as back
       from v where month between $2 and $3 group by 1, 2`, [from, month, cut]),
    q(`select coalesce(category_id, '') as id, bucket, sum(value) filter (where month = $2)::bigint as now, sum(value) filter (where month = $3)::bigint as before, sum(value) filter (where month = $3 and day <= $4)::bigint as before_cut,
         count(*) filter (where month = $2)::int as n from v where month in ($2, $3) and bucket <> 'none' group by 1, 2`, [month, prev, cut]),
    q(`select month, day, bucket, sum(value)::bigint as v from v where month in ($2, $3) and bucket in ${SPEND} group by 1, 2, 3 order by 1, 2`, [month, prev]),
    q(`select label, bucket, min(category_id) as category_id, sum(value)::bigint as v, count(*)::int as n from v where month = $2 and label is not null and direction = 'out' and bucket in ('flat','normal','extra','unsorted','invest') and remaining > 0 group by 1, 2 order by 4 desc limit 12`, [month]),
    q(`select coalesce(account_id::text, 'none') as id, coalesce(sum(value) filter (where bucket in ${SPEND}), 0)::bigint as spent, coalesce(sum(value) filter (where bucket = 'earning'), 0)::bigint as earned, coalesce(sum(value) filter (where bucket = 'invest'), 0)::bigint as invested,
         coalesce(sum(value) filter (where bucket = 'none' and direction = 'out'), 0)::bigint as moved from v where month = $2 group by 1`, [month]),
    q(`select id, label, date, value as v, category_id from v where month = $2 and direction = 'out' and bucket in ${SPEND} and value > 0 order by value desc limit 5`, [month]),
    q(`select count(*)::int as n, coalesce(sum(value), 0)::bigint as v from v where month = $2 and direction = 'out' and bucket in ${SPEND} and value > 0 and value <= 10000`, [month]),
    toDoCounts(db),
  ]);

  const pick = (m, bs, k = 'v') => byMonth.filter((r) => r.month === m && bs.includes(r.bucket)).reduce((s, r) => s + Number(r[k]), 0);
  const all = ['flat', 'normal', 'extra', 'unsorted'];
  const totals = (m, k = 'v') => {
    const t = { earned: pick(m, ['earning'], k), spent: pick(m, all, k), invested: pick(m, ['invest'], k), flat: pick(m, ['flat'], k), normal: pick(m, ['normal'], k), extra: pick(m, ['extra'], k), unsorted: pick(m, ['unsorted'], k), moved: pick(m, ['none'], k), back: pick(m, all, 'back') };
    return { ...t, saved: t.earned - t.spent - t.invested };
  };
  const months = Array.from({ length: 12 }, (_, i) => addMonths(from, i)).map((m) => ({ month: m, ...totals(m) }));
  const firstWithData = months.findIndex((m) => m.earned || m.spent || m.invested || m.moved);
  const run = (m, last) => { let s = 0; const d = new Map(); for (const r of byDay) if (r.month === m) d.set(r.day, (d.get(r.day) || 0) + Number(r.v)); return Array.from({ length: last }, (_, i) => (s += d.get(i + 1) || 0)); };
  const cats = byCategory.map((r) => ({ id: r.id, bucket: r.bucket, now: Number(r.now || 0), before: Number(r.before || 0), beforeCut: Number(r.before_cut || 0), n: r.n }));
  const out = {
    month, today, current, day: cut, daysInMonth: daysInMonth(month),
    now: totals(month), before: totals(prev), beforeSoFar: totals(prev, 'v_cut'), prev,
    months: firstWithData < 0 ? months.slice(-1) : months.slice(Math.min(firstWithData, 9)),
    categories: cats, payees: payees.map((p) => ({ ...p, v: Number(p.v) })),
    days: Array.from({ length: daysInMonth(month) }, (_, i) => ({ flat: 0, normal: 0, extra: 0, unsorted: 0, ...Object.fromEntries(byDay.filter((r) => r.month === month && r.day === i + 1).map((r) => [r.bucket, Number(r.v)])) })),
    running: { now: run(month, current ? cut : daysInMonth(month)), before: run(prev, daysInMonth(prev)) },
    accounts: byAccount.map((a) => ({ id: a.id, spent: Number(a.spent), earned: Number(a.earned), invested: Number(a.invested), moved: Number(a.moved) })),
    biggest: biggest.map((b) => ({ ...b, v: Number(b.v) })), small: { n: small[0].n, v: Number(small[0].v) }, todo,
  };
  const names = new Map((await db.query('select id, name from categories')).map((c) => [c.id, c.name]));
  out.findings = findings(out, names);
  return out;
}

/** Spending added up day by day, for each month from `from` to `to`. Months still to come are left out. */
export async function stats(db, { from, to, off = [] }) {
  const today = indiaNow().date, now = today.slice(0, 7);
  const [rows, [old]] = await Promise.all([
    db.query(withCounted("select month, day, bucket, sum(value)::bigint as v from v where month between $2 and $3 and bucket <> 'none' group by 1, 2, 3"), [off, from, to]),
    db.query("select min(substr(date, 1, 7)) as month from entries where status = 'ok'"),
  ]);
  const byMonth = Map.groupBy(rows, (r) => r.month), months = [];
  for (let m = from; m <= to && m <= now; m = addMonths(m, 1)) {
    const day = {}, t = { earned: 0, spent: 0, invested: 0 };
    for (const r of byMonth.get(m) || []) { const k = r.bucket === 'earning' ? 'earned' : r.bucket === 'invest' ? 'invested' : 'spent'; t[k] += Number(r.v); if (k === 'spent') day[r.day] = (day[r.day] || 0) + Number(r.v); }
    let sum = 0;
    months.push({ month: m, ...t, saved: t.earned - t.spent - t.invested, running: Array.from({ length: m === now ? Number(today.slice(8)) : daysInMonth(m) }, (_, i) => (sum += day[i + 1] || 0)) });
  }
  return { months, first: old.month || now };
}

export async function toDoCounts(db) {
  const [r] = await db.query(`select
    (select count(*) from asks)::int as asks, (select count(*) from unread)::int as unread,
    (select count(*) from accounts where owner is null)::int as accounts,
    (select count(*) from entries where status = 'ok' and (label is null or (category_id is null and pair_id is null and not (is_refund and direction = 'in'))) and not exists (select 1 from offsets o where o.in_id = entries.id or o.out_id = entries.id)
      and not exists (select 1 from dues d where d.entry_id = entries.id and d.status <> 'dropped') and not exists (select 1 from due_payments p where p.entry_id = entries.id))::int as unlabelled`);
  return r;
}

/** Plain-language findings. Each one is arithmetic on the numbers shown above it, nothing is guessed. */
export function findings(s, names) {
  const list = [];
  const spent = s.now.spent, base = s.current ? s.beforeSoFar.spent : s.before.spent;
  const name = (id) => names.get(id) || 'Spending with no category';
  const spend = s.categories.filter((c) => ['flat', 'normal', 'extra', 'unsorted'].includes(c.bucket));
  if (spent <= 0) return list;
  const top = [...spend].sort((a, b) => b.now - a.now)[0];
  if (top?.now > 0) list.push({ kind: 'top', title: `${name(top.id)} is your biggest spend`, text: `${rupees(top.now)}, which is ${Math.round((top.now / spent) * 100)}% of everything you spent.`, category: top.id });
  if (base > 0) {
    const moves = spend.filter((c) => c.bucket !== 'unsorted').map((c) => ({ ...c, d: c.now - (s.current ? c.beforeCut : c.before) })).sort((a, b) => b.d - a.d);
    const since = s.current ? 'by this day last month' : 'the month before';
    if (moves[0]?.d >= 20000) list.push({ kind: 'up', title: `${name(moves[0].id)} went up the most`, text: `${rupees(moves[0].d)} more than ${since}.`, category: moves[0].id });
    const down = moves.at(-1);
    if (down?.d <= -20000) list.push({ kind: 'down', title: `${name(down.id)} came down the most`, text: `${rupees(-down.d)} less than ${since}.`, category: down.id });
  }
  const often = s.payees.filter((p) => p.n >= 4 && p.bucket !== 'invest').sort((a, b) => b.n - a.n)[0];
  if (often) list.push({ kind: 'often', title: `${often.n} payments to ${often.label}`, text: `They add up to ${rupees(often.v)}, about ${rupees(Math.round(often.v / often.n / 100) * 100)} each time.`, label: often.label });
  if (s.small.n >= 8) list.push({ kind: 'small', title: `${s.small.n} small payments`, text: `Payments of ₹100 or less came to ${rupees(s.small.v)}.` });
  const goods = spend.filter((c) => ['shopping', 'gadgets', 'furniture'].includes(c.id)).reduce((a, c) => ({ v: a.v + c.now, n: a.n + c.n }), { v: 0, n: 0 });
  if (goods.v > 0) list.push({ kind: 'goods', title: `${rupees(goods.v)} on things you bought`, text: 'This is shopping, gadgets, and furniture. Your bank names the shop and not the item, so add a note to remember what it was.', category: 'shopping' });
  if (s.now.earned > 0) {
    const pc = Math.round((s.now.saved / s.now.earned) * 100);
    list.push(pc >= 0 ? { kind: 'saved', title: `You kept ${pc}% of what you earned`, text: `${rupees(s.now.saved)} is left after spending${s.now.invested > 0 ? ' and investments' : ''}.` } : { kind: 'over', title: 'More went out than came in', text: `${rupees(-s.now.saved)} more, counting spending${s.now.invested > 0 ? ' and investments' : ''}.` });
  }
  return list;
}
