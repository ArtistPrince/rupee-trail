import { useDeferredValue, useState } from 'react';
import { rupees, toPaise } from '../shared/money.js';
import { dayName, monthName } from '../shared/dates.js';
import { useApp, useLoad, useAction, api, go, Icon, Sheet, Switch, Seg, Loading, Amount, BankFilter, Top, Link, offQuery, accountName } from './lib.jsx';
import { byPerson, personKey, samePeople } from '../shared/dues.js';
import { MonthPick } from './Home.jsx';
import { CancelSheet, ChangeSheet } from './Cancel.jsx';

export function Row({ e, base, onOpen, showBank = true, day }) {
  const c = base.categories.find((x) => x.id === e.category_id), a = base.accounts.find((x) => x.id === e.account_id), part = e.remaining < e.amount;
  return <button className="row" onClick={() => onOpen(e.id)} style={{ '--c': `var(--${c?.grp || (e.direction === 'in' ? 'earning' : 'unsorted')})` }}>
    <div className="badge">{e.dues ? '🤝' : c?.icon || (e.direction === 'in' ? '💰' : '❔')}</div>
    <div style={{ minWidth: 0 }}><b>{e.label || <span className="due">Add a label</span>}</b><small>{day && <span>{dayName(e.date)}</span>}{e.time && <span>{clock(e.time)}</span>}<span>{c?.name || (e.bucket === 'none' ? 'Moved between accounts' : e.is_refund ? 'Refund' : e.direction === 'in' ? 'Money in' : 'No category')}</span>
      {e.dues?.map((d) => <span key={d.id} className={`tag ${d.status === 'cleared' ? 'in' : 'due'}`}>{d.status === 'cleared' ? `${d.person} paid back` : `Due from ${d.person}`}</span>)}{e.due_from && <span className="tag in">Cleared {e.due_from}'s due</span>}{e.split_of && <span className="tag in">{e.split_of}</span>}{!e.dues && !e.due_from && part && <span className="tag">{e.remaining ? 'Partly cancelled' : 'Cancelled out'}</span>}</small></div>
    <div className={`amt num ${e.direction === 'in' ? 'in' : 'out'}`}>{part ? <><span className={e.remaining ? '' : 'soft'}>{rupees(e.remaining)}</span><small className="struck">{rupees(e.amount)}</small></> : <>{e.direction === 'in' ? '+' : '−'}{rupees(e.amount)}</>}{showBank && (a || e.channel === 'Cash') && <small className="acct">{a ? accountName(a) : 'Cash'}</small>}</div>
  </button>;
}
export function clock(t) { const h = Number(t.slice(0, 2)); return `${h % 12 || 12}:${t.slice(3)} ${h < 12 ? 'am' : 'pm'}`; }

/** Payments grouped by date, with what came in and went out on each. */
export function ByDate({ list, onOpen, showBank }) {
  const { base } = useApp(), days = Map.groupBy(list, (e) => e.date);
  return <div>{[...days].map(([d, es]) => { const sum = (k) => es.filter((e) => e.direction === k && e.bucket !== 'none').reduce((n, e) => n + e.remaining, 0), i = sum('in'), o = sum('out'); return <div key={d} style={{ marginBottom: 18 }}><div className="day"><span>{dayName(d)}</span><span className="num">{i > 0 && <span className="in">+{rupees(i)}</span>}{o > 0 && <span className="out">−{rupees(o)}</span>}</span></div><div className="rows">{es.map((e) => <Row key={e.id} e={e} base={base} onOpen={onOpen} showBank={showBank} />)}</div></div>; })}</div>;
}

export function Payments({ query }) {
  const { base, off, month, setMonth } = useApp();
  const [text, setText] = useState(''), find = useDeferredValue(text.trim()), [adding, setAdding] = useState(false);
  const cat = query.get('category'), group = query.get('group'), dir = query.get('direction') || 'all', open = query.get('open'), account = query.get('account');
  const url = (o) => { const q = new URLSearchParams(query); for (const [k, v] of Object.entries(o)) if (v) q.set(k, v); else q.delete(k); const t = q.toString(); return `/payments${t ? `?${t}` : ''}`; };
  const { data, error, stale } = useLoad(`/entries?${find ? `q=${encodeURIComponent(find)}` : `month=${month}`}${dir !== 'all' ? `&direction=${dir}` : ''}${cat ? `&category=${cat}` : ''}${group ? `&group=${group}` : ''}${account ? `&account=${account}` : ''}${offQuery(off)}`);
  const named = cat ? base.categories.find((c) => c.id === cat)?.name || 'No category' : group ? { unsorted: 'No category', earning: 'Earnings' }[group] || base.groups.find((g) => g.id === group)?.name : account === 'none' ? 'No account' : null;
  const net = data?.reduce((n, e) => n + (e.bucket === 'none' ? 0 : e.direction === 'in' ? e.remaining : -e.remaining), 0) || 0;
  return <div className="main">
    <Top title="Payments"><Link className="icon" to="/match" aria-label="Cancel money in against an expense"><Icon name="swap" /></Link><button className="icon" onClick={() => setAdding(true)} aria-label="Add a payment by hand"><Icon name="plus" /></button></Top>
    <BankFilter />
    <label className="field"><span className="sr">Search</span><input className="input" type="search" placeholder="Search name, note, amount or reference" value={text} onChange={(e) => setText(e.target.value)} /></label>
    {!find && <MonthPick onpage month={month} set={setMonth} today={base.today} />}
    <Seg label="Show" value={dir} set={(v) => go(url({ direction: v === 'all' ? null : v }), { replace: true })} options={[['all', 'All'], ['out', 'Money out'], ['in', 'Money in']]} />
    {named && <div className="chips"><button className="chip on" onClick={() => go(url({ category: null, group: null, account: null }))}>{named} ✕</button></div>}
    {!data ? <Loading error={error} /> : <div style={{ opacity: stale ? 0.6 : 1, transition: 'opacity .2s' }}>{data.length ? <><p className="soft small" style={{ padding: '0 4px 12px' }}>{data.length === 1 ? '1 payment' : `${data.length} payments`}{find ? '' : ` in ${monthName(month)}`}, {net >= 0 ? <b className="in">{rupees(net)} in overall</b> : <b className="out">{rupees(-net)} out overall</b>}</p><ByDate list={data} onOpen={(id) => go(url({ open: id }), { replace: true })} /></> : <div className="card empty"><b>{find ? 'Nothing matches that' : 'No payments here'}</b><span>{find ? 'Try a shorter word, or the amount.' : 'Upload a statement for this month, or choose another month.'}</span></div>}</div>}
    {open && <EntrySheet id={open} onClose={() => go(url({ open: null }), { replace: true })} />}
    {adding && <AddSheet onClose={() => setAdding(false)} />}
  </div>;
}

/** Buttons for every category, grouped. Money in starts on Earnings, money out on spending. */
export function CategoryPick({ value, set, direction }) {
  const { base } = useApp(), now = base.categories.find((c) => c.id === value)?.grp;
  const [g, setG] = useState(now || (direction === 'in' ? 'earning' : 'normal'));
  return <div className="form"><div className="chips" role="tablist" aria-label="Kind of payment" style={{ margin: '0 -18px', padding: '2px 18px' }}>{base.groups.map((x) => <button type="button" role="tab" key={x.id} className="chip" aria-selected={x.id === g} onClick={() => setG(x.id)}>{x.name}</button>)}</div><p className="soft small">{base.groups.find((x) => x.id === g).hint}{direction === 'in' && ['flat', 'normal', 'extra', 'invest'].includes(g) ? '. Money in here lowers that spending instead of counting as earning.' : ''}</p><div className="catdrop">{base.categories.filter((c) => c.grp === g && (!c.hidden || c.id === value)).map((c) => <button type="button" key={c.id} className="catbtn" style={{ '--c': `var(--${g})` }} aria-pressed={c.id === value} onClick={() => set(c.id === value ? null : c.id)}><span>{c.icon}</span>{c.name}</button>)}</div></div>;
}

const FROM = { sms: 'Bank message', bank: 'Bank statement', app: 'UPI app statement', hand: 'Added by hand' };
export function EntrySheet({ id, onClose }) {
  const { data: e, error } = useLoad(`/entries/${id}`), [cancel, setCancel] = useState(false), [change, setChange] = useState(null);
  if (e && cancel) return <CancelSheet entry={e} onClose={() => setCancel(false)} />;
  if (e && change) return <ChangeSheet e={e} o={change} onClose={() => setChange(null)} />;
  return <Sheet title="Payment" onClose={onClose}>{e ? <EntryForm key={e.id} e={e} onClose={onClose} onCancel={() => setCancel(true)} onChange={setChange} /> : <Loading error={error} />}</Sheet>;
}
function EntryForm({ e, onClose, onCancel, onChange }) {
  const { base, say } = useApp(), [run, busy] = useAction();
  const [label, setLabel] = useState(e.label || ''), [cat, setCat] = useState(e.category_id), [note, setNote] = useState(e.note || ''), [keep, setKeep] = useState(false), [due, setDue] = useState(false);
  const a = base.accounts.find((x) => x.id === e.account_id), known = e.payee || e.vpa;
  // Money in under a spending category, or for a shared bill, never counts as earning.
  const lowers = e.bill?.name || base.categories.find((c) => c.id === cat && ['flat', 'normal', 'extra', 'invest'].includes(c.grp))?.name;
  const save = async () => { const b = { note }; if (label.trim() !== (e.label || '')) b.label = label; if (cat !== e.category_id) b.category_id = cat; b.remember = Boolean(keep && known && (b.label || b.category_id)); const r = await run(() => api('PATCH', `/entries/${e.id}`, b)); if (r) { say(r.also ? `Saved, and ${r.also} more from the same payee.` : 'Saved.'); onClose(); } };
  return <>
    <div><div className={`num ${e.direction}`} style={{ fontSize: 40, fontWeight: 740, lineHeight: 1.1 }}>{e.direction === 'in' ? '+' : '−'}{rupees(e.amount)}</div><p className="soft">{dayName(e.date)} {e.date.slice(0, 4)}{e.time ? `, ${clock(e.time)}` : ''}{a ? `, ${accountName(a)}` : e.channel === 'Cash' ? ', cash' : ''}</p>{known && <p className="small soft" style={{ overflowWrap: 'anywhere' }}>{e.direction === 'in' ? 'From' : 'To'} {[e.payee, e.vpa].filter(Boolean).join(', ')}</p>}
      {e.pair && <p className="note" style={{ marginTop: 10 }}>This money moved to or from {accountName(e.pair)}, so it isn't counted as {e.direction === 'in' ? 'earning' : 'spending'} while both accounts are shown.</p>}
      {e.remaining < e.amount && <p className="note in" style={{ marginTop: 10 }}>{e.remaining ? `${rupees(e.remaining)} of this still counts.` : 'This is cancelled out, so it counts as ₹0.'}</p>}</div>
    {e.status === 'removed' ? <button className="btn" onClick={() => run(() => api('POST', `/entries/${e.id}/restore`), 'Put back.')}>Put this payment back</button> : <>
      <label className="field"><span>Label</span><input className="input" value={label} onChange={(x) => setLabel(x.target.value)} placeholder="Who or what was this?" maxLength={60} /></label>
      <CategoryPick value={cat} set={setCat} direction={e.direction} />
      <label className="field"><span>Note</span><input className="input" value={note} onChange={(x) => setNote(x.target.value)} placeholder="What you bought, or why" maxLength={300} /></label>
      {known && <Switch on={keep} set={setKeep}>Use this every time for {e.payee || e.vpa}</Switch>}
      <button className="btn go wide" onClick={save} disabled={busy}>Save</button>
      {e.direction === 'out' && <>{e.dues.map((d) => <div key={d.id} className={`note ${d.status === 'cleared' ? 'in' : 'due'}`}>{d.status === 'cleared' ? `${d.person} paid back ${rupees(d.amount)}.` : `${d.person} owes you ${rupees(d.amount)}${d.due_on ? `, due ${dayName(d.due_on)}` : ''}.`} <Link to="/dues"><b>Open Dues</b></Link></div>)}
        {due ? <DueForm entry={e} onDone={() => setDue(false)} /> : e.remaining > 0 && <button className="btn due wide" onClick={() => setDue(true)}>Someone owes me for this</button>}</>}
      {e.remaining > 0 && <button className="btn wide" onClick={onCancel}><Icon name="swap" />{e.direction === 'in' ? 'Cancel this against an expense' : 'Cancel this against money in'}</button>}
      {e.offsets.map((o) => <div className="note" key={o.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span>{rupees(o.amount)} cancelled against {o.label || o.payee || 'a payment'} on {dayName(o.date)}{o.made_by === 'auto' ? ', because it came straight back' : o.made_by === 'split' ? ', as a share of this bill' : ''}.</span><button className="textbtn" onClick={() => onChange(o)}>Change</button><button className="textbtn" onClick={() => run(() => api('DELETE', `/offsets/${o.id}`), 'They count separately again.')}>Undo</button></div>)}
      {e.direction === 'in' && <div><Switch on={e.is_refund || Boolean(lowers)} fixed={Boolean(lowers)} set={(v) => run(() => api('PATCH', `/entries/${e.id}`, { is_refund: v }))}>This is a refund, not earning</Switch>{lowers && <p className="soft small">Always on, because this is {e.bill ? `${e.bill.person}'s share of ${e.bill.name}` : `under ${lowers}`}. It lowers that spending.</p>}</div>}
      {base.accounts.length > 1 && e.channel !== 'Cash' && <label className="field"><span>Bank account</span><select className="input" value={e.account_id || ''} onChange={(x) => run(() => api('PATCH', `/entries/${e.id}`, { account_id: x.target.value || null }), 'Moved.')}><option value="">No account</option>{base.accounts.map((x) => <option key={x.id} value={x.id}>{accountName(x)}</option>)}</select></label>}
      <div className="field"><span>Where this came from</span>{e.facts.map((f) => <div key={f.id} className="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{FROM[f.source]}</b>{f.file ? `, ${f.file}` : ''}{f.ref ? <><br /><span className="soft">Reference {f.ref}</span></> : null}{f.narration ? <><br /><span className="soft">{f.narration}</span></> : null}</span>{e.facts.length > 1 && <button className="textbtn" onClick={() => run(() => api('POST', `/facts/${f.id}/split`), 'It is its own payment now.')}>Not the same</button>}</div>)}{e.facts.length > 1 && <span style={{ fontWeight: 400 }}>These {e.facts.length} records are one payment, counted once.</span>}</div>
      <button className="btn danger wide" onClick={() => run(() => api('DELETE', `/entries/${e.id}`), () => { say('Removed.', { text: 'Undo', run: () => run(() => api('POST', `/entries/${e.id}/restore`), 'Put back.') }); onClose(); })}>Remove this payment</button>
    </>}
  </>;
}

export function DueForm({ entry, onDone }) {
  const { base } = useApp(), [run, busy] = useAction();
  const [person, setPerson] = useState(entry?.label || ''), [amount, setAmount] = useState(entry ? String(entry.remaining / 100) : ''), [on, setOn] = useState(''), [note, setNote] = useState(''), [given, setGiven] = useState(base.today);
  const { data: owed } = useLoad('/dues'), near = samePeople(byPerson(owed?.dues || []), person), same = near.find((p) => p.key === personKey(person)), add = toPaise(amount) || 0;
  return <form className="form card" onSubmit={async (x) => { x.preventDefault(); const r = await run(() => api('POST', '/dues', { person, amount: toPaise(amount), due_on: on || null, note, given_on: given, entry_id: entry?.id })); if (r) onDone(); }}>
    <h3>{entry ? 'Who will pay this back?' : 'Money someone owes you'}</h3>
    <label className="field"><span>Name</span><input className="input" value={person} onChange={(x) => setPerson(x.target.value)} required maxLength={60} /></label>
    {same ? <p className="note due">{same.person} already owes you {rupees(same.left)}. This will be merged with it{add ? `, so the total will be ${rupees(same.left + add)}` : ''}. If this is someone else, use a different name.</p>
      : near.map((p) => <div key={p.key} className="note due" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{p.person} already owes you {rupees(p.left)}.</span><button type="button" className="textbtn" onClick={() => setPerson(p.person)}>Merge</button></div>)}
    <div className="pair"><label className="field"><span>Amount</span><Amount value={amount} set={setAmount} required /></label><label className="field"><span>Due date</span><input className="input" type="date" value={on} onChange={(x) => setOn(x.target.value)} /></label></div>
    {!entry && <label className="field"><span>Date you gave it</span><input className="input" type="date" value={given} max={base.today} onChange={(x) => setGiven(x.target.value)} required /></label>}
    {!entry && <label className="field"><span>Note</span><input className="input" value={note} onChange={(x) => setNote(x.target.value)} maxLength={200} /></label>}
    <p className="soft small">{entry ? 'This part leaves your spending and waits in Dues. ' : ''}With a due date, you get a reminder 3 days before and on the day.</p>
    <div className="btnrow"><button className="btn go" disabled={busy}>{same ? `Merge with ${same.person}'s due` : 'Add to Dues'}</button><button type="button" className="btn" onClick={onDone}>Cancel</button></div>
  </form>;
}

export function AddSheet({ onClose, onAdded, direction = 'out', paid = 'cash' }) {
  const { base } = useApp(), [run, busy] = useAction();
  const [dir, setDir] = useState(direction), [amount, setAmount] = useState(''), [label, setLabel] = useState(''), [date, setDate] = useState(base.today), [cat, setCat] = useState(null), [how, setHow] = useState(paid), [acc, setAcc] = useState(''), cash = how === 'cash';
  return <Sheet title="Add by hand" onClose={onClose}><form className="form" onSubmit={async (x) => { x.preventDefault(); const r = await run(() => api('POST', '/entries', { direction: dir, amount: toPaise(amount), label, date, category_id: cat, cash, account_id: cash ? null : acc || null }), 'Added.'); if (r) { onAdded?.(); onClose(); } }}>
    <Seg label="Direction" value={dir} set={setDir} options={[['out', 'Money out'], ['in', 'Money in']]} />
    <Seg label="Cash or bank" value={how} set={setHow} options={[['cash', dir === 'out' ? 'Cash expense' : 'Cash received'], ['bank', 'Bank or UPI']]} />
    <p className="soft small">{cash ? `Counts in your monthly ${dir === 'out' ? 'expenses' : 'earnings'}. Your bank accounts stay the same.` : 'Bank and UPI payments usually come in by themselves from messages and statements. Add one here only if it is missing.'}</p>
    {!cash && base.accounts.length > 0 && <label className="field"><span>Bank account</span><select className="input" value={acc} onChange={(x) => setAcc(x.target.value)}><option value="">Not sure</option>{base.accounts.map((x) => <option key={x.id} value={x.id}>{accountName(x)}</option>)}</select></label>}
    <div className="pair"><label className="field"><span>Amount</span><Amount value={amount} set={setAmount} required /></label><label className="field"><span>Date</span><input className="input" type="date" value={date} max={base.today} onChange={(x) => setDate(x.target.value)} required /></label></div>
    <label className="field"><span>Label</span><input className="input" value={label} onChange={(x) => setLabel(x.target.value)} required maxLength={60} /></label>
    <CategoryPick key={dir} value={cat} set={setCat} direction={dir} />
    <button className="btn go wide" disabled={busy}>Add payment</button>
  </form></Sheet>;
}
