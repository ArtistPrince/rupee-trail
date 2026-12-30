import express from 'express';
import { randomUUID } from 'node:crypto';
import { insertMany, spaceOf } from './db.js';
import { login, logout, signUp, signedIn, forgot, reset, checkPassword, changePassword, newPhoneKey, phoneKey, sha } from './auth.js';
import { takeMessage, takeStatement, answerAsk, splitFact, addByHand } from './ingest.js';
import { summary, stats, toDoCounts, withCounted } from './summary.js';
import { listDues, addDue, payDue, duePayments, skipMatch, undoPay, reopenDue, listSplits, saveSplit, matchSplits, freshSplits, settleSplits, shareOf, markSplit, unmarkSplit, remindersFor } from './dues.js';
import { balances } from './balance.js';
import { listLogs, listFile } from './logs.js';
import { syncBills, chooseBill } from './bills.js';
import { listOwes, addOwe, payOwe, settle, undoOwe, reopenOwe, dropOwe } from './owes.js';
import { publicKey, push, dailyReminders, goodEndpoint } from './push.js';
import { mailReady, sendMail } from './mail.js';
import { payeeKeys } from '../shared/labels.js';
import { GROUPS } from '../shared/categories.js';
import { isTheme } from '../shared/themes.js';
import { findDate, addDays, indiaNow, daysInMonth, addMonths } from '../shared/dates.js';

// ---- Small checks for everything that comes in ----
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v) => { if (!UUID.test(String(v))) throw bad('That item was not found.', 404); return String(v); };
const text = (v, max = 120) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max); return s || null; };
const need = (v, what, max) => { const s = text(v, max); if (!s) throw bad(`Enter ${what}.`); return s; };
const paise = (v) => { if (!Number.isSafeInteger(v) || v <= 0 || v > 1e13) throw bad('Enter an amount above zero.'); return v; };
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && findDate(v)?.date === v;
const date = (v) => { if (!isDate(v)) throw bad('Enter a real date.'); return v; };
const month = (v) => { if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(String(v))) throw bad('Choose a month.'); return v; };
const hidden = (req) => String(req.query.off || '').split(',').filter((x) => x === 'none' || UUID.test(x)).slice(0, 100);

/** `send` stands in for real email in the tests. */
export function createApp(getDb, { send } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('query parser', 'simple');
  const wrap = (fn) => async (req, res, next) => { try { const out = await fn(req, res); if (out !== undefined && !res.headersSent) res.json(out); } catch (e) { next(e); } };

  app.use((req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  // The iPhone's door. It takes a message in and says nothing about what is stored.
  const phone = express.Router();
  phone.post('/api/sms', express.text({ type: () => true, limit: '20kb' }), wrap(async (req, res) => {
    const root = await getDb();
    const key = await phoneKey(root, req);
    if (!key) throw bad('The key is missing or wrong.', 401);
    const { db } = key;
    const raw = typeof req.body === 'string' ? req.body : req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';
    let msg = raw, sender = null;
    if (/^\s*\{/.test(raw)) { try { const j = JSON.parse(raw); msg = j.message ?? j.text ?? ''; sender = j.sender ?? null; } catch { /* a plain message that starts with a brace */ } }
    if (msg && typeof msg === 'object') msg = Object.values(msg).filter((x) => typeof x === 'string').join(' ');
    const [{ n }] = await root.query("update diary.phone_keys set last_used_at = now(), received = received + 1 where id = $1 returning received as n", [key.id]);
    if (n > 200000) throw bad('Too many messages.', 429);
    if (/^\s*rupee trail test\s*$/i.test(String(msg))) return { ok: true, note: 'Connected' };
    const r = await takeMessage(db, String(msg).slice(0, 2000), { sender: text(sender, 40) });
    if (['added', 'joined', 'asked'].includes(r.result)) { await root.query('update diary.phone_keys set saved = saved + 1 where id = $1', [key.id]); await matchSplits(db, addDays(indiaNow().date, -40)); }
    return { ok: true };
  }));
  app.use(phone);

  // Vercel calls this once a day. It takes no input and gives nothing away, and each reminder is sent only once.
  app.get('/api/daily', wrap(async () => {
    const root = await getDb();
    for (const p of await root.query('select id, space from diary.people')) {
      // One person's trouble must not stop the next one's reminders.
      try { const db = await spaceOf(root, p); await db.query("delete from unread where created_at < now() - interval '60 days'"); await dailyReminders(db); } catch (e) { console.error('daily', e.code || e.name); }
    }
    return { ok: true };
  }));

  app.use(express.json({ limit: '4mb' }));
  // Browsers can't add this header from another website, so other sites can't act as the signed-in person.
  app.use('/api', (req, res, next) => (req.method === 'GET' || req.headers['x-rupee-trail'] === '1' ? next() : next(bad('Not allowed.', 403))));

  app.get('/api/me', wrap(async (req) => {
    let root; try { root = await getDb(); } catch (e) { return { setup: e.setup ? 'DATABASE_URL is not set' : 'The database could not be reached. Check DATABASE_URL.' }; }
    return { signedIn: Boolean(await signedIn(root, req)), mail: Boolean(send) || mailReady() };
  }));
  app.post('/api/login', wrap(async (req, res) => login(await getDb(), req, res)));
  app.post('/api/forgot', wrap(async (req) => { if (!send && !mailReady()) throw bad('This app can’t send email yet.', 503); return forgot(await getDb(), req, send || sendMail); }));
  app.post('/api/reset', wrap(async (req, res) => reset(await getDb(), req, res)));
  app.post('/api/signup', wrap(async (req, res) => signUp(await getDb(), req, res)));

  const r = express.Router();
  r.use(async (req, res, next) => { try { const root = await getDb(), person = await signedIn(root, req); if (!person) return next(bad('Sign in first.', 401)); req.db = await spaceOf(root, person); req.email = person.email; next(); } catch (e) { next(e); } });
  const get = (p, fn) => r.get(p, wrap((q, s) => fn(q.db, q, s))), post = (p, fn) => r.post(p, wrap((q, s) => fn(q.db, q, s))), patch = (p, fn) => r.patch(p, wrap((q, s) => fn(q.db, q, s))), del = (p, fn) => r.delete(p, wrap((q, s) => fn(q.db, q, s)));

  // From here on, `db` is the signed-in person's own space.
  post('/logout', (db, req, res) => logout(db, req, res, req.body?.everywhere === true));
  post('/password', (db, req) => changePassword(db, req));

  // ---- Setup data the screens share ----
  get('/base', async (db, req) => {
    const [look, accounts, categories, todo, closed, bal] = await Promise.all([
      db.query("select value from settings where key = 'theme'"),
      db.query('select a.*, (select count(*) from entries e where e.account_id = a.id)::int as payments from accounts a order by created_at'),
      db.query('select * from categories order by sort, name'), toDoCounts(db, hidden(req)), db.query('select month from closed_months'),
      balances(db),
    ]);
    return { email: req.email, accounts: accounts.map((a) => ({ ...a, balance: bal.find((b) => b.id === a.id) || null })), categories, groups: GROUPS, todo, closed: closed.map((c) => c.month), theme: isTheme(look[0]?.value) ? look[0].value : 'classic', today: indiaNow().date };
  });
  // The look is kept with the payments, so the phone and the laptop always match.
  post('/theme', async (db, req) => {
    if (!isTheme(req.body?.theme)) throw bad('Choose one of the themes.');
    await db.query("insert into settings (key, value) values ('theme', $1::jsonb) on conflict (key) do update set value = excluded.value", [JSON.stringify(req.body.theme)]);
    return { ok: true };
  });
  get('/stats', (db, req) => {
    const from = month(req.query.from), to = month(req.query.to);
    if (to < from || to >= addMonths(from, 12)) throw bad('Choose up to 12 months.');
    return stats(db, { from, to, off: hidden(req) });
  });
  // What each account held at the end of a month, or by now for this month.
  get('/balances', (db, req) => { const m = month(req.query.month); return balances(db, `${m}-${daysInMonth(m)}`); });
  get('/summary', (db, req) => summary(db, { month: req.query.month ? month(req.query.month) : null, off: hidden(req) }));

  // ---- Payments ----
  get('/entries', async (db, req) => {
    const q = req.query, where = [], args = [hidden(req)];
    const add = (sql, v) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
    if (q.month) add('e.month = ?', month(q.month));
    if (q.day) add('e.date = ?', date(q.day));
    if (q.account) { if (q.account === 'none') where.push('e.account_id is null'); else add('e.account_id = ?::uuid', id(q.account)); }
    if (q.category === 'none') where.push('e.category_id is null'); else if (q.category) add('e.category_id = ?', text(q.category));
    if (q.group) add('e.bucket = ?', text(q.group));
    if (q.direction === 'in' || q.direction === 'out') add('e.direction = ?', q.direction);
    if (q.q) { args.push(`%${text(q.q, 60).replace(/[\\%_]/g, '\\$&')}%`); where.push(`(x.label ilike $${args.length} or x.payee ilike $${args.length} or x.vpa ilike $${args.length} or x.note ilike $${args.length} or x.ref ilike $${args.length} or (x.amount / 100)::text ilike $${args.length})`); }
    const rows = await db.query(withCounted(`select e.id, e.date, x.time, e.direction, e.amount, e.remaining, e.value, e.bucket, e.label, e.category_id, e.account_id, e.is_refund, x.payee, x.vpa, x.note, x.ref, x.channel, x.pair_id, x.label_by, x.category_by,
        (select string_agg(distinct f.source, ',') from facts f where f.entry_id = e.id) as sources,
        (select json_agg(json_build_object('id', d.id, 'person', d.person, 'status', d.status, 'due_on', d.due_on, 'amount', d.amount)) from dues d where d.entry_id = e.id and d.status <> 'dropped') as dues,
        (select d.person from due_payments p join dues d on d.id = p.due_id where p.entry_id = e.id limit 1) as due_from,
        (select s.name || ' · ' || m.name from split_payments p join split_members m on m.id = p.member_id join splits s on s.id = m.split_id where p.entry_id = e.id limit 1) as split_of
      from v e join entries x on x.id = e.id ${where.length ? `where ${where.join(' and ')}` : ''} order by e.date desc, x.time desc nulls last, x.created_at desc limit 3000`), args);
    return rows.map((e) => ({ ...e, amount: Number(e.amount), remaining: Number(e.remaining), value: Number(e.value) }));
  });
  get('/entries/:id', async (db, req) => {
    const [e] = await db.query('select * from entries where id = $1', [id(req.params.id)]);
    if (!e) throw bad('That payment was not found.', 404);
    const [facts, offsets, dues, pair, bill] = await Promise.all([
      db.query('select f.id, f.source, f.date, f.time, f.time_approx, f.payee, f.ref, f.narration, i.name as file from facts f left join imports i on i.id = f.import_id where entry_id = $1 order by f.created_at', [e.id]),
      db.query("select o.id, o.amount, o.made_by, x.id as other_id, x.label, x.payee, x.date, x.amount as other_amount, x.direction from offsets o join entries x on x.id = case when o.in_id = $1 then o.out_id else o.in_id end where o.in_id = $1 or o.out_id = $1", [e.id]),
      db.query("select id, person, amount, due_on, status from dues where entry_id = $1 and status <> 'dropped'", [e.id]),
      e.pair_id ? db.query('select e.id, a.bank, a.last4, a.name from entries e left join accounts a on a.id = e.account_id where e.id = $1', [e.pair_id]) : [],
      db.query('select s.name, m.name as person from split_payments p join split_members m on m.id = p.member_id join splits s on s.id = m.split_id where p.entry_id = $1 limit 1', [e.id]),
    ]);
    const used = offsets.reduce((s, o) => s + Number(o.amount), 0) + dues.reduce((s, d) => s + Number(d.amount), 0);
    return { ...e, amount: Number(e.amount), remaining: Math.max(0, Number(e.amount) - used), facts, offsets: offsets.map((o) => ({ ...o, amount: Number(o.amount), other_amount: Number(o.other_amount) })), dues: dues.map((d) => ({ ...d, amount: Number(d.amount) })), pair: pair[0] || null, bill: bill[0] || null };
  });
  post('/entries', async (db, req) => {
    const b = req.body || {};
    if (!['in', 'out'].includes(b.direction)) throw bad('Choose money in or money out.');
    const cash = b.cash === true;
    return addByHand(db, { cash, direction: b.direction, amount: paise(b.amount), date: b.date ? date(b.date) : null, label: need(b.label, 'a label', 60), category_id: text(b.category_id), account_id: !cash && b.account_id ? id(b.account_id) : null, note: text(b.note, 300) });
  });

  // Labels one payment, or many at once, and remembers the choice for the same payee.
  const relabel = (db, ids, b) => db.tx(async (t) => {
    const rows = await t.query('select * from entries where id = any($1::uuid[])', [ids]);
    if (!rows.length) throw bad('That payment was not found.', 404);
    const set = [], args = [ids];
    const put = (sql, v) => { args.push(v); set.push(`${sql} = $${args.length}`); };
    const label = 'label' in b ? text(b.label, 60) : undefined, cat = 'category_id' in b ? text(b.category_id) : undefined;
    if (label !== undefined) { put('label', label); put('label_by', 'you'); }
    if (cat !== undefined) { put('category_id', cat); put('category_by', 'you'); }
    if ('note' in b) put('note', text(b.note, 300));
    if ('is_refund' in b) put('is_refund', b.is_refund === true);
    if ('account_id' in b) put('account_id', b.account_id ? id(b.account_id) : null);
    if (set.length) await t.query(`update entries set ${set.join(', ')}, updated_at = now() where id = any($1::uuid[])`, args);
    let also = 0;
    if (b.remember && (label || cat)) {
      const keys = [...new Set(rows.flatMap(payeeKeys))];
      for (const k of keys) await t.query('insert into rules (key, label, category_id) values ($1,$2,$3) on conflict (key) do update set label = coalesce(excluded.label, rules.label), category_id = coalesce(excluded.category_id, rules.category_id)', [k, label || null, cat || null]);
      if (keys.length) {
        const dir = rows[0].direction;
        const others = (await t.query("select * from entries where direction = $1 and not (id = any($2::uuid[])) and (label_by is distinct from 'you' or category_by is distinct from 'you')", [dir, ids])).filter((e) => payeeKeys(e).some((k) => keys.includes(k)));
        for (const e of others) {
          const l = label && e.label_by !== 'you' ? label : e.label, c = cat && e.category_by !== 'you' ? cat : e.category_id;
          if (l === e.label && c === e.category_id) continue;
          await t.query('update entries set label = $2, label_by = $3, category_id = $4, category_by = $5, updated_at = now() where id = $1', [e.id, l, l === e.label ? e.label_by : 'rule', c, c === e.category_id ? e.category_by : 'rule']);
          also++;
        }
      }
    }
    return { ok: true, changed: rows.length, also };
  });
  patch('/entries/:id', (db, req) => relabel(db, [id(req.params.id)], req.body || {}));
  post('/label-many', (db, req) => { const ids = (req.body?.ids || []).slice(0, 2000).map(id); if (!ids.length) throw bad('Choose some payments.'); return relabel(db, ids, req.body); });
  del('/entries/:id', async (db, req) => { await db.query("update entries set status = 'removed' where id = $1", [id(req.params.id)]); await db.query('delete from offsets where in_id = $1 or out_id = $1', [req.params.id]); return { ok: true }; });
  post('/entries/:id/restore', async (db, req) => { await db.query("update entries set status = 'ok' where id = $1", [id(req.params.id)]); return { ok: true }; });
  post('/facts/:id/split', (db, req) => splitFact(db, id(req.params.id)));

  // ---- Cancelling money in against an expense ----
  post('/offsets', async (db, req) => db.tx(async (t) => {
    const a = id(req.body?.in_id), b = id(req.body?.out_id);
    const left = async (x, dir) => {
      const [e] = await t.query(`select e.id, e.amount - coalesce((select sum(amount) from offsets o where o.in_id = e.id or o.out_id = e.id), 0) - coalesce((select sum(amount) from dues d where d.entry_id = e.id and d.status <> 'dropped'), 0) - coalesce((select sum(amount) from due_payments p where p.entry_id = e.id), 0) as free from entries e where id = $1 and direction = $2 and status = 'ok' for update`, [x, dir]);
      if (!e) throw bad(dir === 'in' ? 'Choose money that came in.' : 'Choose a payment that went out.');
      return Number(e.free);
    };
    const amount = Math.min(await left(a, 'in'), await left(b, 'out'));
    if (amount <= 0) throw bad('One of these is already fully used.');
    const [x] = await t.query('insert into offsets (id, in_id, out_id, amount) values ($1,$2,$3,$4) on conflict (in_id, out_id) do update set amount = offsets.amount + excluded.amount returning id', [randomUUID(), a, b, amount]);
    await settleSplits(t);
    return { id: x.id, amount, bill: await shareOf(t, a, b) };
  }));
  del('/offsets/:id', async (db, req) => {
    // One made by a shared bill is there because that person is ticked, so they are unticked with it.
    const ticks = await db.query("select p.member_id, p.month from offsets o join split_payments p on p.entry_id = o.in_id join split_members m on m.id = p.member_id join split_bills b on b.split_id = m.split_id and b.month = p.month and b.entry_id = o.out_id where o.id = $1 and o.made_by = 'split'", [id(req.params.id)]);
    for (const k of ticks) await unmarkSplit(db, k.member_id, k.month);
    await db.query('delete from offsets where id = $1', [id(req.params.id)]);
    return { ok: true };
  });

  // ---- Things waiting for an answer ----
  get('/todo', async (db) => {
    const asks = await db.query('select * from asks order by created_at');
    const ids = [...new Set(asks.flatMap((a) => [a.entry_id, ...a.other_ids]))];
    const es = ids.length ? await db.query("select e.id, e.date, e.time, e.amount, e.direction, e.label, e.payee, e.vpa, e.ref, e.account_id, (select string_agg(distinct f.source, ',') from facts f where f.entry_id = e.id) as sources from entries e where id = any($1::uuid[])", [ids]) : [];
    const by = new Map(es.map((e) => [e.id, { ...e, amount: Number(e.amount) }]));
    return { asks: asks.map((a) => ({ id: a.id, why: a.why, entry: by.get(a.entry_id), others: a.other_ids.map((o) => by.get(o)).filter(Boolean) })), unread: await db.query('select id, text, created_at from unread order by created_at desc limit 100') };
  });
  post('/asks/:id', (db, req) => answerAsk(db, id(req.params.id), req.body?.same_as ? id(req.body.same_as) : null));
  del('/unread/:id', async (db, req) => { await db.query('delete from unread where id = $1', [id(req.params.id)]); return { ok: true }; });

  // ---- Statements and pasted messages ----
  post('/imports', async (db, req) => {
    const b = req.body || {};
    if (!['bank', 'app'].includes(b.kind)) throw bad('Unknown kind of statement.');
    if (!Array.isArray(b.rows) || !b.rows.length) throw bad('There are no payments in this file.');
    if (b.rows.length > 10000) throw bad('That is more than 10,000 payments. Upload a shorter period.');
    const digits = (v) => (/^\d{2,4}$/.test(String(v || '')) ? String(v) : null), code = (v) => (/^[A-Z]{2,10}$/.test(String(v || '')) ? v : null);
    const rows = b.rows.map((x) => ({ date: date(x.date), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time || '') ? x.time : null, amount: paise(x.amount), direction: x.direction === 'in' ? 'in' : 'out', ref: /^[A-Z0-9]{6,30}$/i.test(x.ref || '') ? x.ref : null,
      balance: Number.isSafeInteger(x.balance) ? x.balance : null, payee: text(x.payee, 80), vpa: text(x.vpa, 80)?.toLowerCase() || null, narration: text(x.narration, 400), isRefund: x.isRefund === true, bank: code(x.bank), last4: digits(x.last4), channel: text(x.channel, 12) }));
    const out = await takeStatement(db, { name: need(b.name, 'a file name', 120), kind: b.kind, accountId: b.account_id ? id(b.account_id) : null, bank: code(b.bank), last4: digits(b.last4), rows });
    await matchSplits(db, null);
    return out;
  });
  get('/imports', async (db) => db.query('select * from imports order by created_at desc limit 200'));
  del('/imports/:id', async (db, req) => db.tx(async (t) => {
    const ids = (await t.query('delete from facts where import_id = $1 returning entry_id', [id(req.params.id)])).map((x) => x.entry_id);
    const gone = ids.length ? await t.query('delete from entries e where id = any($1::uuid[]) and not exists (select 1 from facts f where f.entry_id = e.id) returning id', [ids]) : [];
    await t.query('delete from imports where id = $1', [req.params.id]);
    return { removed: gone.length };
  }));
  post('/paste', async (db, req) => {
    const parts = String(req.body?.text || '').slice(0, 200000).split(/\n\s*\n+/).map((s) => s.trim()).filter(Boolean).slice(0, 500);
    if (!parts.length) throw bad('Paste a bank message first.');
    const tally = {}; let last = null;
    for (const p of parts) { const x = await takeMessage(db, p, { source: 'paste' }); tally[x.result] = (tally[x.result] || 0) + 1; last = x; }
    await matchSplits(db, null);
    return { tally, last: parts.length === 1 ? last : null };
  });

  // ---- How each payment got here ----
  get('/logs', (db, req) => listLogs(db, { show: String(req.query.show || ''), limit: Math.min(5000, Math.max(1, Number.parseInt(req.query.limit, 10) || 100)) }));
  get('/logs/:id', (db, req) => listFile(db, id(req.params.id)));

  // ---- Accounts and categories ----
  patch('/accounts/:id', async (db, req) => {
    const b = req.body || {}, set = [], args = [id(req.params.id)];
    const put = (c, v) => { args.push(v); set.push(`${c} = $${args.length}`); };
    if ('name' in b) put('name', text(b.name, 40));
    if ('owner' in b) { if (![null, 'me', 'father', 'other'].includes(b.owner)) throw bad('Choose whose account this is.'); put('owner', b.owner); }
    if ('is_invest' in b) put('is_invest', b.is_invest === true);
    if (set.length) await db.query(`update accounts set ${set.join(', ')} where id = $1`, args);
    if (b.is_invest === true) await db.query("update entries set category_id = 'other-invest', category_by = 'auto' where account_id = $1 and direction = 'out' and category_id is null", [args[0]]);
    return { ok: true };
  });
  post('/accounts/:id/merge', async (db, req) => db.tx(async (t) => {
    const from = id(req.params.id), to = id(req.body?.into);
    if (from === to) throw bad('Choose a different account.');
    await t.query('update entries set account_id = $2 where account_id = $1', [from, to]);
    await t.query('update imports set account_id = $2 where account_id = $1', [from, to]);
    await t.query('delete from accounts where id = $1', [from]);
    return { ok: true };
  }));
  const grp = (v) => { if (!GROUPS.some((g) => g.id === v)) throw bad('Choose a group.'); return v; };
  post('/categories', async (db, req) => { const c = `c-${randomUUID().slice(0, 8)}`; await db.query('insert into categories (id, name, grp, icon, sort) values ($1,$2,$3,$4,5)', [c, need(req.body?.name, 'a name', 40), grp(req.body?.grp), text(req.body?.icon, 8) || '🏷️']); return { id: c }; });
  patch('/categories/:id', async (db, req) => {
    const b = req.body || {};
    await db.query('update categories set name = coalesce($2, name), grp = coalesce($3, grp), icon = coalesce($4, icon), hidden = coalesce($5, hidden) where id = $1', [text(req.params.id), text(b.name, 40), b.grp ? grp(b.grp) : null, text(b.icon, 8), typeof b.hidden === 'boolean' ? b.hidden : null]);
    return { ok: true };
  });

  // ---- Dues, splits, reminders ----
  get('/dues', async (db) => { await freshSplits(db); return { dues: await listDues(db), owes: await listOwes(db), splits: await listSplits(db), reminders: await remindersFor(db) }; });
  post('/dues', (db, req) => { const b = req.body || {}; return addDue(db, { person: need(b.person, "the person's name", 60), amount: b.amount ? paise(b.amount) : null, given_on: b.given_on ? date(b.given_on) : null, due_on: b.due_on ? date(b.due_on) : null, note: text(b.note, 200), entry_id: b.entry_id ? id(b.entry_id) : null }); });
  patch('/dues/:id', async (db, req) => { const b = req.body || {}; await db.query('update dues set person = coalesce($2, person), due_on = $3, note = $4 where id = $1', [id(req.params.id), text(b.person, 60), b.due_on ? date(b.due_on) : null, text(b.note, 200)]); return { ok: true }; });
  post('/dues/:id/clear', (db, req) => payDue(db, id(req.params.id), { entry_id: req.body?.entry_id ? id(req.body.entry_id) : null, amount: req.body?.amount ? paise(req.body.amount) : null }));
  const few = (l) => { if (!Array.isArray(l) || !l.length || l.length > 200) throw bad('Choose a due.'); return l.map(id); };
  post('/dues/clear', (db, req) => payDue(db, few(req.body?.ids), { entry_id: req.body?.entry_id ? id(req.body.entry_id) : null, amount: req.body?.amount ? paise(req.body.amount) : null }));
  get('/dues/:id/payments', (db, req) => duePayments(db, id(req.params.id)));
  post('/dues/:id/skip', (db, req) => skipMatch(db, id(req.params.id), id(req.body?.entry_id), req.body?.skip !== false));
  post('/dues/undo', (db, req) => undoPay(db, few(req.body?.payments)));
  // Money you have to pay a friend, and setting it against what they owe you.
  post('/owes', (db, req) => { const b = req.body || {}; return addOwe(db, { person: need(b.person, "the person's name", 60), amount: paise(b.amount), given_on: b.given_on ? date(b.given_on) : null, due_on: b.due_on ? date(b.due_on) : null, note: text(b.note, 200) }); });
  post('/owes/pay', (db, req) => payOwe(db, few(req.body?.ids), { entry_id: req.body?.entry_id ? id(req.body.entry_id) : null, amount: req.body?.amount ? paise(req.body.amount) : null }));
  post('/owes/settle', (db, req) => settle(db, few(req.body?.owes), few(req.body?.dues)));
  post('/owes/undo', (db, req) => undoOwe(db, few(req.body?.payments)));
  post('/owes/:id/reopen', (db, req) => reopenOwe(db, id(req.params.id)));
  patch('/owes/:id', async (db, req) => { const b = req.body || {}; await db.query('update owes set person = coalesce($2, person), due_on = $3, note = $4 where id = $1', [id(req.params.id), text(b.person, 60), b.due_on ? date(b.due_on) : null, text(b.note, 200)]); return { ok: true }; });
  del('/owes/:id', (db, req) => dropOwe(db, id(req.params.id)));
  post('/dues/:id/reopen', (db, req) => reopenDue(db, id(req.params.id)));
  // Giving up on a due makes it an ordinary expense again.
  del('/dues/:id', async (db, req) => { await db.query('delete from due_payments where due_id = $1', [id(req.params.id)]); await db.query("update dues set status = 'dropped' where id = $1", [req.params.id]); return { ok: true }; });

  const dayOf = (n) => { if (!Number.isInteger(n) || n < 1 || n > 31) throw bad('Choose the day it starts on.'); return n; };
  const split = (b) => {
    if (!Array.isArray(b?.members) || !b.members.length || b.members.length > 30) throw bad('Add at least one person.');
    return { name: need(b.name, 'a name', 40), icon: text(b.icon, 8), category_id: text(b.category_id), start_month: b.start_month ? month(b.start_month) : indiaNow().date.slice(0, 7), start_day: b.start_day == null ? null : dayOf(b.start_day), entry_id: b.entry_id ? id(b.entry_id) : null, members: b.members.map((m) => ({ id: m.id ? id(m.id) : null, name: need(m.name, "each person's name", 60), share: paise(m.share) })) };
  };
  post('/splits', (db, req) => saveSplit(db, null, split(req.body)));
  patch('/splits/:id', (db, req) => saveSplit(db, id(req.params.id), split(req.body)));
  post('/splits/:id/bill', (db, req) => chooseBill(db, id(req.params.id), month(req.body?.month), req.body?.entry_id ? id(req.body.entry_id) : null));
  del('/splits/:id', async (db, req) => { await db.query('delete from splits where id = $1', [id(req.params.id)]); await syncBills(db); return { ok: true }; });
  post('/members/:id/paid', (db, req) => markSplit(db, id(req.params.id), { month: month(req.body?.month), entry_id: req.body?.entry_id ? id(req.body.entry_id) : null }));
  del('/members/:id/paid/:month', (db, req) => unmarkSplit(db, id(req.params.id), month(req.params.month)));

  get('/push-key', async (db) => ({ key: await publicKey(db) }));
  post('/push', async (db, req) => {
    const s = req.body || {};
    if (!goodEndpoint(s.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') throw bad('This device could not be added.');
    await db.query('insert into push_devices (endpoint, keys, device) values ($1,$2::jsonb,$3) on conflict (endpoint) do update set keys = excluded.keys', [s.endpoint.slice(0, 1000), JSON.stringify({ p256dh: s.keys.p256dh.slice(0, 200), auth: s.keys.auth.slice(0, 100) }), text(s.device, 40)]);
    return { ok: true };
  });
  post('/push/test', async (db) => ({ sent: await push(db, { title: 'Reminders are on', body: 'This is how a reminder will look.', url: '/dues' }) }));
  post('/push/off', async (db, req) => { await db.query('delete from push_devices where endpoint = $1', [String(req.body?.endpoint || '')]); return { ok: true }; });

  // ---- Finishing a month ----
  post('/months/:month/close', async (db, req) => db.tx(async (t) => {
    const m = month(req.params.month);
    const a = await t.query("update facts set narration = null where substr(date, 1, 7) = $1 and narration is not null returning id", [m]);
    const b = await t.query("delete from unread where to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM') = $1 returning id", [m]);
    await t.query('insert into closed_months (month) values ($1) on conflict do nothing', [m]);
    return { cleared: a.length + b.length };
  }));
  del('/months/:month/close', async (db, req) => { await db.query('delete from closed_months where month = $1', [month(req.params.month)]); return { ok: true }; });

  // ---- Phone keys: kept for the whole app, so each query names the person ----
  get('/phone-keys', (db) => db.root.query('select id, name, created_at, last_used_at, received, saved from diary.phone_keys where person_id = $1 order by created_at desc', [db.person]));
  post('/phone-keys', async (db, req) => { const key = newPhoneKey(); await db.root.query('insert into diary.phone_keys (id, person_id, key_hash, name) values ($1,$2,$3,$4)', [randomUUID(), db.person, sha(key), text(req.body?.name, 40) || 'iPhone']); return { key }; });
  del('/phone-keys/:id', async (db, req) => { await db.root.query('delete from diary.phone_keys where id = $1 and person_id = $2', [id(req.params.id), db.person]); return { ok: true }; });

  // ---- Your data is yours ----
  get('/export.csv', async (db, req, res) => {
    const rows = await db.query("select e.date, e.time, e.direction, e.amount, e.label, c.name as category, c.grp, a.bank, a.last4, e.payee, e.vpa, e.ref, e.is_refund or exists (select 1 from split_payments p where p.entry_id = e.id) as is_refund, e.note from entries e left join categories c on c.id = e.category_id left join accounts a on a.id = e.account_id where e.status = 'ok' order by e.date, e.time");
    // A leading = + - @ would make a spreadsheet run the text as a formula.
    const cell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ['Date', 'Time', 'Money', 'Amount', 'Label', 'Category', 'Group', 'Bank', 'Account ending', 'Name', 'UPI ID', 'Reference', 'Refund', 'Note'];
    const body = rows.map((e) => [e.date, e.time, e.direction === 'in' ? 'In' : 'Out', (Number(e.amount) / 100).toFixed(2), e.label, e.category, GROUPS.find((g) => g.id === e.grp)?.name, e.bank, e.last4, e.payee, e.vpa, e.ref, e.is_refund ? 'Yes' : '', e.note].map(cell).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="my-expense-diary-${indiaNow().date}.csv"`);
    res.send(`\uFEFF${[head.join(','), ...body].join('\r\n')}`);
  });
  post('/erase', async (db, req) => {
    await checkPassword(db, req.body?.password);
    await db.tx(async (t) => { await t.exec('truncate entries, facts, asks, offsets, dues, due_payments, owes, owe_payments, splits, split_members, split_payments, split_skips, imports, accounts, rules, unread, closed_months, sent cascade'); });
    return { ok: true };
  });

  app.use('/api', r);
  app.use('/api', (req, res, next) => next(bad('Not found.', 404)));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || err.statusCode || 500;
    // Never write what was sent into the logs: it may be a bank message.
    if (status >= 500) console.error(req.method, req.path, err.code || err.name, err.setup ? err.message : String(err.message || '').slice(0, 160));
    res.status(status).json({ error: status >= 500 ? (err.setup ? err.message : 'Something went wrong. Try again in a moment.') : status === 413 ? 'That file is too large to send in one go.' : err.type ? 'That could not be read.' : err.message });
  });
  return app;
}
