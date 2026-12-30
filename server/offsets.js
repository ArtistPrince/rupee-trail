import { randomUUID } from 'node:crypto';
import { rupees } from '../shared/money.js';
import { settleSplits, shareOf, unmarkSplit } from './dues.js';

// ---- Cancelling money in against an expense, whole or in part ----

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
/** What is left of a payment after everything it was already used for. */
async function free(t, id, dir) {
  const [e] = await t.query(`select e.id, e.amount - coalesce((select sum(amount) from offsets o where o.in_id = e.id or o.out_id = e.id), 0) - coalesce((select sum(amount) from dues d where d.entry_id = e.id and d.status <> 'dropped'), 0) - coalesce((select sum(amount) from due_payments p where p.entry_id = e.id), 0) as free from entries e where id = $1 and direction = $2 and status = 'ok' for update`, [id, dir]);
  if (!e) throw bad(dir === 'in' ? 'Choose money that came in.' : 'Choose a payment that went out.');
  return Number(e.free);
}
/** The amount asked for, or all of it. `basis` is how much of the money in was meant: all that was free, unless less was chosen. */
function choose(amount, freeIn, freeOut) {
  const max = Math.min(freeIn, freeOut);
  if (max <= 0) throw bad('One of these is already fully used.');
  if (amount > max) throw bad(`At most ${rupees(max)} can be cancelled here.`);
  const take = amount || max;
  return { take, basis: take === max ? freeIn : take };
}

export async function addOffset(db, inId, outId, amount) {
  return db.tx(async (t) => {
    const { take, basis } = choose(amount, await free(t, inId, 'in'), await free(t, outId, 'out'));
    const [before] = await t.query('select amount from offsets where in_id = $1 and out_id = $2', [inId, outId]), was = Number(before?.amount || 0);
    const [x] = await t.query('insert into offsets (id, in_id, out_id, amount) values ($1,$2,$3,$4) on conflict (in_id, out_id) do update set amount = offsets.amount + excluded.amount returning id', [randomUUID(), inId, outId, take]);
    await settleSplits(t, { in: inId, out: outId, basis: basis + was });
    return { id: x.id, amount: take, was, bill: await shareOf(t, inId, outId) };
  });
}
export async function changeOffset(db, id, amount) {
  return db.tx(async (t) => {
    const [o] = await t.query('select * from offsets where id = $1', [id]); if (!o) throw bad('That is already undone.', 404);
    const now = Number(o.amount), { take, basis } = choose(amount, await free(t, o.in_id, 'in') + now, await free(t, o.out_id, 'out') + now);
    await t.query("update offsets set amount = $2, made_by = case made_by when 'auto' then 'you' else made_by end where id = $1", [id, take]);
    await settleSplits(t, { in: o.in_id, out: o.out_id, basis });
    return { id, amount: take, bill: await shareOf(t, o.in_id, o.out_id) };
  });
}
export async function dropOffset(db, id) {
  // One made by a shared bill is there because that person is ticked, so they are unticked with it.
  const ticks = await db.query("select p.member_id, p.month from offsets o join split_payments p on p.entry_id = o.in_id join split_members m on m.id = p.member_id join split_bills b on b.split_id = m.split_id and b.month = p.month and b.entry_id = o.out_id where o.id = $1 and o.made_by = 'split'", [id]);
  for (const k of ticks) await unmarkSplit(db, k.member_id, k.month);
  await db.query('delete from offsets where id = $1', [id]);
  return { ok: true };
}
