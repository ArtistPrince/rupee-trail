import { useState } from 'react';
import { rupees } from '../shared/money.js';
import { addMonths, monthName, dayName } from '../shared/dates.js';
import { useApp, useLoad, useAction, api, go, Link, Icon, Count, Loading, BankFilter, offQuery, accountName, waitingFor } from './lib.jsx';
import { PaceChart, MonthsChart } from './charts.jsx';
import { HEROES } from './heroes.jsx';

export const percent = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

export function MonthPick({ month, set, today, onpage }) {
  return <div className={`monthpick ${onpage ? 'onpage' : ''}`}><button onClick={() => set(addMonths(month, -1))} aria-label="Month before"><Icon name="left" /></button><b aria-live="polite">{monthName(month)}</b><button onClick={() => set(addMonths(month, 1))} disabled={month >= today.slice(0, 7)} aria-label="Month after"><Icon name="right" /></button></div>;
}

export function Home() {
  const { base, off, month, setMonth, look } = useApp();
  const { data: s, error } = useLoad(`/summary?month=${month}${offQuery(off)}`);
  const [table, setTable] = useState(false);
  if (!s) return <Loading error={error} />;
  const nothing = !s.now.spent && !s.now.earned && !s.now.invested && !s.now.moved && s.months.length <= 1;
  const then = s.current ? s.beforeSoFar : s.before, p = percent(s.now.spent, then.spent), more = s.now.spent - then.spent, prevName = monthName(s.prev).split(' ')[0];
  const waiting = waitingFor(base);
  const Top = HEROES[look] || HEROES.classic, own = nothing ? ['tiles'] : Top.owns || [];
  const todo = waiting > 0 ? { title: waiting === 1 ? '1 thing needs a look' : `${waiting} things need a look`, text: [base.todo.unlabelled && `${base.todo.unlabelled} to label`, base.todo.asks && `${base.todo.asks} possible ${base.todo.asks === 1 ? 'repeat' : 'repeats'}`, base.accounts.length > 1 && base.todo.accounts && `${base.todo.accounts} new ${base.todo.accounts === 1 ? 'account' : 'accounts'}`, base.todo.unread && `${base.todo.unread} unread ${base.todo.unread === 1 ? 'message' : 'messages'}`].filter(Boolean).join(', ') } : null;
  const say = p === null ? (nothing ? 'Upload a statement or connect your bank messages to begin.' : `There is nothing from ${prevName} to compare with yet.`) : more === 0 ? `The same as ${prevName}${s.current ? ' by this day' : ''}.` : <><b>{Math.abs(p)}% {more > 0 ? 'more' : 'less'}</b> than {prevName}{s.current ? ' by this day' : ''}, a difference of {rupees(Math.abs(more))}.{s.current && s.before.spent > 0 && ` All of ${prevName} came to ${rupees(s.before.spent)}.`}</>;
  const where = !nothing && <Where s={s} base={base} dots={look === 'dial'} />;

  return <div className="main rise home">
    <header className="top only-phone"><h1>My Expense Diary</h1><Link className="icon" to="/upload" aria-label="Add payments"><Icon name="plus" /></Link><Link className="icon" to="/settings" aria-label="Settings"><Icon name="gear" /></Link></header>
    <BankFilter />
    <Top s={s} base={base} todo={todo} nothing={nothing} say={say} where={where} pick={<MonthPick month={s.month} set={setMonth} today={s.today} />} />
    {nothing && <div className="card empty"><b>Bring in your first payments</b><span>Statements from June or July onwards work too. Each payment is counted once, even if it is in a message and a statement.</span><Link className="btn go" to="/upload"><Icon name="upload" /><span>Upload a statement</span></Link><Link className="textbtn" to="/iphone">Connect iPhone messages</Link></div>}
    {todo && !own.includes('todo') && <Link to="/label" className="card needs"><div className="badge" style={{ '--c': 'var(--due-fill)' }}>🏷️</div><div><b>{todo.title}</b><div className="soft small">{todo.text}</div></div><Icon name="right" /></Link>}
    {!nothing && <>
      {!own.includes('tiles') && <section className="tiles" aria-label="This month">
        <Tile c="var(--in-fill)" name="Earned" v={s.now.earned} was={s.before.earned} to="/payments?group=earning" />
        <Tile c="var(--out-fill)" name="Spent" v={s.now.spent} was={s.before.spent} to="/payments?direction=out" extra={s.now.back > 0 ? `${rupees(s.now.back)} came back` : null} />
        <Tile c="var(--invest)" name="Invested" v={s.now.invested} was={s.before.invested} to="/payments?group=invest" />
        <Tile c="var(--saved, var(--flat))" name="Saved" v={s.now.saved} was={s.before.saved} to="/payments" extra="Earned − spent − invested" />
      </section>}
      <div className="two">
        <div>
          {!own.includes('pace') && <section className="card"><h2>{monthName(s.month).split(' ')[0]} against {prevName}</h2><PaceChart s={s} /></section>}
          {!own.includes('where') && where}
        </div>
        <div>
          {s.findings.length > 0 && !own.includes('finds') && <section className="card"><h2>Where it went</h2>{s.findings.map((f) => <div className="find" key={f.title}><div className="badge" style={{ '--c': TONE[f.kind] }}>{FACE[f.kind]}</div><div><b>{f.title}</b><p>{f.text}</p></div></div>)}</section>}
          <section className="card"><div className="headrow" style={{ marginBottom: 8 }}><h2>Month by month</h2><button className="textbtn" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button></div>
            {table ? <div className="scroll"><table className="plain num"><thead><tr><th>Month</th><th>Earned</th><th>Spent</th><th>Invested</th><th>Saved</th></tr></thead><tbody>{[...s.months].reverse().map((m) => <tr key={m.month}><td>{monthName(m.month, true)} {m.month.slice(2, 4)}</td><td>{rupees(m.earned)}</td><td>{rupees(m.spent)}</td><td>{rupees(m.invested)}</td><td>{rupees(m.saved)}</td></tr>)}</tbody></table></div> : <MonthsChart s={s} choose={setMonth} />}
          </section>
          <ByBank s={s} base={base} />
          {s.biggest.length > 0 && <section className="card"><h2>Biggest payments</h2><div className="cats">{s.biggest.map((b) => { const c = base.categories.find((x) => x.id === b.category_id); return <button key={b.id} className="cat" onClick={() => go(`/payments?open=${b.id}`)}><div className="badge" style={{ '--c': `var(--${c?.grp || 'unsorted'})` }}>{c?.icon || '❔'}</div><span className="nm">{b.label || 'No label yet'}</span><span className="v num">{rupees(b.v)}</span><span className="soft small">{dayName(b.date)}</span></button>; })}</div></section>}
          <CloseMonth s={s} />
        </div>
      </div>
    </>}
  </div>;
}
const FACE = { top: '🥇', up: '📈', down: '📉', often: '🔁', small: '🪙', goods: '🛍️', saved: '🌱', over: '⚠️' };
const TONE = { top: 'var(--flat)', up: 'var(--out-fill)', down: 'var(--in-fill)', often: 'var(--normal)', small: 'var(--due-fill)', goods: 'var(--extra)', saved: 'var(--in-fill)', over: 'var(--out-fill)' };

function Tile({ c, name, v, was, to, extra }) {
  return <Link className="tile" style={{ '--c': c }} to={to}><span>{name}</span><b className="num"><Count value={v} /></b><small>{extra || (was ? `${rupees(was)} last month` : 'Nothing last month')}</small></Link>;
}

function Where({ s, base, dots }) {
  const groups = [['flat', 'Flat'], ['normal', 'Normal'], ['extra', 'Extra'], ['unsorted', 'No category'], ['invest', 'Investments'], ['earning', 'Earnings']];
  const max = Math.max(...s.categories.filter((c) => c.bucket !== 'earning').map((c) => c.now), 1);
  const unit = [10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000, 5000000, 10000000].find((u) => max / u <= 30) || 1e8;
  return <section className="card where"><h2>By category</h2>{dots && <p className="soft small">1 dot is {rupees(unit)}</p>}{groups.map(([g, name]) => {
    const list = s.categories.filter((c) => c.bucket === g && c.now !== 0).sort((a, b) => b.now - a.now);
    if (!list.length) return null;
    const top = g === 'earning' ? Math.max(...list.map((c) => c.now), 1) : max;
    return <div key={g} style={{ '--c': `var(--${g})` }}><div className="grouphead"><span><i />{name}</span><span className="num">{rupees(list.reduce((n, c) => n + c.now, 0))}</span></div><div className="cats">{list.map((c) => {
      const cat = base.categories.find((x) => x.id === c.id), was = s.current ? c.beforeCut : c.before, p = percent(c.now, was);
      return <Link className="cat" key={c.id || g} to={c.id ? `/payments?category=${c.id}` : `/payments?group=${g}&category=none`}><div className="badge">{cat?.icon || '❔'}</div><span className="nm">{cat?.name || (g === 'earning' ? 'Other money in' : 'Not sorted yet')}</span><span className="v num">{rupees(c.now)}</span>{dots && g !== 'earning' ? <Dots n={Math.max(0, c.now) / unit} /> : <div className="bar"><i style={{ width: `${Math.max(1, (Math.max(0, c.now) / top) * 100)}%` }} /></div>}<span className={`ch ${g !== 'earning' && g !== 'invest' && p > 0 ? 'up' : p < 0 && g !== 'earning' && g !== 'invest' ? 'down' : ''}`}>{p === null ? (was === 0 ? 'New' : '') : p === 0 ? 'Same' : `${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%`}</span></Link>;
    })}</div></div>;
  })}<p className="soft small" style={{ marginTop: 10 }}>The arrows compare with {monthName(s.prev).split(' ')[0]}{s.current ? ` up to day ${s.day}` : ''}.</p></section>;
}

const Dots = ({ n }) => { const f = Math.floor(n), p = n - f; return <div className="dots" aria-hidden="true">{Array.from({ length: f }, (_, i) => <i key={i} style={{ animationDelay: `${i * 18}ms` }} />)}{p > 0.04 && <i style={{ clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }} />}</div>; };

function ByBank({ s, base }) {
  if (s.accounts.length < 2) return null;
  return <section className="card"><div className="headrow"><h2>By bank</h2><Link to="/banks">See all</Link></div><div className="scroll"><table className="plain"><thead><tr><th>Account</th><th>Earned</th><th>Spent</th><th>Invested</th></tr></thead><tbody>{s.accounts.sort((a, b) => b.spent - a.spent).map((a) => { const acc = base.accounts.find((x) => x.id === a.id); return <tr key={a.id}><td><Link to={acc ? `/banks/${a.id}` : '/payments?account=none'}>{accountName(acc)}</Link></td><td className="num in">{rupees(a.earned)}</td><td className="num out">{rupees(a.spent)}</td><td className="num">{rupees(a.invested)}</td></tr>; })}</tbody></table></div></section>;
}

/** "This month is done": closes the month and clears the message and statement texts kept with it. */
function CloseMonth({ s }) {
  const { base } = useApp();
  const [run, busy] = useAction(), [sure, setSure] = useState(false);
  const name = monthName(s.month).split(' ')[0], done = base.closed.includes(s.month);
  if (done) return <section className="card"><div className="headrow" style={{ margin: 0 }}><h2 className="in">✓ {name} is done</h2><button className="textbtn" disabled={busy} onClick={() => run(() => api('DELETE', `/months/${s.month}/close`), `${name} is open again.`)}>Reopen</button></div><p className="soft small">Its amounts, dates, labels, and references are kept, so you can still compare months.</p></section>;
  return <section className="card"><h2>Finished with {name}?</h2><p className="soft small" style={{ marginBottom: 12 }}>Once everything is labelled, mark the month done. The texts from statements and unread messages for {name} are then deleted. Amounts, dates, and labels stay. Messages on your iPhone are never touched.</p>
    {sure ? <div className="btnrow"><button className="btn go" disabled={busy} onClick={() => run(() => api('POST', `/months/${s.month}/close`), (r) => setSure(false) || r)}>Yes, {name} is done</button><button className="btn" onClick={() => setSure(false)}>Not yet</button></div> : <button className="btn wide" onClick={() => setSure(true)}>Mark {name} as done</button>}
  </section>;
}
