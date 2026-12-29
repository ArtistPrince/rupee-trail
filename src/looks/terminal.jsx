import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/700.css';
import './terminal.css';
import { rupees } from '../../shared/money.js';
import { monthName, dayName } from '../../shared/dates.js';
import { Link } from '../lib.jsx';
import { useParts, kindsOf, against, change, num } from '../heroes.jsx';

// ---- Terminal: the month typed out as a command and its answer ----
export default function Terminal({ s, base, pick, todo, nothing }) {
  const parts = useParts(s, base, 9), top = Math.max(...parts.map((c) => c.v), 1), pc = against(s), n = s.now; let line = 0; const at = () => ({ animationDelay: `${(line += 1) * 45}ms` });
  const cmd = (children) => <div key={children} className="x-cmd" style={at()}><i>$</i> {children}</div>, kv = (k, v, c, to, sign = '') => <Link key={k} to={to} className="x-kv" style={at()}><span>{k}</span><b className={c}>{sign}{rupees(v)}</b></Link>;
  return <section className="h-term"><div className="x-bar"><span>rupee</span>{pick}</div><div className="x-out">{cmd('rupee spent')}<div className="big num" style={at()}>{rupees(n.spent)}<i className="x-cur" /></div>
    <div className="x-say" style={at()}>{pc === null ? (nothing ? 'no payments yet' : `nothing in ${monthName(s.prev, true)} to compare with`) : <><b className={pc > 0 ? 'out' : 'in'}>{pc > 0 ? '+' : pc < 0 ? '−' : ''}{Math.abs(pc)}%</b> against {monthName(s.prev, true)}{s.current ? ` 1 to ${s.day}` : ''}</>}</div>
    {cmd('rupee totals')}{kv('earned', n.earned, 'in', '/payments?group=earning', '+')}{kindsOf(s).map(([k, t]) => kv(t.toLowerCase(), n[k], 'out', `/payments?group=${k}`, '−'))}{kv('invested', n.invested, '', '/payments?group=invest', '−')}{kv('saved', Math.abs(n.saved), 'x-sum', '/payments', n.saved < 0 ? '−' : '')}
    {parts.length > 0 && <>{cmd('rupee top --by category')}{parts.map((c) => <Link key={c.key} to={c.to} className="x-row" style={{ '--c': `var(--${c.g})`, ...at() }}><span>{c.name.toLowerCase()}</span><i><em style={{ width: `${Math.max(3, (c.v / top) * 100)}%` }} /></i><b>{num(c.v)}</b><small>{change(c.v, c.was).toLowerCase()}</small></Link>)}</>}
    {s.findings.length > 0 && <>{cmd('rupee notes')}{s.findings.map((f) => <p key={f.title} className="x-note" style={at()}><b>{f.title}.</b> {f.text}</p>)}</>}
    {todo && <>{cmd('rupee todo')}<Link to="/label" className="x-todo" style={at()}><b>! {todo.title.toLowerCase()}</b><span>{todo.text}</span></Link></>}
    <div className="x-cmd x-end" style={at()}><i>$</i> <u className="x-cur" /><span className="sr">Read on {dayName(s.today)}</span></div></div></section>;
}
Terminal.owns = ['tiles', 'todo', 'finds'];
