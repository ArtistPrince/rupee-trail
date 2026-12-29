import { randomUUID } from 'node:crypto';
import { indiaNow } from '../shared/dates.js';
import { personKey } from '../shared/dues.js';
import { undoPay } from './dues.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });

// ---- Owes: money you have to pay a friend ----
// Whether one is paid is worked out from its payments, so it can never disagree with them.

export async function listOwes(db) {
  const rows = await db.query(`select o.id, o.person, o.amount, o.given_on, o.due_on, o.note, coalesce(sum(p.amount), 0)::bigint as paid, coalesce(sum(p.amount) filter (where p.due_payment_id is not null), 0)::bigint as settled, max(p.paid_on) as last
    from owes o left join owe_payments p on p.owe_id = o.id group by o.id order by coalesce(o.due_on, '9999'), o.given_on desc, o.created_at desc`);
  return rows.map(({ last, ...o }) => { const amount = Number(o.amount), paid = Number(o.paid), left = amount - paid; return { ...o, amount, paid, left, settled: Number(o.settled), status: left > 0 ? 'open' : 'cleared', cleared_on: left > 0 ? null : last }; });
}

export async function addOwe(db, b) {
  const id = randomUUID();
  await db.query('insert into owes (id, person, amount, given_on, due_on, note) values ($1,$2,$3,$4,$5,$6)', [id, b.person, b.amount, b.given_on || indiaNow().date, b.due_on, b.note]);
  return { id };
}

/** Open ones among `ids`, oldest first, held until the change is saved. */
async function openOwes(t, ids) {
  await t.query('select id from owes where id = any($1::uuid[]) order by id for update', [ids]);
  const list = (await t.query('select o.*, coalesce((select sum(amount) from owe_payments p where p.owe_id = o.id), 0)::bigint as paid from owes o where id = any($1::uuid[]) order by o.given_on, o.created_at', [ids])).map((o) => ({ ...o, left: Number(o.amount) - Number(o.paid) })).filter((o) => o.left > 0);
  if (!list.length) throw bad('This is already paid.');
  return list;
}
const onePerson = (list) => { if (new Set(list.map((d) => personKey(d.person))).size > 1) throw bad('Choose one person.'); };
const sum = (list) => list.reduce((n, d) => n + d.left, 0);

/** You paid them. With an entry, it is remembered which payment it was; that payment keeps counting as it did. */
export async function payOwe(db, ids, { entry_id, amount }) {
  return db.tx(async (t) => {
    const owes = await openOwes(t, ids); onePerson(owes);
    const left = sum(owes); let take = Math.min(amount || left, left), on = indiaNow().date;
    if (entry_id) {
      const [e] = await t.query("select e.date, e.amount - coalesce((select sum(amount) from owe_payments p where p.entry_id = e.id), 0) as free from entries e where id = $1 and direction = 'out' and status = 'ok'", [entry_id]);
      if (!e) throw bad('Choose a payment that went out.');
      take = Math.min(take, Number(e.free)); on = e.date;
      if (take <= 0) throw bad('That payment has already been used for something else.');
    }
    const payments = []; let rest = take;
    for (const o of owes) {
      const part = Math.min(o.left, rest); if (part <= 0) break;
      const id = randomUUID(); payments.push(id); rest -= part;
      await t.query('insert into owe_payments (id, owe_id, entry_id, amount, paid_on) values ($1,$2,$3,$4,$5)', [id, o.id, entry_id || null, part, on]);
    }
    return { ok: true, left: left - take, payments };
  });
}

/** Sets what you owe a person against what they owe you, oldest first. The smaller side is cleared and the larger one goes down by the same amount. */
export async function settle(db, oweIds, dueIds) {
  return db.tx(async (t) => {
    const owes = await openOwes(t, oweIds);
    await t.query('select id from dues where id = any($1::uuid[]) order by id for update', [dueIds]);
    const dues = (await t.query("select d.*, coalesce((select sum(amount) from due_payments p where p.due_id = d.id), 0)::bigint as paid from dues d where id = any($1::uuid[]) and status = 'open' order by d.given_on, d.created_at", [dueIds])).map((d) => ({ ...d, left: Number(d.amount) - Number(d.paid) })).filter((d) => d.left > 0);
    if (!dues.length) throw bad('This due is already closed.');
    onePerson([...owes, ...dues]);
    const youOwe = sum(owes), owedToYou = sum(dues), take = Math.min(youOwe, owedToYou), on = indiaNow().date, payments = [];
    for (let i = 0, j = 0, rest = take; rest > 0;) {
      const o = owes[i], d = dues[j], part = Math.min(o.left, d.left), pay = randomUUID(), id = randomUUID();
      await t.query('insert into due_payments (id, due_id, amount, paid_on) values ($1,$2,$3,$4)', [pay, d.id, part, on]);
      await t.query('insert into owe_payments (id, owe_id, due_payment_id, amount, paid_on) values ($1,$2,$3,$4,$5)', [id, o.id, pay, part, on]);
      payments.push(id); o.left -= part; d.left -= part; rest -= part;
      if (!d.left) { await t.query("update dues set status = 'cleared', cleared_on = $2 where id = $1", [d.id, on]); j += 1; }
      if (!o.left) i += 1;
    }
    return { ok: true, amount: take, youOwe: youOwe - take, owedToYou: owedToYou - take, payments };
  });
}

/** Takes back payments. A settled one is taken back on both sides. */
async function takeBack(t, rows) {
  const paired = rows.map((r) => r.due_payment_id).filter(Boolean);
  await t.query('delete from owe_payments where id = any($1::uuid[])', [rows.map((r) => r.id)]);
  if (paired.length) await undoPay({ tx: (f) => f(t) }, paired);
}
export async function undoOwe(db, payments) {
  await db.tx(async (t) => takeBack(t, await t.query('select id, due_payment_id from owe_payments where id = any($1::uuid[])', [payments])));
  return { ok: true };
}
export async function reopenOwe(db, id) {
  await db.tx(async (t) => takeBack(t, await t.query('select id, due_payment_id from owe_payments where owe_id = $1', [id])));
  return { ok: true };
}
export async function dropOwe(db, id) {
  await db.tx(async (t) => { await takeBack(t, await t.query('select id, due_payment_id from owe_payments where owe_id = $1', [id])); await t.query('delete from owes where id = $1', [id]); });
  return { ok: true };
}
