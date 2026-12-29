import '@fontsource/shrikhand/latin-400.css';
import '@fontsource/shrikhand/latin-ext-400.css';
import '@fontsource/hind/latin-400.css';
import '@fontsource/hind/latin-ext-400.css';
import '@fontsource/hind/latin-600.css';
import '@fontsource/hind/latin-ext-600.css';
import '@fontsource/hind/latin-700.css';
import '@fontsource/hind/latin-ext-700.css';
import './truck.css';
import { rupees } from '../../shared/money.js';
import { Count, Link } from '../lib.jsx';
import { kindsOf, goKind, petals, against, Todo } from '../heroes.jsx';

// ---- Truck art: the painted back of a highway truck ----
const Lotus = ({ flip }) => <svg viewBox="0 0 90 60" className={`t-lotus ${flip ? 'flip' : ''}`} aria-hidden="true"><path d="M45 56C20 58 4 44 2 26c14 2 26 10 43 30Z" fill="#1fa24a" /><path d="M45 56C70 58 86 44 88 26 74 28 62 36 45 56Z" fill="#1fa24a" /><path d="M45 56C24 48 16 30 22 12c14 8 21 24 23 44Z" fill="#ff7ab0" /><path d="M45 56C66 48 74 30 68 12 54 20 47 36 45 56Z" fill="#ff7ab0" /><path d="M45 56C31 40 32 18 45 3c13 15 14 37 0 53Z" fill="#ffd0e2" /><circle cx="45" cy="47" r="4" fill="#ffd21f" /></svg>;
const Lamp = ({ c, children }) => <div className="t-lamp" style={{ '--c': c }}><svg viewBox="-60 -60 120 120" aria-hidden="true"><path d={petals(16, 50, 7)} fill="#ffd21f" /><circle r="42" fill="var(--c)" stroke="#fff" strokeWidth="4" /></svg><b>{children}</b></div>;
export default function Truck({ s, pick, say, todo }) {
  const whole = kindsOf(s).reduce((n, [k]) => n + s.now[k], 0), top = Math.max(...kindsOf(s).map(([k]) => s.now[k]), 1), pc = against(s);
  return <section className="h-truck"><div className="t-body"><div className="t-head"><Lotus /><strong>My Expense Diary</strong><Lotus flip /></div>
      <div className="t-face"><div className="lead">Spent this month</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div>
      {whole > 0 && <div className="t-planks">{kindsOf(s).map(([k, t], i) => <button key={k} onClick={() => goKind(k)} style={{ '--c': `var(--${k})`, animationDelay: `${200 + i * 110}ms` }}><i style={{ width: `${Math.max(3, (s.now[k] / top) * 100)}%` }} /><span>{t}</span><b className="num">{rupees(s.now[k])}</b></button>)}</div>}
      <div className="t-lights"><Lamp c={pc > 0 ? '#e0182d' : '#128a3e'}>{pc === null ? 'New' : pc === 0 ? 'Same' : `${pc > 0 ? '▲' : '▼'} ${Math.abs(pc)}%`}</Lamp><div className="t-plate">{pick}</div><Lamp c="#0b57b8">{s.current ? s.day : s.days.length}/{s.days.length}</Lamp></div></div>
    <div className="t-bumper" aria-hidden="true"><span>Save OK please</span></div>
    <div className="t-flaps">{[['Earned', s.now.earned, '/payments?group=earning'], ['Invested', s.now.invested, '/payments?group=invest'], ['Saved', s.now.saved, '/payments']].map(([t, v, to]) => <Link key={t} to={to}><small>{t}</small><b className="num"><Count value={v} /></b></Link>)}</div><Todo todo={todo} /></section>;
}
Truck.owns = ['tiles', 'todo'];
