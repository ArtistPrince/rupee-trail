import { useState } from 'react';
import { rupees } from '../shared/money.js';
import { dayName } from '../shared/dates.js';
import { payeeKeys } from '../shared/labels.js';
import { useApp, useLoad, useAction, api, Loading, Top, Sheet, Switch, Icon, Link, accountName, offQuery } from './lib.jsx';
import { CategoryPick, AddSheet, clock } from './Payments.jsx';
import { OwnerPick } from './Banks.jsx';
import { MonthPick } from './Home.jsx';

const SOURCE = { sms: 'Message', bank: 'Statement', app: 'UPI app', hand: 'By hand' };
/** Everything that needs the person: possible repeats, new accounts, payments with no label. Built to be done in one go at month end. */
export function Label() {
  const { base, off, month, setMonth } = useApp(), [run, busy] = useAction();
  const { data: todo, error } = useLoad('/todo'), { data: list } = useLoad(`/entries?month=${month}${offQuery(off)}`);
  const [pick, setPick] = useState(null), [adding, setAdding] = useState(null);
  if (!todo || !list) return <div className="main"><Top title="To label" back="/" /><Loading error={error} /></div>;
  const need = list.filter((e) => e.bucket !== 'none' && e.remaining > 0 && (!e.label || (!e.category_id && !e.is_refund)));
  const groups = [...Map.groupBy(need, (e) => `${e.direction}|${payeeKeys(e)[0] || e.id}`).values()].sort((a, b) => sum(b) - sum(a)), fresh = base.accounts.length > 1 ? base.accounts.filter((a) => !a.owner) : [];
  return <div className="main rise">
    <Top title="To label" back="/" sub="One choice labels the whole month’s payments to the same person or shop." />
    {todo.asks.length > 0 && <section className="card"><h2>Are these the same payment?</h2><p className="soft small" style={{ marginBottom: 12 }}>The second one isn't counted until you answer.</p>{todo.asks.map((a) => <div key={a.id} className="note" style={{ marginBottom: 12, display: 'grid', gap: 10 }}><b>{a.why}</b><div className="pair">{[a.others[0], a.entry].filter(Boolean).map((e) => <div key={e.id}><div className={`num ${e.direction}`} style={{ fontSize: 20, fontWeight: 700 }}>{rupees(e.amount)}</div><div className="small">{e.label || e.vpa || 'No name'}</div><div className="soft small">{dayName(e.date)}{e.time ? `, ${clock(e.time)}` : ''}<br />{e.sources?.split(',').map((s) => SOURCE[s]).join(', ')}</div></div>)}</div><div className="btnrow"><button className="btn go" disabled={busy} onClick={() => run(() => api('POST', `/asks/${a.id}`, { same_as: a.others[0]?.id }), 'Counted once.')}>Same payment</button><button className="btn" disabled={busy} onClick={() => run(() => api('POST', `/asks/${a.id}`, {}), 'Kept as two.')}>Two payments</button></div></div>)}</section>}
    {fresh.length > 0 && <section className="card form"><h2 style={{ margin: 0 }}>Whose accounts are these?</h2>{fresh.map((a) => <div key={a.id} className="form" style={{ gap: 8 }}><div className="headrow" style={{ margin: 0 }}><b>{accountName(a)}</b><Link to={`/banks/${a.id}`}>See payments</Link></div><OwnerPick a={a} /></div>)}</section>}
    {todo.unread.length > 0 && <section className="card"><h2>Messages I couldn't read fully</h2>{todo.unread.map((u) => <div key={u.id} className="note" style={{ marginBottom: 10 }}><p style={{ overflowWrap: 'anywhere' }}>{u.text}</p><div className="btnrow" style={{ marginTop: 10 }}><button className="btn go" onClick={() => setAdding(u.id)}>Add it by hand</button><button className="btn" disabled={busy} onClick={() => run(() => api('DELETE', `/unread/${u.id}`), 'Deleted.')}>Not a payment</button></div></div>)}</section>}
    <MonthPick onpage month={month} set={setMonth} today={base.today} />
    {groups.length ? <section className="rows">{groups.map((g) => { const e = g[0], who = e.label || e.payee || e.vpa || 'No name on this one'; return <button key={e.id} className="row" onClick={() => setPick(g)} style={{ '--c': 'var(--due-fill)' }}><div className="badge">{e.label ? '🏷️' : '❔'}</div><div style={{ minWidth: 0 }}><b>{who}</b><small>{g.length > 1 ? `${g.length} payments` : dayName(e.date)}<span className="tag due">{e.label ? 'Needs a category' : 'Needs a label'}</span></small></div><div className={`amt num ${e.direction}`}>{e.direction === 'in' ? '+' : '−'}{rupees(sum(g))}</div></button>; })}</section> : <div className="card empty"><b>Everything here is labelled</b><span>Go to the dashboard to mark the month done.</span><Link className="btn go" to="/">Open dashboard</Link></div>}
    {pick && <GroupSheet list={pick} onClose={() => setPick(null)} />}
    {adding && <AddSheet paid="bank" onAdded={() => run(() => api('DELETE', `/unread/${adding}`))} onClose={() => setAdding(null)} />}
  </div>;
}
const sum = (g) => g.reduce((n, e) => n + e.remaining, 0);

function GroupSheet({ list, onClose }) {
  const { say } = useApp(), [run, busy] = useAction(), e = list[0], [label, setLabel] = useState(e.label || ''), [cat, setCat] = useState(e.category_id), [keep, setKeep] = useState(false), known = payeeKeys(e).length > 0;
  const save = async () => { const r = await run(() => api('POST', '/label-many', { ids: list.map((x) => x.id), label, ...(cat ? { category_id: cat } : {}), remember: keep && known })); if (r) { say(r.also ? `${r.changed + r.also} payments labelled, other months included.` : `${r.changed} labelled.`); onClose(); } };
  return <Sheet title={list.length > 1 ? `${list.length} payments` : 'Label this payment'} onClose={onClose}><div><div className={`num ${e.direction}`} style={{ fontSize: 34, fontWeight: 730 }}>{rupees(sum(list))}</div><p className="soft small" style={{ overflowWrap: 'anywhere' }}>{[e.payee, e.vpa].filter(Boolean).join(', ') || 'The bank gave no name.'} {list.slice(0, 4).map((x) => dayName(x.date)).join('; ')}{list.length > 4 ? ' and more' : ''}</p></div><label className="field"><span>Label</span><input className="input" value={label} onChange={(x) => setLabel(x.target.value)} placeholder="Who or what was this?" maxLength={60} /></label><CategoryPick value={cat} set={setCat} direction={e.direction} />{known && <Switch on={keep} set={setKeep}>Use this every time for {e.payee || e.vpa || 'this payee'}</Switch>}<button className="btn go wide" disabled={busy || (!label.trim() && !cat)} onClick={save}><Icon name="tag" />Save</button></Sheet>;
}
