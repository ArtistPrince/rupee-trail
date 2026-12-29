import '@fontsource/vt323/latin-400.css';
import '@fontsource/vt323/latin-ext-400.css';
import '@fontsource/hind/latin-400.css';
import '@fontsource/hind/latin-ext-400.css';
import '@fontsource/hind/latin-600.css';
import '@fontsource/hind/latin-ext-600.css';
import '@fontsource/hind/latin-700.css';
import '@fontsource/hind/latin-ext-700.css';
import './scoreboard.css';
import { rupees, shortRupees } from '../../shared/money.js';
import { dayName } from '../../shared/dates.js';
import { Link } from '../lib.jsx';
import { KINDS, dayTotal, num, useParts, Todo } from '../heroes.jsx';

// ---- Scoreboard: the month read out in lights, as at a cricket ground ----
export default function Scoreboard({ s, base, pick, say, todo }) {
  const parts = useParts(s, base, 6), n = s.days.length, done = s.current ? s.day : n, last = s.days.slice(Math.max(0, done - 6), done), first = Math.max(0, done - 6);
  const main = (d) => KINDS.reduce((a, [k]) => (d[k] > d[a] ? k : a), 'unsorted');
  const Cell = ({ t, children, to }) => { const In = to ? Link : 'div'; return <In {...(to ? { to } : {})}><small>{t}</small><b>{children}</b></In>; };
  return <section className="h-score"><div className="c-lamps" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</div><div className="c-board">{pick}
    <div className="c-main"><div><small>Spent</small><div className="big num" role="img" aria-label={rupees(s.now.spent)}>{[...rupees(s.now.spent)].map((x, i) => <i key={i} className={/\d/.test(x) ? '' : 'c-mark'} style={{ animationDelay: `${i * 90}ms` }}>{x}</i>)}</div></div>
      <div className="c-side"><Cell t="Day">{done}<em>/{n}</em></Cell><Cell t="Each day">{rupees(Math.round(s.now.spent / Math.max(1, done) / 100) * 100)}</Cell></div></div>
    <p>{say}</p>
    {parts.length > 0 && <div className="c-bat"><div className="c-r c-h"><span>Category</span><span>Payments</span><span>Amount</span></div>{parts.map((c, i) => <Link key={c.key} to={c.to} className="c-r" style={{ '--c': `var(--${c.g})`, animationDelay: `${300 + i * 90}ms` }}><span>{c.name}</span><b>{c.n}</b><b className="num">{num(c.v)}</b></Link>)}</div>}
    {parts.length > 0 && <div className="c-over"><small>Last {last.length} days</small><div>{last.map((d, i) => { const t = dayTotal(d), day = first + i + 1; return <span key={day}><i style={{ '--c': t ? `var(--${main(d)})` : 'transparent', animationDelay: `${700 + i * 110}ms` }} className={t ? '' : 'none'} aria-label={`${dayName(`${s.month}-${String(day).padStart(2, '0')}`)}: ${rupees(t)}`}>{t ? shortRupees(t).replace('₹', '') : '0'}</i><small>{day}</small></span>; })}</div></div>}
    <div className="c-foot"><Cell t="Earned" to="/payments?group=earning">{rupees(s.now.earned)}</Cell><Cell t="Invested" to="/payments?group=invest">{rupees(s.now.invested)}</Cell><Cell t="Saved" to="/payments">{rupees(s.now.saved)}</Cell></div></div>
    <div className="c-legs" aria-hidden="true"><i /><i /></div><Todo todo={todo} /></section>;
}
Scoreboard.owns = ['tiles', 'todo'];
