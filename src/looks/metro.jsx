import '@fontsource-variable/overpass';
import './metro.css';
import { rupees } from '../../shared/money.js';
import { Count, Link } from '../lib.jsx';
import { useSize, useGroups, Todo, Figures } from '../heroes.jsx';

// ---- Metro map: every kind of spending is a line, every category is a station ----
const GAP = 18, ROW = 45;
/** Phone: the lines run down side by side. When one ends, the rest move over to its place. */
function down(groups) {
  const L = groups.length, X = 22 + (L - 1) * GAP, stops = []; let y = 58; const ends = [];
  groups.forEach((g, i) => { const head = y; y += 40; g.list.forEach((c) => { stops.push({ c, x: X, y, g }); y += ROW; }); ends.push({ head, y: y - ROW }); y += 16; });
  const lines = groups.map((g, i) => { let x = 22 + (L - 1 - i) * GAP, d = `M${x} 22`; for (let j = 0; j < i; j++) { d += `V${ends[j].y + 14}l${GAP} ${GAP}`; x += GAP; } return { g, d: `${d}V${ends[i].y}`, end: [x, ends[i].y], head: ends[i].head }; });
  return { X, stops, lines, H: y - 8 };
}
/** Laptop: the lines leave one big station and fan out to the right. */
function across(groups, W) {
  const L = groups.length, H = L * 100 + 16, mid = H / 2, most = Math.max(...groups.map((g) => g.list.length), 1), x0 = 274, step = (W - x0 - 70) / Math.max(1, most - 1), stops = [];
  const lines = groups.map((g, i) => { const y = 42 + i * 100, a = mid + (i - (L - 1) / 2) * GAP, dx = Math.abs(y - a); g.list.forEach((c, j) => stops.push({ c, x: x0 + j * step, y, g })); const last = x0 + (g.list.length - 1) * step; return { g, d: `M24 ${a}H${46 + i * 0}l${dx} ${y - a}H${last}`, end: [last, y], head: y }; });
  return { stops, lines, H, step, mid };
}
export default function Metro({ s, base, pick, say, todo }) {
  const [box, W] = useSize(), wide = W > 640, groups = useGroups(s, base, wide ? 6 : 5), top = Math.max(...groups.flatMap((g) => g.list.map((c) => c.v)), 1), m = wide ? across(groups, W) : down(groups), r = (v) => 6 + 7 * Math.sqrt(v / top);
  return <section className="h-metro"><div className="m-sign">{pick}<div className="m-row"><div><div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div></div><svg viewBox="0 0 80 60" aria-hidden="true" className="m-junction"><path d="M4 12h22l36 36h14" /><path d="M4 30h72" /><path d="M4 48h22L62 12h14" /><rect x="30" y="13" width="28" height="34" rx="9" /><text x="44" y="38" textAnchor="middle">₹</text></svg></div><p>{say}</p></div>
    <Figures s={s} />
    <div className={`m-map ${wide ? 'wide' : ''}`} ref={box} hidden={!groups.length} style={{ height: m.H }}>{W > 0 && groups.length > 0 && <><svg width={W} height={m.H} aria-hidden="true">
        {m.lines.map(({ g, d }, i) => <g key={g.k} style={{ '--c': `var(--${g.k})` }}><path d={d} className="m-line draw" pathLength="1" style={{ animationDelay: `${i * 160}ms` }} /><circle r="3.500" className="m-train"><animateMotion dur={`${9 + i * 2}s`} begin={`${1.6 + i}s`} repeatCount="indefinite" path={d} keyPoints="0;1;0" keyTimes="0;0.5;1" calcMode="linear" /></circle></g>)}
        {wide ? <rect x="13" y={m.mid - (groups.length * GAP) / 2 - 3} width="22" height={groups.length * GAP + 6} rx="11" className="m-hub" /> : <rect x="11" y="11" width={groups.length * GAP + 4} height="22" rx="11" className="m-hub" />}
        {m.stops.map(({ c, x, y, g }, i) => <circle key={c.key} cx={x} cy={y} r={r(c.v)} className="m-stop" style={{ '--c': `var(--${g.k})`, animationDelay: `${300 + i * 55}ms` }} />)}</svg>
      {m.lines.map(({ g, head }) => <Link key={g.k} to={`/payments?group=${g.k}`} className="m-name" style={{ '--c': `var(--${g.k})`, ...(wide ? { left: 104, top: head - 17 } : { left: m.X + 24, top: head - 24 }) }}><b>{g.t}</b> <span className="num">{rupees(g.v)}</span></Link>)}
      {m.stops.map(({ c, x, y }) => <Link key={c.key} to={c.to} className="m-label" style={wide ? { left: x - m.step / 2 + 4, width: m.step - 8, top: y + 17 } : { left: m.X + 24, right: 0, top: y - 20 }}><span>{c.name}</span><b className="num">{rupees(c.v)}</b></Link>)}</>}</div>
    <Todo todo={todo} /></section>;
}
Metro.owns = ['tiles', 'todo'];
