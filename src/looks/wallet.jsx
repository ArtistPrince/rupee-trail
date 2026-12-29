import '@fontsource-variable/lexend';
import './wallet.css';
import { rupees } from '../../shared/money.js';
import { Count, Link, Icon } from '../lib.jsx';
import { useGroups, Todo } from '../heroes.jsx';

// ---- Wallet: one card for each kind of spending, standing in a stitched leather wallet ----
const ART = { flat: 'M210 -10C160 40 260 80 200 130S120 180 180 240', normal: 'M330 -20a90 90 0 1 0 1 0M330 -60a130 130 0 1 0 1 0M330 -100a170 170 0 1 0 1 0', extra: 'M150 220 260 -20M200 220 310 -20M250 220 360 -20', unsorted: 'M200 40h140M180 80h160M160 120h180', invest: 'M160 170l50-40 40 20 90-90' };
export default function Wallet({ s, base, pick, say, todo }) {
  const groups = useGroups(s, base, 3), cards = [...groups.map((g) => ({ ...g, to: `/payments?group=${g.k}` })), ...(s.now.invested > 0 ? [{ k: 'invest', t: 'Invested', v: s.now.invested, to: '/payments?group=invest', list: [] }] : [])];
  return <section className="h-wallet"><div className="w-top">{pick}</div><div className="w-stack" style={{ '--n': cards.length }}>
      <Link to="/payments?group=earning" className="w-note" style={{ animationDelay: '0ms' }}><span>Earned</span><b className="num">{rupees(s.now.earned)}</b></Link>
      {cards.map((c, i) => <Link key={c.k} to={c.to} className="w-card" style={{ '--c': `var(--${c.k})`, '--i': i, animationDelay: `${120 + i * 90}ms` }}><svg viewBox="0 0 340 215" preserveAspectRatio="xMaxYMin slice" aria-hidden="true"><path d={ART[c.k]} /></svg><i className="w-chip" /><span>{c.t}</span><b className="num">{rupees(c.v)}</b><small>{c.list.length ? c.list.map((x) => x.name).join(', ') : 'Kept for later'}</small></Link>)}
      <div className="w-pocket"><div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p><Link to="/payments" className="w-saved"><span>Saved this month</span><b className="num"><Count value={s.now.saved} /></b><Icon name="right" /></Link></div></div><Todo todo={todo} /></section>;
}
Wallet.owns = ['tiles', 'todo'];
