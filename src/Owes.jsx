import { useState } from 'react';
import { rupees, toPaise } from '../shared/money.js';
import { dayName } from '../shared/dates.js';
import { byPerson, personKey, samePeople } from '../shared/dues.js';
import { useApp, useLoad, useAction, api, Waves, Count, Sheet, Loading, Amount } from './lib.jsx';
import { when } from './Dues.jsx';

/** Money you have to pay friends. */
export function ToFriends({ owes, dues, add }) {
  const open = byPerson(owes), theirs = byPerson(dues), done = owes.filter((o) => o.status === 'cleared').sort((a, b) => (a.cleared_on < b.cleared_on ? 1 : -1));
  return <div className="main rise" style={{ padding: 0, margin: 0, maxWidth: 'none' }}>
    <section className="duehero" style={{ background: 'var(--out)', color: 'var(--card)' }}><Waves ink="var(--card)" /><div style={{ fontWeight: 600 }}>You have to pay</div><div className="big num" style={{ color: 'inherit' }}><Count value={open.reduce((n, d) => n + d.left, 0)} /></div><div>{open.length ? `To ${open.length === 1 ? '1 person' : `${open.length} people`}.` : 'You owe nobody right now.'}</div></section>
    {open.map((p) => <Person key={p.key} p={p} dues={theirs.find((d) => d.key === p.key)} />)}
    {!open.length && <div className="card empty"><b>Did a friend pay for you?</b><span>Add their name and the amount, so you remember to pay it back.</span><button className="btn go" onClick={add}>Add money you owe</button></div>}
    {done.length > 0 && <><h2 style={{ marginTop: 6 }}>Completed</h2>{done.slice(0, 30).map((o) => <Done key={o.id} o={o} />)}</>}
  </div>;
}
function Done({ o }) {
  const [run, busy] = useAction(), how = o.settled === o.amount ? `settled with what ${o.person} owed you` : o.settled ? `${rupees(o.settled)} settled, the rest paid` : 'paid';
  return <article className="duecard cleared"><div className="line"><h2>{o.person}</h2><span className="num in">✓ {rupees(o.amount)}</span></div>
    <p className="soft small">From {dayName(o.given_on)}, {how} on {dayName(o.cleared_on)}.{o.note ? ` ${o.note}` : ''}</p>
    <button className="textbtn" disabled={busy} onClick={() => run(() => api('POST', `/owes/${o.id}/reopen`), 'Open again.')}>Reopen this</button></article>;
}
function Person({ p, dues }) {
  const { base } = useApp(), [pay, setPay] = useState(false), [edit, setEdit] = useState(null), many = p.list.length > 1;
  const about = (o) => `Since ${dayName(o.given_on)}${o.due_on ? `, ${when(o.due_on, base.today)}` : ''}.${o.paid > o.settled ? ` ${rupees(o.paid - o.settled)} of ${rupees(o.amount)} is already paid.` : ''}${o.note ? ` ${o.note}` : ''}`;
  return <article className="duecard" style={{ borderColor: 'color-mix(in srgb, var(--out-fill) 50%, var(--card))' }}>
    <div className="line"><h2>{p.person}</h2><span className="num out">{rupees(p.left)}</span></div>
    {many ? p.list.map((o) => <div key={o.id} className="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b className="num">{rupees(o.left)}</b><br /><span className="soft small">{about(o)}</span></span><button className="textbtn" onClick={() => setEdit(o)}>Change</button></div>) : <p className="soft small">{about(p.list[0])}</p>}
    {p.settled > 0 && <p className="small in" style={{ fontWeight: 650 }}>✓ {rupees(p.settled)} already settled with what {p.person} owed you.</p>}
    {dues && <Settle person={p.person} owes={p} dues={dues} />}
    <div className="btnrow"><button className="btn go" onClick={() => setPay(true)}>I paid</button>{!many && <button className="btn" onClick={() => setEdit(p.list[0])}>Change</button>}</div>
    {pay && <PaySheet p={p} onClose={() => setPay(false)} />}
    {edit && <EditOwe o={edit} onClose={() => setEdit(null)} />}
  </article>;
}

/** Shown when one person is on both lists. The smaller amount is cleared and taken off the larger one. */
export function Settle({ person, owes, dues }) {
  const { say } = useApp(), [run, busy] = useAction(), take = Math.min(owes.left, dues.left), rest = dues.left - owes.left;
  const go = async () => { const r = await run(() => api('POST', '/owes/settle', { owes: owes.ids, dues: dues.ids })); if (r) say(r.owedToYou ? `Settled. ${person} still owes you ${rupees(r.owedToYou)}.` : r.youOwe ? `Settled. You still owe ${person} ${rupees(r.youOwe)}.` : `Settled. You and ${person} are even.`, { text: 'Undo', run: () => run(() => api('POST', '/owes/undo', { payments: r.payments }), 'Both are open again.') }); };
  return <div className="note in">{person} owes you {rupees(dues.left)}, and you owe {person} {rupees(owes.left)}. After settling, {rest > 0 ? `${person} owes you ${rupees(rest)}` : rest < 0 ? `you owe ${person} ${rupees(-rest)}` : 'you are even'}.<button className="btn wide" style={{ marginTop: 10, background: 'var(--in)', color: 'var(--card)' }} disabled={busy} onClick={go}>Settle {rupees(take)}</button></div>;
}

export function OweForm({ onDone }) {
  const { base } = useApp(), [run, busy] = useAction(), { data } = useLoad('/dues');
  const [person, setPerson] = useState(''), [amount, setAmount] = useState(''), [on, setOn] = useState(''), [note, setNote] = useState(''), [since, setSince] = useState(base.today);
  // The name has to match for the two sides to be settled, so a name already in use is offered.
  const owes = byPerson(data?.owes || []), dues = byPerson(data?.dues || []), key = personKey(person), theirs = dues.find((p) => p.key === key), mine = owes.find((p) => p.key === key), add = toPaise(amount) || 0;
  const near = theirs || mine ? [] : [...new Map([...samePeople(dues, person), ...samePeople(owes, person)].map((p) => [p.key, p])).values()];
  return <form className="form" onSubmit={async (x) => { x.preventDefault(); if (await run(() => api('POST', '/owes', { person, amount: add, due_on: on || null, note, given_on: since }), 'Added.')) onDone(); }}>
    <label className="field"><span>Who do you have to pay?</span><input className="input" value={person} onChange={(x) => setPerson(x.target.value)} required maxLength={60} /></label>
    {near.map((p) => <div key={p.key} className="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{p.person} is already in Dues.</span><button type="button" className="textbtn" onClick={() => setPerson(p.person)}>Use this name</button></div>)}
    {theirs && <p className="note in">{theirs.person} owes you {rupees(theirs.left)}. After you save this, you can settle the two together.</p>}
    {mine && <p className="note">You already owe {mine.person} {rupees(mine.left)}{add ? `, so the total will be ${rupees(mine.left + add)}` : ''}.</p>}
    <div className="pair"><label className="field"><span>Amount</span><Amount value={amount} set={setAmount} required /></label><label className="field"><span>Date</span><input className="input" type="date" value={since} max={base.today} onChange={(x) => setSince(x.target.value)} required /></label></div>
    <label className="field"><span>Pay by (optional)</span><input className="input" type="date" value={on} onChange={(x) => setOn(x.target.value)} /></label>
    <label className="field"><span>Note</span><input className="input" value={note} onChange={(x) => setNote(x.target.value)} placeholder="What it was for" maxLength={200} /></label>
    <p className="soft small">With a pay-by date, you get a reminder 3 days before and on the day.</p>
    <button className="btn go wide" disabled={busy}>Save</button>
  </form>;
}
function PaySheet({ p, onClose }) {
  const { say } = useApp(), [run, busy] = useAction(), [part, setPart] = useState(String(p.left / 100)), { data, error } = useLoad('/entries?direction=out');
  const pay = async (how) => { const r = await run(() => api('POST', '/owes/pay', { ids: p.ids, ...how })); if (r) { say(r.left ? `You still owe ${p.person} ${rupees(r.left)}.` : `${p.person} is paid.`, { text: 'Undo', run: () => run(() => api('POST', '/owes/undo', { payments: r.payments }), 'It is open again.') }); onClose(); } };
  const list = (data || []).filter((e) => e.date >= p.given_on).sort((a, b) => (b.amount === p.left) - (a.amount === p.left)).slice(0, 40);
  return <Sheet title={`Pay ${p.person}`} onClose={onClose}>
    <form className="card form" onSubmit={(e) => { e.preventDefault(); pay({ amount: toPaise(part) }); }}><label className="field"><span>How much did you pay?</span><Amount value={part} set={setPart} required /></label><button className="btn go" disabled={busy}>Mark as paid</button></form>
    <div><h3 style={{ marginBottom: 4 }}>Or choose the payment</h3><p className="soft small" style={{ marginBottom: 12 }}>It keeps counting in your spending as it does now.</p>{!data ? <Loading error={error} /> : list.length ? <div className="rows">{list.map((e) => <button key={e.id} className="row" disabled={busy} style={{ '--c': 'var(--out-fill)' }} onClick={() => pay({ entry_id: e.id })}><div className="badge">💸</div><div style={{ minWidth: 0 }}><b>{e.label || e.payee || e.vpa || 'No name'}</b><small>{dayName(e.date)}</small></div><div className="amt num out">−{rupees(e.amount)}</div></button>)}</div> : <p className="soft small">No money has gone out since then.</p>}</div>
  </Sheet>;
}
function EditOwe({ o, onClose }) {
  const [run, busy] = useAction(), [person, setPerson] = useState(o.person), [on, setOn] = useState(o.due_on || ''), [note, setNote] = useState(o.note || '');
  return <Sheet title="Change this" onClose={onClose}><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api('PATCH', `/owes/${o.id}`, { person, due_on: on || null, note }), 'Saved.')) onClose(); }}><label className="field"><span>Name</span><input className="input" required value={person} onChange={(e) => setPerson(e.target.value)} maxLength={60} /></label><label className="field"><span>Pay by</span><input className="input" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></label><label className="field"><span>Note</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></label><button className="btn go" disabled={busy}>Save</button></form>
    <button className="btn danger wide" disabled={busy} onClick={async () => { if (await run(() => api('DELETE', `/owes/${o.id}`), 'Removed.')) onClose(); }}>Remove this</button></Sheet>;
}
