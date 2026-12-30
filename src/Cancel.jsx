import { useDeferredValue, useState } from 'react';
import { rupees, toPaise } from '../shared/money.js';
import { dayName } from '../shared/dates.js';
import { findPayments } from '../shared/find.js';
import { byPerson } from '../shared/dues.js';
import { useApp, useLoad, useAction, api, go, Amount, Seg, Loading, Sheet, offQuery } from './lib.jsx';

const year = String(new Date().getFullYear());
export const dayYear = (d) => `${dayName(d)}${d.slice(0, 4) === year ? '' : ` ${d.slice(0, 4)}`}`;
export const usable = (e) => e.remaining > 0 && e.bucket !== 'none' && (!e.split_of || e.remaining < e.amount);
/** Open dues, one per person, shaped so that they can be searched like payments. */
export const openDues = (dues) => byPerson(dues || []).map((d) => ({ ...d, label: d.person, payee: d.list.map((x) => x.entry_label).filter(Boolean).join(', '), note: d.list.map((x) => x.note).filter(Boolean).join(', '), amount: d.left, remaining: d.left }));
export const aboutDue = (d) => (d.list.length > 1 ? `${d.list.length} dues since ${dayYear(d.given_on)}` : `Given ${dayYear(d.given_on)}${d.payee && d.payee !== d.person ? ` for ${d.payee}` : ''}`);
const nameOf = (e) => e.person || e.label || e.payee || e.vpa || 'No name';

/** Cancels money in against an expense, a due or a category. `to` is { entry }, { due } or { cat }, and `part` is how much, if not all. Resolves to what was left, or nothing if it failed. */
export function useCancel() {
  const { say } = useApp(), [run, busy] = useAction();
  const join = async (inn, to, part) => {
    if (busy || !inn) return undefined;
    if (to.cat) {
      const r = await run(() => api('PATCH', `/entries/${inn.id}`, { category_id: to.cat.id })); if (!r) return undefined;
      say(['flat', 'normal', 'extra', 'invest'].includes(to.cat.grp) ? `Taken out of Earnings. It lowers ${to.cat.name} instead.` : `Moved to ${to.cat.name}.`);
      return {};
    }
    if (to.due) {
      const d = to.due, r = await run(() => api('POST', '/dues/clear', { ids: d.ids, entry_id: inn.id, amount: part || undefined })); if (!r) return undefined;
      say(r.left ? `${rupees(r.left)} is still due from ${d.person}.` : `${d.person}'s due is cleared.`, { text: 'Undo', run: () => run(() => api('POST', '/dues/undo', { payments: r.payments }), 'The due is open again.') });
      return part ? { a: part, b: d.left, left: d.left - part } : { a: inn.remaining, b: d.left, left: d.left - inn.remaining };
    }
    const o = to.entry, r = await run(() => api('POST', '/offsets', { in_id: inn.id, out_id: o.id, amount: part || undefined })); if (!r) return undefined;
    const used = part || inn.remaining, left = o.remaining - used;
    const bill = r.bill, what = left === 0 ? 'They cancel out.' : left > 0 ? `${rupees(left)} of the expense still counts.` : `${rupees(-left)} still counts as earning.`;
    const undo = () => run(() => (r.was ? api('PATCH', `/offsets/${r.id}`, { amount: r.was }) : api('DELETE', `/offsets/${r.id}`)), r.was ? 'Back to what it was.' : 'They count separately again.');
    if (bill && !bill.person && bill.unpaid) say(`Cancelled. Whose ${bill.name} share is it?`, { text: 'Choose', run: () => go(`/dues/${bill.id}`) });
    else say(bill?.person ? `${bill.person} is ticked in ${bill.name}. ${what}` : what, { text: 'Undo', run: undo });
    return { a: used, b: o.remaining, left };
  };
  return [join, busy];
}

const Nothing = ({ find, children }) => <div className="card empty">{find ? <><b>Nothing matches that</b><span>Try a shorter word, or the amount.</span></> : <span>{children}</span>}</div>;

/** How much of the money is used. All of it is filled in, so one tap is enough. `out` is the expense or the due. */
function HowMuch({ inn, out, due, max, start = max, busy, done, back }) {
  const { data: owed } = useLoad('/dues'), [text, setText] = useState(String(start / 100)), v = toPaise(text), ok = v > 0 && v <= max;
  const bill = !due && owed?.splits.find((s) => Object.values(s.bills).some((b) => b.id === out.id)), share = bill?.members[0]?.share;
  const parts = share ? [1, 2, 3, 4, 5].map((n) => n * share).filter((n) => n < max) : [], full = v === max ? inn.free : v, n = share && full >= share ? (full % share ? 1 : full / share) : 0;
  return <form className="form" onSubmit={(e) => { e.preventDefault(); if (ok) done(v); }}>
    <div className="chosen in"><div style={{ minWidth: 0 }}><small>Money in</small><b>{inn.name}</b></div><div className="num">+{rupees(inn.free)}</div></div>
    <div className={`chosen ${due ? 'due' : 'out'}`}><div style={{ minWidth: 0 }}><small>{due ? 'Owes you' : 'Expense'}</small><b>{out.name}</b></div><div className="num">{due ? '' : '−'}{rupees(out.free)}</div></div>
    <label className="field"><span>How much to cancel</span><Amount value={text} set={setText} /></label>
    <div className="chips" style={{ flexWrap: 'wrap', margin: 0, padding: 0 }}><button type="button" className="chip" aria-pressed={v === max} onClick={() => setText(String(max / 100))}>All {rupees(max)}</button>{parts.map((p) => <button type="button" key={p} className="chip" aria-pressed={v === p} onClick={() => setText(String(p / 100))}>{rupees(p)}</button>)}</div>
    {ok ? <p className="note">{rupees(inn.free - v)} of the money and {rupees(out.free - v)} of the {due ? 'due' : 'expense'} will be left.{share && (n ? ` This pays for ${n === 1 ? 'one month' : `${n} months`} of ${bill.name}.` : ` This is less than a ${rupees(share)} share, so nobody is ticked in ${bill.name}.`)}</p> : <p className="note due">Enter an amount up to {rupees(max)}.</p>}
    <button className="btn go wide" disabled={busy || !ok}>Cancel {ok ? rupees(v) : ''} out</button>
    <button type="button" className="textbtn" onClick={back}>Go back</button></form>;
}
/** Changes how much of two payments cancels, after it was done. `e` is the open payment and `o` the line on it. */
export function ChangeSheet({ e, o, onClose }) {
  const [run, busy] = useAction(), me = { id: e.id, name: nameOf(e), free: e.remaining + o.amount }, other = { id: o.other_id, name: o.label || o.payee || 'A payment', free: o.other_free + o.amount }, money = e.direction === 'in';
  const save = async (amount) => { if (await run(() => api('PATCH', `/offsets/${o.id}`, { amount }), `${rupees(amount)} is cancelled now.`)) onClose(); };
  return <Sheet title="Change the amount" onClose={onClose}><HowMuch inn={money ? me : other} out={money ? other : me} max={Math.min(me.free, other.free)} start={o.amount} busy={busy} done={save} back={onClose} /></Sheet>;
}

/** One side is already chosen and stays on top. Below it is only the other side, from every month, with a search. */
export function CancelSheet({ entry, due, first = null, onClose, onDone = onClose }) {
  const { base, off } = useApp(), [join, busy] = useCancel(), from = entry || due, money = entry?.direction === 'in';
  const [text, setText] = useState(''), find = useDeferredValue(text.trim()), [show, setShow] = useState('pay'), [to, setTo] = useState(first);
  const { data, error } = useLoad(`/entries?direction=${money ? 'out' : 'in'}${offQuery(off)}`), { data: owed, error: noDues } = useLoad(money ? '/dues' : null);
  const all = (data || []).filter(usable), same = (e) => e.remaining === from.remaining;
  const list = find ? findPayments(all, find, base.categories) : [...all].sort((a, b) => same(b) - same(a) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const dues = findPayments(openDues(owed?.dues), find, base.categories);
  const finish = async (x, part) => { const r = await (money ? join(entry, x, part) : join(x.entry, entry ? { entry } : { due }, part)); if (r) onDone(r); };
  const pick = (x) => (x.cat ? finish(x) : setTo(x));
  if (to) {
    const inn = money ? entry : to.entry, d = money ? to.due : due, out = d || (money ? to.entry : entry), size = (x) => x.left ?? x.remaining, max = Math.min(inn.remaining, size(out));
    return <Sheet title="Cancel out" onClose={onClose}><HowMuch inn={{ id: inn.id, name: nameOf(inn), free: inn.remaining }} out={{ id: out.id, name: nameOf(out), free: size(out) }} due={Boolean(d)} max={max} busy={busy} done={(v) => finish(to, v === max ? undefined : v)} back={() => (first ? onClose() : setTo(null))} /></Sheet>;
  }
  const result = (other) => { const left = money ? other - from.remaining : from.remaining - other; return <span className={left === 0 ? 'zero' : ''}>{left === 0 ? 'Cancels to ₹0' : left > 0 ? `${rupees(left)} ${due || show === 'due' ? 'still due' : 'of the expense left'}` : `${rupees(-left)} of the money left`}</span>; };
  const dueRows = <section className="rows">{dues.map((d) => <button key={d.key} className="row" disabled={busy} style={{ '--c': 'var(--due-fill)' }} onClick={() => pick({ due: d })}><div className="badge">🤝</div><div style={{ minWidth: 0 }}><b>{d.person} owes you</b><small><span>{aboutDue(d)}</span>{result(d.left)}</small></div><div className="amt num due">{rupees(d.left)}</div></button>)}</section>;
  const sign = money ? '−' : '+';
  return <Sheet title="Cancel out" onClose={onClose}>
    <div className={`chosen ${money ? 'in' : due ? 'due' : 'out'}`}><div style={{ minWidth: 0 }}><small>{money ? 'Money in' : due ? 'Owes you' : 'Expense'}</small><b>{nameOf(from)}</b><small>{due ? aboutDue(due) : dayYear(entry.date)}</small></div><div className="num">{money ? '+' : due ? '' : '−'}{rupees(from.remaining)}</div></div>
    {money && <Seg label="Cancel it against" value={show} set={setShow} options={[['pay', 'An expense'], ['due', 'A due'], ['cat', 'A category']]} />}
    <h3 style={{ margin: 0 }}>{!money ? 'Which money in cancels it?' : show === 'pay' ? 'Which expense does it cancel?' : show === 'due' ? 'Whose due does it clear?' : 'Which category does it lower?'}</h3>
    {show !== 'cat' && <label className="field"><span className="sr">Search</span><input className="input" type="search" placeholder={show === 'due' ? 'Search name or amount' : 'Search name, category or amount'} value={text} onChange={(x) => setText(x.target.value)} /></label>}
    {show === 'cat' ? <div className="form">{['flat', 'normal', 'extra'].map((g) => <div key={g}><h3 style={{ marginBottom: 8 }}>{base.groups.find((x) => x.id === g).name}</h3><div className="catdrop">{base.categories.filter((c) => c.grp === g && !c.hidden).map((c) => <button type="button" key={c.id} className="catbtn" disabled={busy} style={{ '--c': `var(--${g})` }} onClick={() => pick({ cat: c })}><span>{c.icon}</span>{c.name}</button>)}</div></div>)}</div>
      : show === 'due' ? (!owed ? <Loading error={noDues} /> : dues.length ? dueRows : <Nothing find={find}>Nobody owes you anything right now.</Nothing>)
        : !data ? <Loading error={error} /> : <>
          {money && find && dues.length > 0 && dueRows}
          {list.length > 0 && <section className="rows">{list.slice(0, 100).map((e) => { const c = base.categories.find((x) => x.id === e.category_id); return <button key={e.id} className="row" disabled={busy} style={{ '--c': money ? `var(--${c?.grp || 'unsorted'})` : 'var(--in-fill)' }} onClick={() => pick({ entry: e })}><div className="badge">{c?.icon || (money ? '❔' : '💰')}</div><div style={{ minWidth: 0 }}><b>{nameOf(e)}</b><small><span>{dayYear(e.date)}</span>{c && <span>{c.name}</span>}{result(e.remaining)}</small></div><div className={`amt num ${money ? 'out' : 'in'}`}>{sign}{rupees(e.remaining)}</div></button>; })}</section>}
          {!list.length && !(money && find && dues.length) && <Nothing find={find}>{money ? 'No expenses are left to cancel.' : 'No money in is left to cancel.'}</Nothing>}
          <p className="soft small">Every month is here, the same amount first.{list.length > 100 ? ` The first 100 of ${list.length} are shown, so search for an older one.` : ''}</p></>}
  </Sheet>;
}
