import { useDeferredValue, useState } from 'react';
import { rupees } from '../shared/money.js';
import { dayName } from '../shared/dates.js';
import { findPayments } from '../shared/find.js';
import { byPerson } from '../shared/dues.js';
import { useApp, useLoad, useAction, api, go, Seg, Loading, Sheet, offQuery } from './lib.jsx';

const year = String(new Date().getFullYear());
export const dayYear = (d) => `${dayName(d)}${d.slice(0, 4) === year ? '' : ` ${d.slice(0, 4)}`}`;
export const usable = (e) => e.remaining > 0 && e.bucket !== 'none' && !e.split_of;
/** Open dues, one per person, shaped so that they can be searched like payments. */
export const openDues = (dues) => byPerson(dues || []).map((d) => ({ ...d, label: d.person, payee: d.list.map((x) => x.entry_label).filter(Boolean).join(', '), note: d.list.map((x) => x.note).filter(Boolean).join(', '), amount: d.left, remaining: d.left }));
export const aboutDue = (d) => (d.list.length > 1 ? `${d.list.length} dues since ${dayYear(d.given_on)}` : `Given ${dayYear(d.given_on)}${d.payee && d.payee !== d.person ? ` for ${d.payee}` : ''}`);
const nameOf = (e) => e.person || e.label || e.payee || e.vpa || 'No name';

/** Cancels money in against an expense, a due or a category. `to` is { entry }, { due } or { cat }. Resolves to what was left, or nothing if it failed. */
export function useCancel() {
  const { say } = useApp(), [run, busy] = useAction();
  const join = async (inn, to) => {
    if (busy || !inn) return undefined;
    if (to.cat) {
      const r = await run(() => api('PATCH', `/entries/${inn.id}`, { category_id: to.cat.id })); if (!r) return undefined;
      say(['flat', 'normal', 'extra', 'invest'].includes(to.cat.grp) ? `Taken out of Earnings. It lowers ${to.cat.name} instead.` : `Moved to ${to.cat.name}.`);
      return {};
    }
    if (to.due) {
      const d = to.due, r = await run(() => api('POST', '/dues/clear', { ids: d.ids, entry_id: inn.id })); if (!r) return undefined;
      say(r.left ? `${rupees(r.left)} is still due from ${d.person}.` : `${d.person}'s due is cleared.`, { text: 'Undo', run: () => run(() => api('POST', '/dues/undo', { payments: r.payments }), 'The due is open again.') });
      return { a: inn.remaining, b: d.left, left: d.left - inn.remaining };
    }
    const o = to.entry, r = await run(() => api('POST', '/offsets', { in_id: inn.id, out_id: o.id })); if (!r) return undefined;
    const left = o.remaining - inn.remaining;
    const bill = r.bill, what = left === 0 ? 'They cancel out.' : left > 0 ? `${rupees(left)} of the expense still counts.` : `${rupees(-left)} still counts as earning.`;
    if (bill && !bill.person && bill.unpaid) say(`Cancelled. Whose ${bill.name} share is it?`, { text: 'Choose', run: () => go(`/dues/${bill.id}`) });
    else say(bill?.person ? `${bill.person} is ticked in ${bill.name}. ${what}` : what, { text: 'Undo', run: () => run(() => api('DELETE', `/offsets/${r.id}`), 'They count separately again.') });
    return { a: inn.remaining, b: o.remaining, left };
  };
  return [join, busy];
}

const Nothing = ({ find, children }) => <div className="card empty">{find ? <><b>Nothing matches that</b><span>Try a shorter word, or the amount.</span></> : <span>{children}</span>}</div>;

/** One side is already chosen and stays on top. Below it is only the other side, from every month, with a search. */
export function CancelSheet({ entry, due, onClose, onDone = onClose }) {
  const { base, off } = useApp(), [join, busy] = useCancel(), from = entry || due, money = entry?.direction === 'in';
  const [text, setText] = useState(''), find = useDeferredValue(text.trim()), [show, setShow] = useState('pay');
  const { data, error } = useLoad(`/entries?direction=${money ? 'out' : 'in'}${offQuery(off)}`), { data: owed, error: noDues } = useLoad(money ? '/dues' : null);
  const all = (data || []).filter(usable), same = (e) => e.remaining === from.remaining;
  const list = find ? findPayments(all, find, base.categories) : [...all].sort((a, b) => same(b) - same(a) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const dues = findPayments(openDues(owed?.dues), find, base.categories);
  const pick = async (to) => { const r = await (money ? join(entry, to) : join(to.entry, entry ? { entry } : { due })); if (r) onDone(r); };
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
