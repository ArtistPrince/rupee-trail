import { useState } from 'react';
import { rupees } from '../shared/money.js';
import { bankName } from '../shared/banks.js';
import { monthName, dayName, daysInMonth } from '../shared/dates.js';
import { useApp, useLoad, useAction, api, go, Link, Icon, Loading, Seg, Switch, Top, accountName, OWNERS } from './lib.jsx';
import { MonthPick } from './Home.jsx';
import { ByDate, EntrySheet } from './Payments.jsx';
import { MonthsChart } from './charts.jsx';

const logo = (a) => (a.bank || '?').slice(0, 5);
export function OwnerPick({ a }) {
  const [run, busy] = useAction();
  return <Seg label="Whose account is this?" value={a.owner} set={(o) => !busy && run(() => api('PATCH', `/accounts/${a.id}`, { owner: o }), `${accountName(a)}: ${OWNERS[o]}.`)} options={[['me', 'Mine'], ['father', "Father's"], ['other', 'Other']]} />;
}

const short = (d) => dayName(d).split(', ')[1];
/** The balance on the last day of the month shown. For this month it is the latest one known. */
function useBalances(month) {
  const { base } = useApp(), { data } = useLoad(`/balances?month=${month}`), now = month === base.today.slice(0, 7), end = `${month}-${daysInMonth(month)}`;
  return (id) => {
    const b = data?.find((x) => x.id === id); if (!b) return data ? { title: `Balance, ${now ? 'today' : short(end)}`, text: 'Not known' } : null;
    // Nothing came in that month, so the date it was last known is shown instead of claiming more.
    return { title: `Balance, ${now || b.date < `${month}-01` ? short(b.date) : short(end)}`, text: rupees(b.balance), last: !now && b.date !== end ? b.date : null };
  };
}
const Balance = ({ b }) => b && <div><dt>{b.title}</dt><dd>{b.text}</dd></div>;

export function Banks() {
  const { base, month, setMonth } = useApp();
  const { data: s, error } = useLoad(`/summary?month=${month}`), balance = useBalances(month);
  if (!s) return <div className="main"><Top title="Banks" /><Loading error={error} /></div>;
  const loose = s.accounts.find((a) => a.id === 'none');
  return <div className="main rise">
    <Top title="Banks" sub="Each account found in your messages and statements gets its own place." />
    <MonthPick onpage month={month} set={setMonth} today={base.today} />
    {!base.accounts.length && <div className="card empty"><b>No accounts yet</b><span>The first bank message or statement adds one here by itself.</span><Link className="btn go" to="/upload">Upload a statement</Link></div>}
    <div className="two even" style={{ alignItems: 'stretch' }}>{base.accounts.map((a) => { const v = s.accounts.find((x) => x.id === a.id) || { earned: 0, spent: 0, invested: 0, moved: 0 }; return <Link key={a.id} to={`/banks/${a.id}`} className="bankcard"><div className="who"><div className="logo">{logo(a)}</div><div style={{ flex: 1, minWidth: 0 }}><h2>{accountName(a)}</h2><div className="soft small">{bankName(a.bank)}{a.kind === 'card' ? ' credit card' : ''}</div></div>{a.owner ? <span className="tag">{OWNERS[a.owner]}</span> : <span className="tag due">Whose?</span>}</div>
      <dl><div><dt>Earned</dt><dd className="in">{rupees(v.earned)}</dd></div><div><dt>Spent</dt><dd className="out">{rupees(v.spent)}</dd></div><div><dt>Invested</dt><dd>{rupees(v.invested)}</dd></div><Balance b={balance(a.id)} /></dl></Link>; })}
      {loose && <Link to="/payments?account=none" className="bankcard"><div className="who"><div className="logo">₹</div><div><h2>No account</h2><div className="soft small">Cash, and messages with no account number</div></div></div><dl><div><dt>Earned</dt><dd className="in">{rupees(loose.earned)}</dd></div><div><dt>Spent</dt><dd className="out">{rupees(loose.spent)}</dd></div></dl></Link>}</div>
  </div>;
}

/** Everything about one account. */
export function Bank({ id }) {
  const { base, month, setMonth } = useApp();
  const a = base.accounts.find((x) => x.id === id), others = ['none', ...base.accounts.filter((x) => x.id !== id).map((x) => x.id)].join(',');
  const { data: s, error } = useLoad(a && `/summary?month=${month}&off=${others}`), { data: list } = useLoad(a && `/entries?month=${month}&account=${id}`);
  const held = useBalances(month)(id);
  const [open, setOpen] = useState(null), [name, setName] = useState(a?.name || ''), [edit, setEdit] = useState(false), [into, setInto] = useState('');
  const [run, busy] = useAction();
  if (!a) return <div className="main"><Top title="Account" back="/banks" /><div className="card empty"><b>This account isn't here any more</b></div></div>;
  const raw = (list || []).reduce((n, e) => { n[e.direction] += e.amount; return n; }, { in: 0, out: 0 });
  return <div className="main rise">
    <Top title={accountName(a)} back="/banks" sub={`${bankName(a.bank)}${a.owner ? `, ${OWNERS[a.owner].toLowerCase()}` : ''}`}><button className="icon" aria-label="Change this account" aria-expanded={edit} onClick={() => setEdit(!edit)}><Icon name="gear" /></button></Top>
    {(!a.owner || edit) && <section className="card form"><h3>Whose account is this?</h3><OwnerPick a={a} />
      {edit && <><label className="field"><span>Name it yourself</span><div style={{ display: 'flex', gap: 10 }}><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={accountName({ ...a, name: null })} maxLength={40} /><button className="btn" disabled={busy} onClick={() => run(() => api('PATCH', `/accounts/${id}`, { name }), 'Saved.')}>Save</button></div></label>
        <Switch on={a.is_invest} set={(v) => run(() => api('PATCH', `/accounts/${id}`, { is_invest: v }), v ? 'Money out of here now counts as investment.' : 'Changed.')}>Money going out of here is investment</Switch>
        {base.accounts.length > 1 && <div className="field"><span>Is this the same as another account?</span><div style={{ display: 'flex', gap: 10 }}><select className="input" value={into} onChange={(e) => setInto(e.target.value)}><option value="">Choose</option>{base.accounts.filter((x) => x.id !== id).map((x) => <option key={x.id} value={x.id}>{accountName(x)}</option>)}</select><button className="btn" disabled={!into || busy} onClick={() => run(() => api('POST', `/accounts/${id}/merge`, { into }), 'Joined.').then((r) => r && go(`/banks/${into}`))}>Join</button></div></div>}</>}
    </section>}
    <MonthPick onpage month={month} set={setMonth} today={base.today} />
    {!s || !list ? <Loading error={error} /> : <div className="two"><div>
      <section className="card"><h2>{monthName(month)}</h2><dl className="facts"><div><dt>Credited</dt><dd className="in">+{rupees(raw.in)}</dd></div><div><dt>Debited</dt><dd className="out">−{rupees(raw.out)}</dd></div><Balance b={held} /></dl>{held?.last && <p className="soft small" style={{ margin: '10px 0 0' }}>From the last balance the bank showed, on {dayName(held.last)}.</p>}<p className="soft small" style={{ margin: '14px 0 10px' }}>What that was:</p><dl className="facts"><div><dt>Earned</dt><dd>{rupees(s.now.earned)}</dd></div><div><dt>Spent</dt><dd>{rupees(s.now.spent)}</dd></div><div><dt>Invested</dt><dd>{rupees(s.now.invested)}</dd></div>{s.now.moved !== 0 && <div><dt>Not counted</dt><dd>{rupees(s.now.moved)}</dd></div>}</dl></section>
      {list.length ? <ByDate list={list} onOpen={setOpen} showBank={false} /> : <div className="card empty"><b>Nothing in {monthName(month)}</b><span>Upload this account's statement to fill it in.</span></div>}
    </div><div>
      <section className="card"><h2>Spending by month</h2><MonthsChart s={s} choose={setMonth} /></section>
      {s.categories.filter((c) => c.now > 0 && c.bucket !== 'earning').length > 0 && <section className="card"><h2>Top categories</h2><div className="cats">{s.categories.filter((c) => c.now > 0 && c.bucket !== 'earning').sort((x, y) => y.now - x.now).slice(0, 6).map((c, i, l) => { const cat = base.categories.find((x) => x.id === c.id); return <Link key={c.id + c.bucket} className="cat" style={{ '--c': `var(--${c.bucket})` }} to={`/payments?category=${c.id || 'none'}&account=${id}`}><div className="badge">{cat?.icon || '❔'}</div><span className="nm">{cat?.name || 'No category'}</span><span className="v num">{rupees(c.now)}</span><div className="bar"><i style={{ width: `${(c.now / l[0].now) * 100}%` }} /></div><span /></Link>; })}</div></section>}
    </div></div>}
    {open && <EntrySheet id={open} onClose={() => setOpen(null)} />}
  </div>;
}
