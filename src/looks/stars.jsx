import '@fontsource-variable/josefin-sans';
import '@fontsource-variable/quicksand';
import './stars.css';
import { useMemo } from 'react';
import { rupees, shortRupees } from '../../shared/money.js';
import { monthName, dayName } from '../../shared/dates.js';
import { Count, useApp, useLoad, offQuery, go } from '../lib.jsx';
import { useSize, Keys } from '../heroes.jsx';

// ---- Night sky: every payment is a star. Later in the month is further right, and a bigger payment is higher and brighter ----
const FAR = Array.from({ length: 90 }, (_, i) => [((i * 61.8) % 100).toFixed(1), ((i * 37.3 + (i % 7) * 11) % 100).toFixed(1), i % 5 ? 0.6 : 1.1]);
function moon(k) { const r = 24, w = r * Math.cos(k * Math.PI); return `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${Math.abs(w).toFixed(1)} ${r} 0 0 ${w > 0 ? 0 : 1} 0 ${-r}Z`; }
export default function Stars({ s, base, pick, say }) {
  const { off } = useApp(), { data } = useLoad(`/entries?month=${s.month}${offQuery(off)}`), [box, W] = useSize(), wide = W > 700, H = wide ? 360 : 330, n = s.days.length, L = 40, B = 74;
  const stars = useMemo(() => (data || []).filter((e) => e.date?.startsWith(s.month) && e.direction === 'out' && e.remaining > 0 && ['flat', 'normal', 'extra', 'unsorted'].includes(e.bucket || '')).map((e) => ({ e, day: Number(e.date.slice(8)), v: e.remaining })), [data, s.month]);
  const hi = Math.max(...stars.map((x) => x.v), 1000000), x = (d) => L + ((d - 0.5) / n) * (W - L - 14), y = (v) => 18 + (1 - Math.max(0, Math.log10(Math.max(v, 1000) / 1000)) / Math.log10(hi / 1000)) * (H - B - 26), size = (v) => 1.8 + 5.2 * Math.sqrt(v / hi);
  const names = [], lead = [...stars].sort((a, b) => b.v - a.v).slice(0, wide ? 7 : 5).sort((a, b) => a.day - b.day);
  for (const q of [...lead].sort((a, b) => b.v - a.v)) { const t = q.e.label || base.categories.find((c) => c.id === q.e.category_id)?.name || 'No label', w = Math.max(t.length * 7.2, 48), X = x(q.day), Y = y(q.v); for (const [dx, dy, a] of [[10, -4, 'start'], [-10, -4, 'end'], [10, 14, 'start'], [-10, 14, 'end'], [0, 24, 'middle'], [0, -26, 'middle']]) { const x0 = a === 'start' ? X + dx : a === 'end' ? X + dx - w : X - w / 2, b = [x0, Y + dy - 12, x0 + w, Y + dy + 20]; if (b[0] < L - 6 || b[2] > W - 4 || b[1] < 0 || b[3] > H - B + 6) continue; if (names.some((o) => b[0] < o.b[2] + 4 && b[2] > o.b[0] - 4 && b[1] < o.b[3] + 2 && b[3] > o.b[1] - 2) || lead.some((o) => o !== q && x(o.day) > b[0] - 4 && x(o.day) < b[2] + 4 && y(o.v) > b[1] - 2 && y(o.v) < b[3] + 2)) continue; names.push({ b, t, v: q.v, x: X + dx, y: Y + dy, a, id: q.e.id }); break; } }
  return <section className="h-stars"><svg className="s-far" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{FAR.map(([a, b], i) => <path key={i} d={`M${a} ${b}h.01`} className={i % 5 ? '' : 'big'} style={{ animationDelay: `${(i % 11) * -0.5}s` }} />)}</svg>
    <div className="s-text">{pick}<svg className="s-moon" viewBox="-30 -30 60 60" role="img" aria-label={`Day ${s.current ? s.day : n} of ${n}`}><circle r="24" /><path d={moon((s.current ? s.day : n) / n)} /></svg><div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div>
    <div className="s-sky" ref={box}>{W > 0 && <svg width={W} height={H} role="group" aria-label={`Each star is a payment in ${monthName(s.month)}. Higher and brighter means a bigger amount.`}>
      {[1000, 10000, 100000, 1000000, 10000000].filter((v) => v <= hi).map((v) => <g key={v}><path d={`M${L} ${y(v)}H${W}`} className="s-grid" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{shortRupees(v)}</text></g>)}
      {lead.length > 1 && <path className="s-link draw" pathLength="1" d={lead.map((q, i) => `${i ? 'L' : 'M'}${x(q.day).toFixed(1)} ${y(q.v).toFixed(1)}`).join('')} />}
      {stars.map(({ e, day, v }) => { const r = size(v), g = e.bucket; return <g key={e.id} transform={`translate(${x(day).toFixed(1)} ${y(v).toFixed(1)})`} onClick={() => go(`/payments?open=${e.id}`)} style={{ cursor: 'pointer', color: `var(--${g})` }}><title>{`${e.label || 'No label'}, ${dayName(e.date)}, ${rupees(v)}`}</title><circle r="11" fill="transparent" /><g className="s-star" style={{ animationDelay: `${200 + day * 30}ms, ${-day * 0.37}s` }}><circle r={r * 2.4} className="s-glow" />{r > 3.2 ? <path d={`M0 ${-r * 1.9}Q${r * 0.25} ${-r * 0.25} ${r * 1.9} 0Q${r * 0.25} ${r * 0.25} 0 ${r * 1.9}Q${-r * 0.25} ${r * 0.25} ${-r * 1.9} 0Q${-r * 0.25} ${-r * 0.25} 0 ${-r * 1.9}Z`} /> : <circle r={r} />}</g></g>; })}
      {names.map((q) => <g key={q.id} className="s-name"><text x={q.x} y={q.y} textAnchor={q.a}>{q.t}</text><text x={q.x} y={q.y + 15} textAnchor={q.a} className="s-amt">{rupees(q.v)}</text></g>)}
      <path className="s-hill back" d={`M0 ${H}V${H - 34}Q${W * 0.18} ${H - 66} ${W * 0.4} ${H - 36}T${W * 0.78} ${H - 46}T${W} ${H - 30}V${H}Z`} /><path className="s-hill" d={`M0 ${H}V${H - 18}Q${W * 0.25} ${H - 48} ${W * 0.52} ${H - 24}T${W} ${H - 28}V${H}Z`} />
      {[1, 8, 15, 22, n].map((d) => <text key={d} x={x(d)} y={H - 6} textAnchor="middle" className="s-day">{d}</text>)}</svg>}</div><div className="s-foot"><Keys s={s} /></div></section>;
}
