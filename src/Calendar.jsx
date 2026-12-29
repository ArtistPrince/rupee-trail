import { useState } from 'react';
import { rupees, shortRupees } from '../shared/money.js';
import { daysInMonth, dayName, monthName } from '../shared/dates.js';
import { useApp, useLoad, Loading, BankFilter, Top, offQuery } from './lib.jsx';
import { MonthPick } from './Home.jsx';
import { Row, EntrySheet } from './Payments.jsx';

/** A month at a glance: credited in green, debited in red, dues in orange. */
export function Calendar() {
  const { base, off, month, setMonth } = useApp();
  const { data, error, stale } = useLoad(`/entries?month=${month}${offQuery(off)}`), { data: d } = useLoad('/dues');
  const [day, setDay] = useState(month === base.today.slice(0, 7) ? base.today : null), [open, setOpen] = useState(null);
  if (!data) return <div className="main"><Top title="Calendar" /><Loading error={error} /></div>;
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7, days = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const by = Map.groupBy(data, (e) => e.date), dues = Map.groupBy((d?.dues || []).filter((x) => x.status === 'open' && x.due_on), (x) => x.due_on);
  // Money that only moved between two shown accounts is left out, as everywhere else.
  const sums = (list = []) => list.reduce((s, e) => { if (e.bucket !== 'none') s[e.direction] += e.remaining; return s; }, { in: 0, out: 0 });
  const all = sums(data), chosen = day?.startsWith(month) ? day : null, list = by.get(chosen) || [], one = sums(list);
  return <div className="main">
    <Top title="Calendar" />
    <BankFilter />
    <section className="card" style={{ opacity: stale ? 0.6 : 1, transition: 'opacity .2s' }}>
      <MonthPick onpage month={month} set={(m) => { setMonth(m); setDay(null); }} today={base.today} />
      <dl className="facts" style={{ margin: '12px 0 16px' }}><div><dt>Credited</dt><dd className="in">+{rupees(all.in)}</dd></div><div><dt>Debited</dt><dd className="out">−{rupees(all.out)}</dd></div><div><dt>Left over</dt><dd>{rupees(all.in - all.out)}</dd></div></dl>
      <div className="cal">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <div className="wd" key={w}>{w}</div>)}{Array.from({ length: lead }, (_, i) => <div key={i} />)}
        {days.map((x) => { const s = sums(by.get(x)), n = by.get(x)?.length || 0, due = dues.get(x), later = x > base.today; const k = s.in && s.out ? 'both' : s.in ? 'has-in' : s.out ? 'has-out' : ''; return <button key={x} className={`cell ${k} ${due ? 'has-due' : ''} ${x === base.today ? 'today' : ''} ${later && !due ? 'later' : ''}`} aria-pressed={x === chosen} onClick={() => setDay(x)} aria-label={`${dayName(x)}: ${n ? `${rupees(s.in)} credited, ${rupees(s.out)} debited` : 'nothing'}${due ? `, ${rupees(due.reduce((a, b) => a + b.left, 0))} due back` : ''}`}><span className="d">{Number(x.slice(8))}</span>{s.in > 0 && <span className="num in">+{shortRupees(s.in)}</span>}{s.out > 0 && <span className="num out">−{shortRupees(s.out)}</span>}{due && <span className="num due">{shortRupees(due.reduce((a, b) => a + b.left, 0))}</span>}{n > 0 && <span className="num net">Total {shortRupees(s.in - s.out)}</span>}</button>; })}</div>
      <div className="keys" style={{ marginTop: 14 }}><span style={{ '--c': 'var(--in-fill)' }}><i />Credited</span><span style={{ '--c': 'var(--out-fill)' }}><i />Debited</span><span style={{ '--c': 'var(--due-fill)' }}><i />Due back to you</span></div>
    </section>
    {chosen && <section><div className="day"><span>{dayName(chosen)}</span><span className="num">{one.in > 0 && <span className="in">+{rupees(one.in)}</span>}{one.out > 0 && <span className="out">−{rupees(one.out)}</span>}</span></div>
      {dues.get(chosen)?.map((x) => <div key={x.id} className="note due" style={{ marginBottom: 10 }}>{x.person} is due to pay you {rupees(x.left)}.</div>)}
      {list.length ? <div className="rows">{list.map((e) => <Row key={e.id} e={e} base={base} onOpen={setOpen} />)}</div> : <div className="card empty"><span>{chosen > base.today ? 'This day is still to come.' : 'No payments on this day.'}</span></div>}</section>}
    {!chosen && <p className="soft small" style={{ textAlign: 'center' }}>Tap a date in {monthName(month)} to see its payments.</p>}
    {open && <EntrySheet id={open} onClose={() => setOpen(null)} />}
  </div>;
}
