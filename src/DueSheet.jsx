import { useState } from 'react';
import { rupees } from '../shared/money.js';
import { dayName } from '../shared/dates.js';
import { useApp, useLoad, Sheet, Loading, accountName } from './lib.jsx';
import { EntrySheet, clock } from './Payments.jsx';

const full = (d) => `${dayName(d)} ${d.slice(0, 4)}`;
const Line = ({ title, sub, amount, tone, strong }) => <div className={`note ${strong ? 'due' : ''}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{title}</b>{sub && <><br /><span className="soft small">{sub}</span></>}</span><b className={`num ${tone || ''}`}>{rupees(amount)}</b></div>;

/** Where a due marked on a payment came from: the whole payment, how it was shared out, and what has come back. */
export function DueSheet({ d, onClose }) {
  const { data: e, error } = useLoad(`/entries/${d.entry_id}`), { data: back, error: lost } = useLoad(d.paid > 0 ? `/dues/${d.id}/payments` : null), [open, setOpen] = useState(false);
  if (open) return <EntrySheet id={d.entry_id} onClose={() => setOpen(false)} />;
  return <Sheet title={`${d.person}'s due`} onClose={onClose}>
    <div><div className={`num ${d.left ? 'due' : 'in'}`} style={{ fontSize: 40, fontWeight: 740, lineHeight: 1.1 }}>{rupees(d.amount)}</div><p className="soft">Given on {full(d.given_on)}{d.due_on ? `, due ${dayName(d.due_on)}` : ''}</p>{d.note && <p className="small soft" style={{ overflowWrap: 'anywhere' }}>{d.note}</p>}
      {d.paid > 0 && <p className="note in" style={{ marginTop: 10 }}>{d.left ? `${rupees(d.paid)} is back. ${rupees(d.left)} is still due.` : 'All of it is back.'}</p>}</div>
    {!e ? <Loading error={error} /> : <From e={e} d={d} open={() => setOpen(true)} />}
    {d.paid > 0 && <div className="field"><span>What came back</span>{!back ? <Loading error={lost} /> : back.map((p) => <Line key={p.id} title={p.settled ? `Settled with what you owed ${d.person}` : p.entry_id ? p.label || 'Money in' : 'Marked as paid'} sub={full(p.paid_on)} amount={p.amount} tone="in" />)}</div>}
  </Sheet>;
}
function From({ e, d, open }) {
  const { base } = useApp(), a = base.accounts.find((x) => x.id === e.account_id), to = [e.payee, e.vpa].filter(Boolean).join(', ');
  return <>
    <div className="field"><span>The payment it came from</span><div className="card" style={{ fontWeight: 400 }}>
      <div className="line" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}><b style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{e.label || e.payee || e.vpa || 'No name'}</b><b className="num out" style={{ fontSize: 22 }}>−{rupees(e.amount)}</b></div>
      <p className="soft small">{full(e.date)}{e.time ? `, ${clock(e.time)}` : ''}{a ? `, ${accountName(a)}` : e.channel === 'Cash' ? ', cash' : ''}</p>
      {to && <p className="soft small" style={{ overflowWrap: 'anywhere' }}>To {to}</p>}{e.ref && <p className="soft small">Reference {e.ref}</p>}{e.note && <p className="small" style={{ overflowWrap: 'anywhere' }}>{e.note}</p>}
      {e.status === 'removed' && <p className="small out">You removed this payment.</p>}</div></div>
    <div className="field"><span>How the {rupees(e.amount)} was shared out</span>
      {[...e.dues].sort((x, y) => (y.id === d.id) - (x.id === d.id)).map((x) => <Line key={x.id} strong={x.id === d.id} title={x.id === d.id ? `${x.person}, this due` : x.person} sub={x.status === 'cleared' ? 'Paid back' : 'Owes you'} amount={x.amount} />)}
      {e.offsets.map((o) => <Line key={o.id} title={`Cancelled against ${o.label || o.payee || 'a payment'}`} sub={`${full(o.date)}, ${rupees(o.other_amount)} came in`} amount={o.amount} />)}
      {e.remaining > 0 && <Line title="Your own part" sub="Counts in your spending" amount={e.remaining} />}</div>
    <button className="btn wide" onClick={open}>Open the full payment</button>
  </>;
}
