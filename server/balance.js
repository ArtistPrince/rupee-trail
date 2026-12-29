/**
 * The balance left after the last payment of a day. Statement rows rarely show a time, so the rows are chained:
 * each balance is the one before it plus or minus the payment, and the closing one is what no other row started from.
 * `rows` are one per payment, latest first as far as the clock can tell.
 */
export function closing(rows) {
  const left = rows.map((r) => r.balance);
  for (const r of rows) {
    const i = left.indexOf(r.balance + (r.direction === 'out' ? r.amount : -r.amount));
    if (i >= 0) left.splice(i, 1);
  }
  return left.length === 1 ? left[0] : rows[0].balance;
}

/** Each account's last known balance, up to and including `until`: [{ id, balance, date }]. */
export async function balances(db, until = '9999-12-31') {
  const rows = await db.query(`
    with b as (select e.account_id, e.id as entry_id, f.balance, f.amount, f.direction, f.date, f.time, f.created_at from facts f join entries e on e.id = f.entry_id where f.balance is not null and e.account_id is not null and f.date <= $1),
    last as (select account_id, max(date) as date from b group by account_id)
    select distinct on (b.account_id, b.entry_id) b.* from b join last l on l.account_id = b.account_id and l.date = b.date order by b.account_id, b.entry_id, b.time desc nulls last, b.created_at desc`, [until]);
  const order = (a, b) => (b.time || '').localeCompare(a.time || '') || new Date(b.created_at) - new Date(a.created_at);
  return [...Map.groupBy(rows.map((r) => ({ ...r, balance: Number(r.balance), amount: Number(r.amount) })), (r) => r.account_id)]
    .map(([id, list]) => ({ id, balance: closing(list.sort(order)), date: list[0].date }));
}
