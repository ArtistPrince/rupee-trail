import '@fontsource-variable/fraunces/standard.css';
import './trail.css';
import { rupees, shortRupees } from '../../shared/money.js';
import { monthName } from '../../shared/dates.js';
import { Count } from '../lib.jsx';
import { useSize, Todo, Figures } from '../heroes.jsx';

// ---- Mountain trail: spending adds up day by day, so the month is a climb ----
const nice = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= v); };
export default function Trail({ s, pick, say, todo, nothing }) {
  const [box, W] = useSize(), wide = W > 700, H = wide ? 400 : 350, n = Math.max(s.days.length, s.running.before.length), now = s.running.now, was = s.running.before, hi = Math.max(...now, ...was, 100000), L = 0, B = 40, T = wide ? 86 : 76;
  const x = (d) => 14 + ((d - 1) / (n - 1)) * (W - 38), y = (v) => T + (1 - Math.max(0, v) / hi) * (H - T - B), line = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join(''), area = (a) => `M-2 ${H}V${y(a[0]) + 2}${line(a).replace('M', 'L')}L${x(a.length)} ${H}Z`;
  const step = nice(hi / 3.4), marks = [1, 2, 3, 4].map((k) => k * step).filter((v) => v < hi * 0.98), a = monthName(s.month, true), b = monthName(s.prev, true), last = now.length, fx = x(last), fy = y(now[last - 1] || 0), camps = [7, 14, 21, 28].filter((d) => d < last - 1), flip = fx > W - 120;
  // The slope behind today carries the sunlit side of each rise.
  const faces = now.map((v, i) => (i && v - now[i - 1] > hi * 0.035 ? `M${x(i)} ${y(now[i - 1])}L${x(i + 1)} ${y(v)}L${x(i + 1) + 4} ${H}L${x(i) - 10} ${H}Z` : '')).join('');
  return <section className="h-trail"><div className="f-text">{pick}<div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div>
    <div className="f-view" ref={box} hidden={nothing}><div className="f-sun" aria-hidden="true" />{W > 0 && <svg width={W} height={H} role="img" aria-label={`Spending added up day by day. ${a} has reached ${rupees(now.at(-1) || 0)}. ${b} ended at ${rupees(was.at(-1) || 0)}.`}>
      <path className="f-r1" d={`M0 ${H}V${H * 0.56}L${W * 0.1} ${H * 0.46}L${W * 0.17} ${H * 0.52}L${W * 0.36} ${H * 0.27}L${W * 0.55} ${H * 0.42}L${W * 0.72} ${H * 0.3}L${W * 0.88} ${H * 0.36}L${W} ${H * 0.27}V${H}Z`} /><path className="f-snow" d={`M${W * 0.36} ${H * 0.27}l${W * 0.055} ${H * 0.055}l${-W * 0.03} ${-H * 0.008}l${-W * 0.022} ${H * 0.03}l${-W * 0.028} ${-H * 0.024}l${-W * 0.03} ${H * 0.014}z`} />
      {was.length > 1 && <path className="f-was" d={area(was)} />}{marks.map((v) => <g key={v}><path d={`M${L} ${y(v)}H${W}`} className="f-grid" /></g>)}
      {last > 1 && <><g className="f-grow"><path className="f-now" d={area(now)} /><path className="f-lit" d={faces} /></g><path className="f-path draw" pathLength="1" d={line(now)} /></>}
      {marks.map((v) => <text key={v} x="8" y={y(v) - 5} className="f-h">{shortRupees(v)}</text>)}
      {camps.map((d, i) => { const X = x(d), Y = y(now[d - 1]); return <g key={d} className="f-camp" style={{ animationDelay: `${600 + i * 180}ms` }}><path d={`M${X - 9} ${Y + 1}L${X} ${Y - 14}L${X + 9} ${Y + 1}Z`} /><path d={`M${X - 3} ${Y + 1}L${X} ${Y - 8}L${X + 3} ${Y + 1}Z`} className="f-door" />{Y + 24 < H - B + 4 && <text x={X} y={Y + 20} textAnchor="middle">{shortRupees(now[d - 1])}</text>}</g>; })}
      {last > 0 && <g className="f-flag"><path d={`M${fx} ${fy}v-44`} className="f-pole" /><path d={flip ? `M${fx} ${fy - 44}h-104v24h104z` : `M${fx} ${fy - 44}h104v24h-104z`} className="f-cloth" /><text x={flip ? fx - 52 : fx + 52} y={fy - 27.500} textAnchor="middle">{s.current ? 'Now' : a} {shortRupees(now[last - 1])}</text></g>}
      <rect x="0" y={H - B + 8} width={W} height={B} className="f-ground" />{[1, 7, 14, 21, 28].map((d) => <text key={d} x={x(d)} y={H - 10} textAnchor="middle" className="f-day">{d}</text>)}</svg>}</div>
    {!nothing && <div className="keys"><span style={{ '--c': '#1d7a6b' }}><i />{s.current ? `${a}, so far` : a} {rupees(now.at(-1) || 0)}</span><span style={{ '--c': '#9fc7bd' }}><i />{s.current ? `${b}, all of it` : b} {rupees(was.at(-1) || 0)}</span></div>}<Figures s={s} /><Todo todo={todo} /></section>;
}
Trail.owns = ['tiles', 'todo', 'pace'];
