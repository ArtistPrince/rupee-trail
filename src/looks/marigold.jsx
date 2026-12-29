import '@fontsource/tillana/latin-600.css';
import '@fontsource/tillana/latin-ext-600.css';
import '@fontsource/tillana/latin-700.css';
import '@fontsource/tillana/latin-ext-700.css';
import './marigold.css';
import { rupees, shortRupees } from '../../shared/money.js';
import { monthName } from '../../shared/dates.js';
import { Count } from '../lib.jsx';
import { KINDS, dayTotal, dayTop, petals, useSize, Keys, Todo } from '../heroes.jsx';

// ---- Marigold: a door garland with one flower for each day ----
const FLOWER = [petals(14, 43, 5), petals(12, 32, 4.5, 1), petals(10, 21, 4, 2), petals(8, 11, 3)];
export default function Marigold({ s, pick, say, todo }) {
  const [box, W] = useSize(), n = s.days.length, top = dayTop(s.days), rows = 7, cols = Math.ceil(n / rows), cw = W / cols, max = Math.min(29, cw / 2 - 4), step = 58, y0 = 70, H = y0 + rows * step + 8, sag = (x) => 14 + 20 * Math.sin(((x % (W / 2 || 1)) / (W / 2 || 1)) * Math.PI);
  const main = (d) => KINDS.reduce((a, [k]) => (d[k] > d[a] ? k : a), 'unsorted'), cut = s.days.some((d) => dayTotal(d) > top);
  return <section className="h-mari"><div className="g-text">{pick}<div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div>
    <div className="g-door" ref={box}>{W > 0 && <svg width={W} height={H} role="img" aria-label={`A flower for each day of ${monthName(s.month)}. A bigger flower means more was spent.`}><defs><symbol id="mari" viewBox="-50 -50 100 100">{FLOWER.map((d, i) => <path key={i} d={d} fill={i % 2 ? '#fff' : 'currentColor'} opacity={i % 2 ? 0.26 : 1} stroke="#7a1240" strokeOpacity=".22" strokeWidth="1.400" />)}</symbol><path id="leaf" d="M0 0C9 7 10 22 0 40C-10 22 -9 7 0 0Z" /></defs>
      {Array.from({ length: Math.ceil(W / 15) }, (_, i) => { const x = i * 15 + 7; return <use key={i} href="#leaf" x={x} y={sag(x) - 4} className="g-leaf" style={{ opacity: i % 2 ? 1 : 0.75 }} />; })}
      <path d={Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${(i / 60) * W} ${sag((i / 60) * W * 0.9999)}`).join('')} className="g-rope" />
      {Array.from({ length: cols }, (_, c) => { const days = s.days.slice(c * rows, c * rows + rows), x = c * cw + cw / 2; return <g key={c} className="g-string" style={{ transformOrigin: `${x}px ${sag(x)}px`, animationDelay: `${c * -0.9}s` }}><path d={`M${x} ${sag(x)}V${y0 + (days.length - 1) * step}`} className="g-rope" />
        {days.map((d, i) => { const day = c * rows + i + 1, t = dayTotal(d), later = s.current && day > s.day, r = t ? Math.max(12, max * Math.sqrt(Math.min(1, t / top))) : 5.5, y = y0 + i * step; return <g key={day} transform={`translate(${x} ${y})`}><g className="g-bloom" style={{ animationDelay: `${150 + day * 32}ms` }}>{t ? <use href="#mari" x={-r} y={-r} width={r * 2} height={r * 2} style={{ color: `var(--${main(d)})` }} /> : <circle r={r} className={later ? 'g-later' : 'g-bud'} />}</g>{t > 0 && <text y="4.500" textAnchor="middle" className="g-day">{day}</text>}{t > top && <text y={r + 13} textAnchor="middle" className="g-amt">{shortRupees(t)}</text>}</g>; })}</g>; })}</svg>}</div>
    <div className="g-foot"><Keys s={s} />{cut && <p className="broken">Flowers stop growing at {rupees(top)}. A day over that has its amount written.</p>}</div><Todo todo={todo} /></section>;
}
Marigold.owns = ['todo'];
