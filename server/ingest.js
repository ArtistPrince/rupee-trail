import { randomUUID } from 'node:crypto';
import { insertMany, lock } from './db.js';
import { sha } from './auth.js';
import { decide } from '../shared/match.js';
import { autoLabel, payeeKeys, maskNumbers } from '../shared/labels.js';
import { addDays, indiaNow } from '../shared/dates.js';
import { parseSms } from '../shared/sms.js';

const tailMeets = (a, b) => { const n = Math.min(a.length, b.length); return n >= 2 && a.slice(-n) === b.slice(-n); };

/** Finds the account a record belongs to, or makes a place for a new one. */
export async function findAccount(t, list, { bank, last4, accountKind }) {
  const kind = accountKind || 'bank';
  if (!last4) {
    const only = list.filter((a) => bank && a.bank === bank && a.kind === kind);
    return only.length === 1 ? only[0] : null;
  }
  const hit = list.find((a) => a.last4 && a.kind === kind && tailMeets(a.last4, last4) && (!a.bank || !bank || a.bank === bank));
  if (hit) {
    if ((last4.length > hit.last4.length) || (!hit.bank && bank)) {
      if (last4.length > hit.last4.length) hit.last4 = last4;
      hit.bank ||= bank;
      await t.query('update accounts set last4 = $2, bank = $3 where id = $1', [hit.id, hit.last4, hit.bank]);
    }
    return hit;
  }
  const a = { id: randomUUID(), bank: bank || null, last4, kind, name: null, owner: null, is_invest: false, isNew: true };
  await t.query('insert into accounts (id, bank, last4, kind) values ($1,$2,$3,$4)', [a.id, a.bank, a.last4, a.kind]);
  list.push(a);
  return a;
}

async function loadRules(t, recs) {
  const keys = [...new Set(recs.flatMap(payeeKeys))];
  const map = new Map();
  for (let i = 0; i < keys.length; i += 5000) {
    for (const r of await t.query('select * from rules where key = any($1::text[])', [keys.slice(i, i + 5000)])) map.set(r.key, r);
  }
  return map;
}

export function sortOut(rec, rules, account) {
  const rule = payeeKeys(rec).map((k) => rules.get(k)).find(Boolean);
  const auto = autoLabel(rec);
  let category = rule?.category_id || auto.category;
  if (!category && rec.direction === 'out' && account?.is_invest) category = 'other-invest';
  return { label: rule?.label || auto.label, label_by: rule?.label ? 'rule' : auto.label ? 'auto' : null, category_id: category || null, category_by: rule?.category_id ? 'rule' : category ? 'auto' : null };
}

/** Fills gaps in an entry from a newly joined record. Never touches a label or category the person chose. */
function improve(e, rec, rules, account) {
  const next = {};
  if (rec.time && (!e.time || (e.timeApprox && !rec.timeApprox))) next.time = rec.time;
  if (!e.ref && rec.ref) next.ref = rec.ref;
  if (!e.payee && rec.payee) next.payee = rec.payee;
  if (!e.vpa && rec.vpa) next.vpa = rec.vpa;
  if (!e.account_id && account) next.account_id = account.id;
  if (rec.isRefund && !e.is_refund) next.is_refund = true;
  const best = sortOut({ ...rec, payee: e.payee || rec.payee, vpa: e.vpa || rec.vpa, isRefund: e.is_refund || rec.isRefund }, rules, account);
  if (e.label_by !== 'you' && best.label && (!e.label || best.label_by === 'rule')) Object.assign(next, { label: best.label, label_by: best.label_by });
  if (e.category_by !== 'you' && best.category_id && (!e.category_id || best.category_by === 'rule')) Object.assign(next, { category_id: best.category_id, category_by: best.category_by });
  return next;
}
async function saveChanges(t, id, next) {
  const cols = Object.keys(next);
  if (cols.length) await t.query(`update entries set ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = now() where id = $1`, [id, ...cols.map((c) => next[c])]);
}

/**
 * Saves records, counting each payment once.
 * Every record is kept as a "fact" joined to one entry, so a wrong join can be split again.
 */
export async function ingest(t, recs, { importId = null } = {}) {
  await lock(t);
  const out = { added: 0, joined: 0, asked: 0, repeated: 0, newAccounts: [] };
  if (!recs.length) return out;

  const prints = recs.map((r) => r.fingerprint);
  const seen = new Set();
  for (let i = 0; i < prints.length; i += 5000) for (const r of await t.query('select fingerprint from facts where fingerprint = any($1::text[])', [prints.slice(i, i + 5000)])) seen.add(r.fingerprint);
  const fresh = recs.filter((r) => { if (seen.has(r.fingerprint)) return false; seen.add(r.fingerprint); return true; });
  out.repeated = recs.length - fresh.length;
  if (!fresh.length) return out;

  const accounts = await t.query('select * from accounts');
  const rules = await loadRules(t, fresh);
  const days = fresh.map((r) => r.date).sort();
  const refs = [...new Set(fresh.map((r) => r.ref).filter(Boolean))];
  // Cash never reaches a bank, so a message or statement row can't be the same payment.
  const old = await t.query("select * from entries where channel is distinct from 'Cash' and ((date between $1 and $2) or ref = any($3::text[]))", [addDays(days[0], -2), addDays(days.at(-1), 2), refs]);
  const facts = old.length ? await t.query('select * from facts where entry_id = any($1::uuid[])', [old.map((e) => e.id)]) : [];
  const toRec = (f) => ({ source: f.source, importId: f.import_id, date: f.date, time: f.time, timeApprox: f.time_approx, amount: Number(f.amount), direction: f.direction, ref: f.ref, bank: f.bank, last4: f.last4, balance: f.balance == null ? null : Number(f.balance), payee: f.payee, vpa: f.vpa, narration: f.narration });
  const byEntry = Map.groupBy(facts, (f) => f.entry_id);
  const known = old.map((e) => ({ ...e, amount: Number(e.amount), facts: (byEntry.get(e.id) || []).map(toRec) })).filter((k) => k.facts.length);
  // Only payments with the same amount or reference can match, so look those up instead of scanning everything.
  const byAmount = Map.groupBy(known, (k) => k.amount), byRef = new Map();
  for (const k of known) for (const f of k.facts) if (f.ref) byRef.set(f.ref, [...(byRef.get(f.ref) || []), k]);
  const nearby = (r) => [...new Set([...(byAmount.get(r.amount) || []), ...((r.ref && byRef.get(r.ref)) || [])])];

  const newEntries = [], newFacts = [], asks = [];
  const addFact = (entryId, r) => newFacts.push([randomUUID(), entryId, r.source, importId, r.fingerprint, r.date, r.time || null, Boolean(r.timeApprox), r.amount, r.direction, r.ref || null, r.balance ?? null, r.bank || null, r.last4 || null, r.payee || null, r.vpa || null, maskNumbers(r.narration, r.ref) || null, Boolean(r.pasted)]);
  const place = async (rec, last) => {
    const r = { ...rec, importId };
    const d = decide(r, nearby(r));
    if (d.action === 'ask' && !last) return false;
    const account = rec.accountId ? accounts.find((a) => a.id === rec.accountId) : await findAccount(t, accounts, rec);
    if (d.action === 'join') {
      const k = known.find((x) => x.id === d.id);
      const next = improve({ ...k, timeApprox: k.facts.every((f) => f.timeApprox || !f.time) }, rec, rules, account);
      Object.assign(k, next); k.facts.push(r);
      if (r.ref) byRef.set(r.ref, [...(byRef.get(r.ref) || []), k]);
      if (k.unsaved) k.unsaved.dirty = true; else await saveChanges(t, k.id, next);
      addFact(k.id, rec); out.joined++;
      return true;
    }
    const e = { id: randomUUID(), direction: rec.direction, amount: rec.amount, date: rec.date, time: rec.time || null, account_id: account?.id || null, ...sortOut(rec, rules, account),
      payee: rec.payee || null, vpa: rec.vpa || null, ref: rec.ref || null, channel: rec.channel || null, is_refund: Boolean(rec.isRefund), status: d.action === 'ask' ? 'ask' : 'ok', facts: [r] };
    e.unsaved = e;
    known.push(e); newEntries.push(e);
    byAmount.set(e.amount, [...(byAmount.get(e.amount) || []), e]);
    if (e.ref) byRef.set(e.ref, [...(byRef.get(e.ref) || []), e]);
    addFact(e.id, rec);
    if (d.action === 'ask') { asks.push([randomUUID(), e.id, d.ids, d.why]); out.asked++; out.lastAsk = e.id; } else out.added++;
    return true;
  };
  // Certain matches first, so an unclear one is only asked about once everything clear has been taken.
  const later = [];
  for (const r of fresh) if (!(await place(r, false))) later.push(r);
  for (const r of later) await place(r, true);

  const cols = ['id', 'direction', 'amount', 'date', 'time', 'account_id', 'label', 'label_by', 'category_id', 'category_by', 'payee', 'vpa', 'ref', 'channel', 'is_refund', 'status'];
  await insertMany(t, 'entries', cols, newEntries.map((e) => cols.map((c) => e[c])));
  await insertMany(t, 'facts', ['id', 'entry_id', 'source', 'import_id', 'fingerprint', 'date', 'time', 'time_approx', 'amount', 'direction', 'ref', 'balance', 'bank', 'last4', 'payee', 'vpa', 'narration', 'pasted'], newFacts);
  for (const a of asks) await t.query('insert into asks (id, entry_id, other_ids, why) values ($1,$2,$3::uuid[],$4)', a);
  out.newAccounts = accounts.filter((a) => a.isNew).map((a) => a.id);
  if (refs.length) await linkByReference(t, refs);
  return out;
}

/**
 * The same UPI reference on both sides means one of two things:
 *  - different accounts: money moved between two accounts the app knows, so the two are paired;
 *  - the same account: a payment that failed and came straight back, so the two cancel out.
 */
async function linkByReference(t, refs) {
  await t.query(`update entries e set pair_id = p.other from (
      select a.id, min(b.id::text)::uuid as other from entries a join entries b on a.ref = b.ref and a.amount = b.amount and a.direction <> b.direction and a.account_id <> b.account_id
      where a.ref = any($1::text[]) and a.status <> 'removed' and b.status <> 'removed' group by a.id) p
    where e.id = p.id and e.pair_id is distinct from p.other`, [refs]);
  const back = await t.query(`select i.id as in_id, o.id as out_id, i.amount from entries i join entries o on i.ref = o.ref and i.amount = o.amount and i.direction = 'in' and o.direction = 'out' and i.account_id = o.account_id
    where i.ref = any($1::text[]) and i.status = 'ok' and o.status = 'ok' and not exists (select 1 from offsets x where x.in_id = i.id or x.out_id = o.id)`, [refs]);
  for (const b of back) await t.query("insert into offsets (id, in_id, out_id, amount, made_by) values ($1,$2,$3,$4,'auto') on conflict do nothing", [randomUUID(), b.in_id, b.out_id, b.amount]);
}

/** Bank messages, from the iPhone or pasted in. Nothing is kept from a message that isn't a payment. */
export async function takeMessage(db, text, { sender = null, receivedAt = new Date(), source = 'sms' } = {}) {
  const got = parseSms(text, { sender, receivedAt });
  if (got.kind === 'ignore') return { result: 'ignored', why: got.why };
  const flat = String(text).normalize('NFKC').replace(/\s+/g, ' ').trim();
  const hash = sha(flat.toUpperCase());
  if (got.kind === 'unread') {
    await db.query("delete from unread where created_at < now() - interval '60 days'");
    await db.query('insert into unread (id, text, text_hash) values ($1,$2,$3) on conflict do nothing', [randomUUID(), maskNumbers(flat).slice(0, 600), hash]);
    return { result: 'unread' };
  }
  return db.tx(async (t) => {
    await lock(t);
    let fingerprint = `sms:${hash}`;
    if (!got.ref && got.timeApprox) {
      // Nothing in the message tells two equal payments apart. Several automations firing for one message do so within moments.
      const twin = await t.query("select 1 from facts where fingerprint like $1 and created_at > now() - interval '10 minutes'", [`sms:${hash}%`]);
      if (twin.length) return { result: 'repeated' };
      fingerprint += `:${receivedAt.getTime()}`;
    }
    const r = await ingest(t, [{ ...got, source: 'sms', fingerprint, narration: got.hint, pasted: source === 'paste' }]);
    return { result: r.repeated ? 'repeated' : r.joined ? 'joined' : r.asked ? 'asked' : 'added', payment: { amount: got.amount, direction: got.direction, date: got.date, payee: got.payee }, source };
  });
}

/** Rows read from a statement on the person's own device. */
export async function takeStatement(db, { name, kind, accountId, bank, last4, rows }) {
  return db.tx(async (t) => {
    await lock(t);
    let account = null;
    if (kind === 'bank') {
      const list = await t.query('select * from accounts');
      account = accountId ? list.find((a) => a.id === accountId) : await findAccount(t, list, { bank, last4 });
      if (!account) throw Object.assign(new Error('Choose which account this statement is for.'), { status: 400 });
    }
    const id = randomUUID();
    const dates = rows.map((r) => r.date).sort();
    await t.query('insert into imports (id, name, kind, account_id, first_date, last_date) values ($1,$2,$3,$4,$5,$6)', [id, name, kind, account?.id || null, dates[0], dates.at(-1)]);
    const times = new Map();
    const recs = rows.map((r) => {
      const who = account ? { bank: account.bank, last4: account.last4, accountId: account.id, accountKind: account.kind } : { bank: r.bank, last4: r.last4 };
      const base = [kind, account?.id || `${r.bank || ''}${r.last4 || ''}`, r.date, r.time || '', r.amount, r.direction, r.ref || '', r.balance ?? '', (r.narration || '').toUpperCase().replace(/[^A-Z0-9]/g, '')].join('|');
      const n = (times.get(base) || 0) + 1; times.set(base, n);
      return { ...r, ...who, source: kind, fingerprint: `${kind}:${sha(`${base}|${n}`)}` };
    });
    const out = await ingest(t, recs, { importId: id });
    if (out.added + out.joined + out.asked === 0) await t.query('delete from imports where id = $1', [id]);
    else await t.query('update imports set added=$2, joined=$3, asked=$4, repeated=$5 where id=$1', [id, out.added, out.joined, out.asked, out.repeated]);
    return { ...out, importId: id, accountId: account?.id || null };
  });
}

/** Answers "are these the same payment?" */
export async function answerAsk(db, askId, sameAs) {
  return db.tx(async (t) => {
    await lock(t);
    const [ask] = await t.query('select * from asks where id = $1', [askId]);
    if (!ask) return { ok: true };
    if (sameAs) {
      if (!ask.other_ids.includes(sameAs)) throw Object.assign(new Error('That payment is not one of the choices.'), { status: 400 });
      const [target] = await t.query('select * from entries where id = $1', [sameAs]);
      const [extra] = await t.query('select * from entries where id = $1', [ask.entry_id]);
      if (target && extra) {
        const next = {};
        for (const c of ['time', 'ref', 'payee', 'vpa', 'account_id', 'label', 'category_id']) if (!target[c] && extra[c]) next[c] = extra[c];
        await saveChanges(t, target.id, next);
        await t.query('update facts set entry_id = $1 where entry_id = $2', [target.id, extra.id]);
        await t.query('delete from entries where id = $1', [extra.id]);
        return { ok: true };
      }
    }
    await t.query("update entries set status = 'ok' where id = $1", [ask.entry_id]);
    await t.query('delete from asks where id = $1', [askId]);
    return { ok: true };
  });
}

/** Undoes a join: the chosen record becomes its own payment again. */
export async function splitFact(db, factId) {
  return db.tx(async (t) => {
    await lock(t);
    const [f] = await t.query('select * from facts where id = $1', [factId]);
    if (!f) throw Object.assign(new Error('Not found'), { status: 404 });
    const [{ n }] = await t.query('select count(*)::int as n from facts where entry_id = $1', [f.entry_id]);
    if (n < 2) throw Object.assign(new Error('This payment has only one record.'), { status: 400 });
    const [old] = await t.query('select * from entries where id = $1', [f.entry_id]);
    const rec = { payee: f.payee, vpa: f.vpa, narration: f.narration, direction: f.direction };
    const s = sortOut(rec, await loadRules(t, [rec]), null);
    const id = randomUUID();
    await t.query('insert into entries (id, direction, amount, date, time, account_id, label, label_by, category_id, category_by, payee, vpa, ref) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
      [id, f.direction, f.amount, f.date, f.time, old.account_id, s.label, s.label_by, s.category_id, s.category_by, f.payee, f.vpa, f.ref]);
    await t.query('update facts set entry_id = $1 where id = $2', [id, factId]);
    return { ok: true, id };
  });
}

export async function addByHand(db, b) {
  const id = randomUUID(), now = indiaNow();
  await db.query("insert into entries (id, direction, amount, date, time, account_id, label, label_by, category_id, category_by, note, channel) values ($1,$2,$3,$4,$5,$6,$7,'you',$8,'you',$9,$10)",
    [id, b.direction, b.amount, b.date || now.date, b.date && b.date !== now.date ? null : now.time, b.account_id || null, b.label || null, b.category_id || null, b.note || null, b.cash ? 'Cash' : 'By hand']);
  await db.query("insert into facts (id, entry_id, source, fingerprint, date, amount, direction, payee) values ($1,$2,'hand',$3,$4,$5,$6,$7)", [randomUUID(), id, `hand:${id}`, b.date || now.date, b.amount, b.direction, b.label || null]);
  return { id };
}
