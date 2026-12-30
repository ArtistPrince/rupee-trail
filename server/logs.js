// ---- How each payment got here ----
// Built from the records kept with every payment, so nothing extra is stored and no message text is involved.

const AT = (c) => `to_char(${c} at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI')`;
const ENTRY = `e.id, e.date, e.time, e.direction, e.amount, coalesce(e.label, e.payee, e.vpa) as label, e.status, e.account_id`;
const num = (e) => ({ ...e, amount: Number(e.amount) });
const KINDS = ['message', 'statement', 'hand'];

/** Newest first. One payment is one line, however many messages came for it. A statement is one line, with its payments behind it. */
export async function listLogs(db, { show, limit }) {
  const kinds = KINDS.includes(show) ? [show] : KINDS;
  const rows = await db.query(`with one as (
      select entry_id, case source when 'sms' then 'message' else 'hand' end as kind, min(created_at) as at, bool_and(pasted) as pasted from facts where source in ('sms', 'hand') group by 1, 2),
    items as (
      select kind, entry_id as id, at, pasted from one
      union all select 'statement', id, created_at, false from imports
      union all select 'message', id, created_at, null from unread)
    select kind, id, ${AT('at')} as at, pasted, count(*) over ()::int as total from items where kind = any($1::text[]) order by items.at desc, id limit $2`, [kinds, limit]);
  const of = (k) => rows.filter((r) => (k === 'statement') === (r.kind === k)).map((r) => r.id);
  const [entries, files, phone] = await Promise.all([
    db.query(`select ${ENTRY}, (select string_agg(distinct i.name, ', ') from facts f join imports i on i.id = f.import_id where f.entry_id = e.id) as file from entries e where e.id = any($1::uuid[])`, [of('payment')]),
    db.query('select id, name, kind as file_kind, account_id, first_date, last_date, added, joined, asked from imports where id = any($1::uuid[])', [of('statement')]),
    db.root.query(`select ${AT('max(last_used_at)')} as last, count(*)::int as keys from diary.phone_keys where person_id = $1`, [db.person]),
  ]);
  const by = new Map([...entries.map(num), ...files].map((x) => [x.id, x]));
  return {
    phone: { on: phone[0].keys > 0, last: phone[0].last }, total: rows[0]?.total || 0,
    items: rows.map(({ total, ...r }) => (by.has(r.id) ? { ...by.get(r.id), ...r } : { ...r, unread: true })),
  };
}

/** The payments of one uploaded statement, and which of them a message had already brought. */
export async function listFile(db, id) {
  return (await db.query(`select ${ENTRY}, exists (select 1 from facts f where f.entry_id = e.id and f.source = 'sms') as by_message
    from entries e where e.id in (select entry_id from facts where import_id = $1) order by e.date desc, e.time desc nulls last, e.id`, [id])).map(num);
}
