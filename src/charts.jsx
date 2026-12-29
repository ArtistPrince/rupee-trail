import { useLayoutEffect, useRef, useState } from 'react';
import { rupees, shortRupees } from '../shared/money.js';
import { monthName } from '../shared/dates.js';

function niceTop(v) { if (v <= 0) return 100000; const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => k >= v); }
// Room for the text is measured from the longest label, so nothing is cut off.
const pad = (ticks) => Math.max(...ticks.map((t) => shortRupees(t).length)) * 7 + 10;

/** Charts are drawn at the width they are shown, so their text stays readable on a phone. */
function useWidth() {
  const ref = useRef(null), [w, set] = useState(340);
  useLayoutEffect(() => { const el = ref.current, r = new ResizeObserver(([e]) => set(Math.max(240, Math.round(e.contentRect.width)))); set(Math.max(240, Math.round(el.clientWidth))); r.observe(el); return () => r.disconnect(); }, []);
  return [ref, w];
}

/** Spending so far this month against last month, added up day by day. */
export function PaceChart({ s }) {
  const [box, W] = useWidth(), [at, setAt] = useState(null);
  const H = 210, B = 24, T = 14;
  const now = s.running.now, before = s.running.before, days = Math.max(31, before.length, s.daysInMonth);
  const top = niceTop(Math.max(...now, ...before, 1)), ticks = [0, top / 2, top], L = pad(ticks);
  const x = (d) => L + ((d - 1) / (days - 1)) * (W - L - 12), y = (v) => T + (1 - Math.max(0, v) / top) * (H - T - B);
  const line = (a) => a.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const pick = (e) => { const r = box.current.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setAt(Math.min(days, Math.max(1, Math.round(((px - L) / (W - L - 12)) * (days - 1)) + 1))); };
  const a = monthName(s.month, true), b = monthName(s.prev, true), last = now.length;
  const nowAt = at && at <= last ? now[at - 1] : null, beforeAt = at && at <= before.length ? before[at - 1] : null;
  return <>
    <div className="keys" style={{ marginTop: 0, marginBottom: 10 }}><span style={{ '--c': 'var(--out-fill)' }}><i />{a}</span><span style={{ '--c': 'var(--faint)' }}><i />{b}</span></div>
    <div className="chart" ref={box} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={`By day ${last}, ${a} spending is ${rupees(now.at(-1) || 0)}. ${b} was ${rupees(before[Math.min(last, before.length) - 1] || 0)} by the same day.`}>
        {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={W - 12} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{shortRupees(t)}</text></g>)}
        {[1, 10, 20, days].map((d) => <text key={d} x={x(d)} y={H - 4} textAnchor={d === days ? 'end' : d === 1 ? 'start' : 'middle'}>{d}</text>)}
        <path d={line(before)} fill="none" stroke="var(--faint)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {last > 1 && <path className="draw-area" d={`${line(now)}L${x(last)} ${y(0)}L${x(1)} ${y(0)}Z`} fill="var(--out-fill)" opacity="0.1" />}
        <path className="draw" pathLength="1" d={line(now)} fill="none" stroke="var(--out-fill)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {at && <line x1={x(at)} x2={x(at)} y1={T} y2={y(0)} stroke="var(--soft)" strokeWidth="1" />}
        {last > 0 && <circle cx={x(at && nowAt !== null ? at : last)} cy={y(nowAt ?? now[last - 1])} r="5.500" fill="var(--out-fill)" stroke="var(--card)" strokeWidth="2" />}
        {beforeAt !== null && <circle cx={x(at)} cy={y(beforeAt)} r="4.500" fill="var(--faint)" stroke="var(--card)" strokeWidth="2" />}
      </svg>
      {at && <div className="tip" style={at > days / 2 ? { right: `${100 - ((x(at) - 10) / W) * 100}%` } : { left: `${((x(at) + 10) / W) * 100}%` }}>By day {at}{nowAt !== null && <div>{a} <b>{rupees(nowAt)}</b></div>}{beforeAt !== null && <div>{b} <b>{rupees(beforeAt)}</b></div>}</div>}
    </div>
  </>;
}

/** Spending for each month, split by kind. */
export function MonthsChart({ s, choose }) {
  const [box, W] = useWidth(), [at, setAt] = useState(null);
  const KINDS = [['flat', 'Flat'], ['normal', 'Normal'], ['extra', 'Extra'], ['unsorted', 'No category']];
  const H = 210, B = 24, T = 20;
  const used = KINDS.filter(([k]) => s.months.some((m) => m[k] > 0));
  const top = niceTop(Math.max(...s.months.map((m) => KINDS.reduce((n, [k]) => n + Math.max(0, m[k]), 0)), 1)), ticks = [0, top / 2, top], L = pad(ticks);
  const band = (W - L - 8) / Math.max(6, s.months.length), wide = Math.min(24, band * 0.55), y = (v) => T + (1 - v / top) * (H - T - B);
  return <>
    <div className="keys" style={{ marginTop: 0, marginBottom: 10 }}>{used.map(([k, t]) => <span key={k} style={{ '--c': `var(--${k})` }}><i />{t}</span>)}</div>
    <div className="chart" ref={box} onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} height={H} role="group" aria-label="Spending by month">
        {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={W - 8} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{shortRupees(t)}</text></g>)}
        {s.months.map((m, i) => {
          const cx = L + band * (i + 0.5); let base = 0; const parts = used.filter(([k]) => m[k] > 0), sum = Math.max(0, m.spent);
          return <g key={m.month} role="button" tabIndex={0} aria-label={`${monthName(m.month)}: ${rupees(m.spent)}`} style={{ cursor: 'pointer', outlineOffset: -2 }} onClick={() => choose(m.month)} onKeyDown={(e) => e.key === 'Enter' && choose(m.month)} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
            <rect x={cx - band / 2} y={0} width={band} height={H} fill="transparent" />
            <g className="mbar" style={{ animationDelay: `${i * 50}ms` }}>{parts.map(([k], n) => { const y1 = y(base + m[k]), h = Math.max(1.5, y(base) - y1 - (n ? 2 : 0)); base += m[k]; const r = n === parts.length - 1 ? Math.min(4, h) : 0; return <path key={k} fill={`var(--${k})`} opacity={at === null || at === i ? 1 : 0.55} d={`M${cx - wide / 2} ${y1 + h}V${y1 + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${y1 + h}z`} />; })}</g>
            <text x={cx} y={H - 5} textAnchor="middle" style={m.month === s.month ? { fill: 'var(--ink)', fontWeight: 750 } : undefined}>{monthName(m.month, true)}</text>
            {(m.month === s.month || at === i) && sum > 0 && <text x={cx} y={y(base) - 7} textAnchor="middle" style={{ fill: 'var(--ink)', fontWeight: 650 }}>{shortRupees(m.spent)}</text>}
          </g>;
        })}
      </svg>
      {at !== null && <div className="tip" style={at >= s.months.length / 2 ? { right: `${100 - ((L + band * at) / W) * 100}%` } : { left: `${((L + band * (at + 1)) / W) * 100}%` }}><b>{monthName(s.months[at].month)}</b>{used.map(([k, t]) => <div key={k}>{t} <b>{rupees(s.months[at][k])}</b></div>)}</div>}
    </div>
  </>;
}
