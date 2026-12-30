import { useState } from 'react';
import { rupees, toPaise } from '../shared/money.js';
import { addDays, addMonths, dayName, dayNumber } from '../shared/dates.js';
import { byPerson } from '../shared/dues.js';
import { billDates, billEnd, billShort, billStart, periodName, periodStart } from '../shared/periods.js';
import { useApp, useLoad, useAction, api, go, Icon, Tick, Waves, Count, Sheet, Loading, Amount, Top } from './lib.jsx';
import { DueForm, EntrySheet } from './Payments.jsx';
import { DueSheet } from './DueSheet.jsx';
import { ToFriends, OweForm, Settle } from './Owes.jsx';

const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export function Dues({ splitId }) {
  const { data, error } = useLoad('/dues');
  const [adding, setAdding] = useState(false), [editing, setEditing] = useState(null);
  if (!data) return <div className="main"><Top title="Dues" /><Loading error={error} /></div>;
  const split = data.splits.find((s) => s.id === splitId), to = splitId === 'to';
  return <div className="main">
    <Top title="Dues"><button className="icon" onClick={() => (split ? setEditing(split) : setAdding(true))} aria-label={split ? `Change ${split.name}` : to ? 'Add money you owe' : 'Add a due'}><Icon name={split ? 'gear' : 'plus'} /></button></Top>
    <div className="chips" role="tablist"><button className="chip" role="tab" aria-selected={!split && !to} onClick={() => go('/dues')}>From friends</button><button className="chip" role="tab" aria-selected={to} onClick={() => go('/dues/to')}>To friends</button>{data.splits.map((s) => <button key={s.id} className="chip" role="tab" aria-selected={s.id === splitId} onClick={() => go(`/dues/${s.id}`)}>{s.icon} {s.name}</button>)}<button className="chip" onClick={() => setEditing({})}>+ Shared bill</button></div>
    {split ? <Split key={split.id} s={split} /> : to ? <ToFriends owes={data.owes} dues={data.dues} add={() => setAdding(true)} /> : <Friends dues={data.dues} owes={data.owes} add={() => setAdding(true)} />}
    {adding && to && <Sheet title="Money you owe" onClose={() => setAdding(false)}><OweForm onDone={() => setAdding(false)} /></Sheet>}
    {adding && !to && <Sheet title="Add a due" onClose={() => setAdding(false)}><DueForm onDone={() => setAdding(false)} /></Sheet>}
    {editing && <SplitSheet s={editing} onClose={() => setEditing(null)} />}
  </div>;
}

function Friends({ dues, owes, add }) {
  const open = byPerson(dues), mine = byPerson(owes), done = dues.filter((d) => d.status === 'cleared');
  return <div className="main rise" style={{ padding: 0, margin: 0, maxWidth: 'none' }}>
    <section className="duehero"><Waves ink="#241500" /><div style={{ fontWeight: 600 }}>Still to come back to you</div><div className="big num"><Count value={open.reduce((n, d) => n + d.left, 0)} /></div><div>{open.length ? `From ${open.length === 1 ? '1 person' : `${open.length} people`}. None of it counts as your spending.` : 'Nobody owes you anything right now.'}</div></section>
    {open.map((p) => <Owes key={p.key} p={p} mine={mine.find((o) => o.key === p.key)} />)}
    {!open.length && <div className="card empty"><b>Lent someone money?</b><span>Open that payment and choose "Someone owes me for this", or add one here.</span><button className="btn go" onClick={add}>Add a due</button></div>}
    {done.length > 0 && <><h2 style={{ marginTop: 6 }}>Cleared</h2>{done.slice(0, 30).map((d) => <Cleared key={d.id} d={d} />)}</>}
  </div>;
}
export function when(d, today) { const n = dayNumber(d) - dayNumber(today); return n < 0 ? `was due ${dayName(d)}` : n === 0 ? 'due today' : n === 1 ? 'due tomorrow' : `due ${dayName(d)}`; }

const given = (d) => `${dayName(d.given_on)}${d.entry_label && d.entry_label !== d.person ? ` for ${d.entry_label}` : ''}`;
/** Only for a due marked on a payment. The whole box around it can be tapped, not only these words. */
const See = ({ d, view }) => d.entry_id && <button className="textbtn see" onClick={view}>See the payment</button>;
function Cleared({ d }) {
  const [run, busy] = useAction(), [view, setView] = useState(false);
  return <article className="duecard cleared">
    <div className="tap" style={{ display: 'grid', gap: 10 }}><div className="line"><h2>{d.person}</h2><span className="num in">✓ {rupees(d.amount)}</span></div>
    <p className="soft small">Given on {given(d)}, {d.settled === d.amount ? 'settled with what you owed' : 'back'} on {dayName(d.cleared_on)}.{d.note ? ` ${d.note}` : ''}</p><See d={d} view={() => setView(true)} /></div>
    {view && <DueSheet d={d} onClose={() => setView(false)} />}
    <button className="textbtn" disabled={busy} onClick={() => run(() => api('POST', `/dues/${d.id}/reopen`), 'Open again.')}>Reopen this due</button>
  </article>;
}
/** Everything one person owes, on one card. */
function Owes({ p, mine }) {
  const { base, say } = useApp(), [run, busy] = useAction(), [clear, setClear] = useState(false), [edit, setEdit] = useState(null), [view, setView] = useState(null), many = p.list.length > 1;
  const about = (d) => `${d.due_on ? `, ${when(d.due_on, base.today)}` : ''}.${d.paid > d.settled ? ` ${rupees(d.paid - d.settled)} of ${rupees(d.amount)} is already back.` : ''}${d.note ? ` ${d.note}` : ''}`;
  const reject = async () => { const skip = (on) => api('POST', `/dues/${p.ids[0]}/skip`, { entry_id: p.match.id, skip: on }); if (await run(() => skip(true))) say(`This payment won't be suggested for ${p.person} again.`, { text: 'Undo', run: () => run(() => skip(false)) }); };
  const head = <div className="line"><h2>{p.person}</h2><span className="num due">{rupees(p.left)}</span></div>;
  return <article className="duecard">
    {many && head}
    {many ? p.list.map((d) => <div key={d.id} className="note tap" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b className="num">{rupees(d.left)}</b><br /><span className="soft small">Given on {given(d)}{about(d)}</span>{d.entry_id && <br />}<See d={d} view={() => setView(d)} /></span><button className="textbtn" onClick={() => setEdit(d)}>Change</button></div>)
      : <div className="tap" style={{ display: 'grid', gap: 10 }}>{head}<p className="soft small">Given on {given(p.list[0])}{about(p.list[0])}</p><See d={p.list[0]} view={() => setView(p.list[0])} /></div>}
    {view && <DueSheet d={view} onClose={() => setView(null)} />}
    {p.match && <div className="note in">{rupees(p.match.amount)} came from {p.match.label} on {dayName(p.match.date)}.<div className="btnrow" style={{ marginTop: 10 }}><button className="btn in" style={{ background: 'var(--in)', color: 'var(--card)' }} disabled={busy} onClick={async () => { const r = await run(() => api('POST', '/dues/clear', { ids: p.ids, entry_id: p.match.id })); if (r) said(say, run, p, r); }}>{p.match.amount < p.left ? 'Yes, take it off this due' : 'Yes, clear this due'}</button><button className="btn" disabled={busy} onClick={reject}>No, not for this</button></div></div>}
    {p.settled > 0 && <p className="small in" style={{ fontWeight: 650 }}>✓ {rupees(p.settled)} taken off, because you owed it to {p.person}.</p>}
    {mine && <Settle person={p.person} owes={mine} dues={p} />}
    <div className="btnrow"><button className="btn due" onClick={() => setClear(true)}>Due cleared</button>{!many && <button className="btn" onClick={() => setEdit(p.list[0])}>Change</button>}</div>
    {clear && <ClearSheet p={p} onClose={() => setClear(false)} />}
    {edit && <EditDue d={edit} onClose={() => setEdit(null)} />}
  </article>;
}
const said = (say, run, p, r) => say(r.left ? `${rupees(r.left)} is still due.` : `${p.person}'s due is cleared.`, { text: 'Undo', run: () => run(() => api('POST', '/dues/undo', { payments: r.payments }), 'The due is open again.') });

/** Choosing which money in was theirs is what makes the old due and the new payment cancel. */
export function PickMoneyIn({ since, choose, busy }) {
  const { data, error } = useLoad('/entries?direction=in');
  if (!data) return <Loading error={error} />;
  const list = data.filter((e) => e.date >= since && e.remaining > 0 && !e.due_from && (!e.split_of || e.remaining < e.amount));
  return list.length ? <div className="rows">{list.map((e) => <button key={e.id} className="row" disabled={busy} style={{ '--c': 'var(--in-fill)' }} onClick={() => choose(e)}><div className="badge">💰</div><div><b>{e.label || e.vpa || 'No name'}</b><small>{dayName(e.date)}</small></div><div className="amt num in">+{rupees(e.remaining)}</div></button>)}</div> : <p className="soft small">No money has come in since then. It may arrive with your next message or statement.</p>;
}
function ClearSheet({ p, onClose }) {
  const { say } = useApp(), [run, busy] = useAction(), [part, setPart] = useState(String(p.left / 100));
  const pay = async (how) => { const r = await run(() => api('POST', '/dues/clear', { ids: p.ids, ...how })); if (r) { said(say, run, p, r); onClose(); } };
  return <Sheet title={`Clear ${p.person}'s due`} onClose={onClose}>
    <div><h3 style={{ marginBottom: 4 }}>Which payment was it?</h3><p className="soft small" style={{ marginBottom: 12 }}>The payment you choose stops counting as earning and cancels against this due{p.list.length > 1 ? ', oldest part first' : ''}.</p><PickMoneyIn since={p.given_on} busy={busy} choose={(e) => pay({ entry_id: e.id })} /></div>
    <form className="card form" onSubmit={(e) => { e.preventDefault(); pay({ amount: toPaise(part) }); }}><h3>Paid in cash, or another way?</h3><label className="field"><span>Amount</span><Amount value={part} set={setPart} /></label><button className="btn go" disabled={busy}>Mark as paid</button></form>
  </Sheet>;
}
function EditDue({ d, onClose }) {
  const [run, busy] = useAction(), [person, setPerson] = useState(d.person), [on, setOn] = useState(d.due_on || ''), [note, setNote] = useState(d.note || '');
  return <Sheet title="Change this due" onClose={onClose}><form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api('PATCH', `/dues/${d.id}`, { person, due_on: on || null, note }), 'Saved.')) onClose(); }}><label className="field"><span>Name</span><input className="input" required value={person} onChange={(e) => setPerson(e.target.value)} /></label><label className="field"><span>Due date</span><input className="input" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></label><label className="field"><span>Note</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></label><button className="btn go" disabled={busy}>Save</button></form>
    <button className="btn danger wide" disabled={busy} onClick={async () => { if (await run(() => api('DELETE', `/dues/${d.id}`), d.entry_id ? 'It counts as your spending now.' : 'Removed.')) onClose(); }}>{d.entry_id ? 'Not coming back: count it as my expense' : 'Remove this due'}</button></Sheet>;
}

// ---- A bill shared every month ----
function Split({ s }) {
  const { base } = useApp(), month = s.months.at(-1), before = s.months.slice(0, -1).reverse(), [who, setWho] = useState(null), [open, setOpen] = useState(null), [all, setAll] = useState(false), [paying, setPaying] = useState(null), [pick, setPick] = useState(null);
  const bill = s.bills[month];
  const total = s.members.reduce((n, m) => n + m.share, 0), late = (k) => s.members.filter((m) => !m.paid[k]), got = (k) => s.members.reduce((n, m) => n + (m.paid[k] ? m.share : 0), 0);
  const left = late(month).length, done = left === 0, name = billShort(s, month);
  return <div className="main rise" style={{ padding: 0, margin: 0, maxWidth: 'none' }}>
    <section className="duehero tap" style={done ? { background: 'var(--in)', color: 'var(--card)' } : undefined}><Waves ink={done ? 'var(--card)' : '#241500'} /><div style={{ fontWeight: 600 }}>{s.name}, {billDates(s, month)}</div><div className="big num"><Count value={got(month)} /></div><div>{done ? `Everyone has paid for ${name}.` : `of ${rupees(total)} is in. ${left} of ${s.members.length} still to pay.`}</div>
      <button className="textbtn see" style={{ color: 'inherit', textAlign: 'left', marginTop: 6 }} onClick={() => (bill ? setPaying(bill.id) : setPick(month))}>{bill ? `You paid ${rupees(bill.amount)} on ${dayName(bill.date)}. See the payment` : `Your ${s.name} payment is not here yet. Choose it`}</button></section>
    {bill && <div className="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span>Your own part is <b className="num">{rupees(Math.max(0, bill.amount - total))}</b>. Each share that comes in is cancelled against your payment.</span><button className="textbtn" style={{ flex: 'none' }} onClick={() => setPick(month)}>Not this one?</button></div>}
    <Whose s={s} month={month} />
    <Members s={s} month={month} pick={(m) => setWho([m, month])} />
    {before.length > 0 && <><h2 style={{ marginTop: 6 }}>Earlier months</h2>
      {(all ? before : before.slice(0, 6)).map((k) => { const no = late(k), on = open === k; return <article key={k} className={`duecard ${no.length ? '' : 'cleared'}`}>
        <div className="tap" style={{ display: 'grid', gap: 6 }}><div className="line"><b>{billDates(s, k)}</b><span className={`num ${no.length ? 'due' : 'in'}`}>{no.length ? `${rupees(got(k))} of ${rupees(total)}` : `✓ ${rupees(total)}`}</span></div>
          <p className={`small ${no.length ? 'due' : 'in'}`} style={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{no.length ? `Not paid: ${no.map((m) => m.name).join(', ')}` : 'All paid'}</p>
          <button className="textbtn see" aria-expanded={on} onClick={() => setOpen(on ? null : k)}>{on ? 'Hide everyone' : 'See everyone'}</button></div>
        <Whose s={s} month={k} />
        {on && <Members s={s} month={k} pick={(m) => setWho([m, k])} />}
        {on && <div className="btnrow">{s.bills[k] && <button className="btn" onClick={() => setPaying(s.bills[k].id)}>See your {rupees(s.bills[k].amount)} payment</button>}<button className="btn" onClick={() => setPick(k)}>{s.bills[k] ? 'Not this one?' : 'Choose your payment'}</button></div>}</article>; })}
      {!all && before.length > 6 && <button className="btn wide" onClick={() => setAll(true)}>Show older months</button>}</>}
    <p className="soft small">When money arrives from someone here for exactly their share, they are ticked by themselves, for one month only. It then lowers {s.name} in your spending, so only your own part counts. You get a reminder on the last day if anyone hasn't paid, and a short summary once the next month starts.</p>
    {paying && <EntrySheet id={paying} onClose={() => setPaying(null)} />}
    {pick && <BillSheet s={s} month={pick} onClose={() => setPick(null)} />}
    {who && <MemberSheet m={who[0]} s={s} month={who[1]} today={base.today} onClose={() => setWho(null)} />}
  </div>;
}
/** Which of the person's own payments paid this bill. */
function BillSheet({ s, month, onClose }) {
  const [run, busy] = useAction(), { data, error } = useLoad('/entries?direction=out'), now = s.bills[month], from = addDays(billStart(s, month), -15), to = addDays(billEnd(s, month), 5);
  const set = async (entry_id) => { if (await run(() => api('POST', `/splits/${s.id}/bill`, { month, entry_id }), entry_id ? 'Saved.' : 'Removed from this bill.')) onClose(); };
  const named = (e) => `${e.label} ${e.payee}`.toLowerCase().includes(s.name.toLowerCase()), list = (data || []).filter((e) => e.date >= from && e.date <= to && e.id !== now?.id).sort((a, b) => named(b) - named(a));
  return <Sheet title={`Your ${s.name} payment`} onClose={onClose}><p className="soft">Which payment was for {billDates(s, month)}?</p>
    {!data ? <Loading error={error} /> : list.length ? <div className="rows">{list.map((e) => <button key={e.id} className="row" disabled={busy} style={{ '--c': 'var(--out-fill)' }} onClick={() => set(e.id)}><div className="badge">💸</div><div style={{ minWidth: 0 }}><b>{e.label || e.payee || e.vpa || 'No name'}</b><small>{dayName(e.date)}</small></div><div className="amt num out">−{rupees(e.amount)}</div></button>)}</div> : <p className="soft small">No other money went out around these dates.</p>}
    {now && <button className="btn wide" disabled={busy} onClick={() => set(null)}>None of these, just remove it</button>}</Sheet>;
}
/** Money cancelled by hand against this bill, from a name that fits nobody here. One tap says whose it was. */
function Whose({ s, month }) {
  const [run, busy] = useAction(), left = s.members.filter((m) => !m.paid[month]);
  if (!left.length) return null;
  return s.loose.filter((e) => e.month === month).map((e) => <div key={e.id} className="note due" style={{ display: 'grid', gap: 10 }}><span><b>{rupees(e.amount)} from {e.label || 'no name'}</b> on {dayName(e.date)} is cancelled against this bill. Whose share is it?</span><div className="chips" style={{ flexWrap: 'wrap', margin: 0, padding: 0 }}>{left.map((m) => <button key={m.id} className="chip" disabled={busy} onClick={() => run(() => api('POST', `/members/${m.id}/paid`, { month, entry_id: e.id }), `${m.name} is ticked, and this name is remembered.`)}>{m.name}</button>)}</div></div>);
}
function Members({ s, month, pick }) {
  const name = billShort(s, month);
  return <section className="rows">{s.members.map((m) => { const p = m.paid[month]; return <button key={m.id} className="member" style={{ width: '100%' }} onClick={() => pick(m)}><div className={`tick ${p ? 'paid' : ''}`}>{p ? <Tick /> : initials(m.name)}</div><div style={{ minWidth: 0 }}><b>{m.name}</b><div className="soft small">{p ? (p.entry_id ? `Paid on ${dayName(p.date)}${p.by === 'auto' ? ', found by itself' : ''}` : 'Marked as paid') : `Not paid for ${name} yet`}</div></div><span className={`num ${p ? 'in' : 'due'}`} style={{ fontWeight: 680, fontSize: 18 }}>{rupees(m.share)}</span></button>; })}</section>;
}
function MemberSheet({ m, s, month, today, onClose }) {
  const [run, busy] = useAction(), p = m.paid[month], name = billShort(s, month);
  const act = (f, msg) => run(f, msg).then((r) => r && onClose());
  return <Sheet title={`${m.name}, ${name}`} onClose={onClose}>{p ? <><p>{p.entry_id ? `${rupees(p.amount)} came from ${p.label || 'this person'} on ${dayName(p.date)}.` : 'You marked this as paid.'}</p><button className="btn wide" disabled={busy} onClick={() => act(() => api('DELETE', `/members/${m.id}/paid/${month}`), 'Unticked. That payment will not be matched to them again.')}>This is wrong, untick it</button></> : <>
    <div><h3 style={{ marginBottom: 4 }}>Did one of these come from {m.name}?</h3><p className="soft small" style={{ marginBottom: 12 }}>Your choice is remembered, so the same name or UPI ID is matched by itself next month.</p><PickMoneyIn since={`${month}-01`} busy={busy} choose={(e) => act(() => api('POST', `/members/${m.id}/paid`, { month, entry_id: e.id }), `${m.name} is ticked for ${name}.`)} /></div>
    <button className="btn go wide" disabled={busy} onClick={() => act(() => api('POST', `/members/${m.id}/paid`, { month }), `${m.name} is ticked for ${name}.`)}>Paid in cash, or another way</button></>}
  </Sheet>;
}
function SplitSheet({ s, onClose }) {
  const { base, say } = useApp(), [run, busy] = useAction();
  const [name, setName] = useState(s.name || ''), [cat, setCat] = useState(s.category_id || 'subscriptions'), [from, setFrom] = useState(s.start_month ? periodStart(s.start_month, s.start_day) : `${base.today.slice(0, 7)}-01`), [share, setShare] = useState(s.members ? String(s.members[0].share / 100) : ''), [sure, setSure] = useState(false), [first, setFirst] = useState(null), [later, setLater] = useState(false);
  // A new subscription starts from a payment. Other bills, and one not paid yet, start from a date.
  const ask = !s.id && cat === 'subscriptions' && !later;
  const [people, setPeople] = useState(s.members?.map((m) => ({ id: m.id, name: m.name, share: String(m.share / 100) })) || Array.from({ length: 5 }, () => ({ name: '', share: '' })));
  // A bill that starts on the 31st shows the 30th in a shorter month, and keeps its own day unless the date is changed.
  const startDay = s.start_month && from === periodStart(s.start_month, s.start_day) ? s.start_day : Number(from.slice(8));
  const put = (i, v) => setPeople(people.map((p, k) => (k === i ? { ...p, ...v } : p)));
  const save = async (e) => { e.preventDefault(); const members = people.filter((p) => p.name.trim()).map((p) => ({ id: p.id, name: p.name, share: toPaise(p.share || share) })); const r = await run(() => api(s.id ? 'PATCH' : 'POST', s.id ? `/splits/${s.id}` : '/splits', { name, category_id: cat, start_month: from.slice(0, 7), start_day: startDay, entry_id: ask ? first.id : null, icon: s.icon && cat === s.category_id ? s.icon : base.categories.find((c) => c.id === cat)?.icon, members })); if (r) { say('Saved.'); onClose(); go(`/dues/${r.id}`); } };
  return <Sheet title={s.id ? `Change ${s.name}` : 'New shared bill'} onClose={onClose}><form className="form" onSubmit={save}>
    <label className="field"><span>What is it?</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Spotify" required maxLength={40} /></label>
    <label className="field"><span>What kind of bill?</span><select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>{base.categories.filter((c) => ['flat', 'normal', 'extra'].includes(c.grp)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {ask ? <FirstPayment name={name} first={first} set={setFirst} later={() => { setFirst(null); setLater(true); }} /> : <><label className="field"><span>First day</span><input className="input" type="date" value={from} max={base.today} onChange={(e) => setFrom(e.target.value)} required /></label>
      {from && <p className="note">{cat === 'subscriptions' ? 'Once your own payment for this is found, each month starts on the day you paid it, by itself. Until then, the first is' : 'Each month runs from this day. The first is'} <b>{periodName(from.slice(0, 7), startDay)}</b>, then <b>{periodName(addMonths(from.slice(0, 7), 1), startDay)}</b>, and so on.</p>}
      {!s.id && cat === 'subscriptions' && <button type="button" className="textbtn" onClick={() => setLater(false)}>Choose my first payment instead</button>}</>}
    <label className="field"><span>Each person's share</span><Amount value={share} set={(v) => { setShare(v); setPeople(people.map((p) => ({ ...p, share: '' }))); }} required /></label>
    <div className="field"><span>People who pay you (leave yourself out)</span>{people.map((p, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 92px 44px', gap: 8 }}><input className="input" aria-label={`Person ${i + 1}`} placeholder={`Person ${i + 1}`} value={p.name} onChange={(e) => put(i, { name: e.target.value })} maxLength={60} /><Amount aria-label={`Share of person ${i + 1}`} value={p.share} placeholder={share || '0'} set={(v) => put(i, { share: v })} /><button type="button" className="icon plain" aria-label={`Remove person ${i + 1}`} onClick={() => setPeople(people.filter((_, k) => k !== i))}><Icon name="close" /></button></div>)}<button type="button" className="textbtn" onClick={() => setPeople([...people, { name: '', share: '' }])}>Add a person</button></div>
    <p className="soft small">Use the name their bank or UPI app shows. If it differs, tap them after their first payment and choose it once.</p>
    <button className="btn go wide" disabled={busy || (ask && !first) || !people.some((p) => p.name.trim())}>Save</button>{ask && !first && <p className="soft small">Choose your first payment above to save this.</p>}</form>
    {s.id && (sure ? <div className="btnrow"><button className="btn danger" disabled={busy} onClick={async () => { if (await run(() => api('DELETE', `/splits/${s.id}`), 'Removed.')) { onClose(); go('/dues'); } }}>Yes, remove it</button><button className="btn" onClick={() => setSure(false)}>Keep it</button></div> : <button className="btn danger wide" onClick={() => setSure(true)}>Remove this shared bill</button>)}
  </Sheet>;
}
/** Which payment a new subscription began with. Later ones to the same payee are then found by themselves. */
function FirstPayment({ name, first, set, later }) {
  const { data, error } = useLoad('/entries?direction=out'), [text, setText] = useState('');
  if (first) return <div className="field"><span>Your first payment for it</span><div className="note in" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{first.label || first.payee || first.vpa || 'No name'}, {rupees(first.amount)}</b><br /><span className="soft small">{dayName(first.date)} {first.date.slice(0, 4)}</span></span><button type="button" className="textbtn" onClick={() => set(null)}>Change</button></div><span className="soft small" style={{ fontWeight: 400 }}>Later payments to the same place are linked by themselves, and each month starts on the day you paid.</span></div>;
  const has = (e, t) => `${e.label || ''} ${e.payee || ''} ${e.vpa || ''} ${e.amount / 100}`.toLowerCase().includes(t.trim().toLowerCase());
  const named = name.trim().length > 2 ? (data || []).filter((e) => has(e, name)) : [], list = text.trim() ? (data || []).filter((e) => has(e, text)) : named.length ? named : data || [];
  return <div className="field"><span>Which was your first payment for it?</span><input className="input" type="search" aria-label="Search your payments" placeholder="Search by name or amount" value={text} onChange={(e) => setText(e.target.value)} />
    {!data ? <Loading error={error} /> : list.length ? <div className="rows" style={{ maxHeight: 270, overflowY: 'auto' }}>{list.slice(0, 40).map((e) => <button type="button" key={e.id} className="row" style={{ '--c': 'var(--out-fill)' }} onClick={() => set(e)}><div className="badge">💸</div><div style={{ minWidth: 0 }}><b>{e.label || e.payee || e.vpa || 'No name'}</b><small>{dayName(e.date)} {e.date.slice(0, 4)}</small></div><div className="amt num out">−{rupees(e.amount)}</div></button>)}</div> : <p className="soft small">No payment matches.</p>}
    <button type="button" className="textbtn" style={{ justifySelf: 'start' }} onClick={later}>It isn't here, set a date instead</button></div>;
}
