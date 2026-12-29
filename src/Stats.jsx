import { useState } from 'react';
import { rupees, shortRupees } from '../shared/money.js';
import { addMonths, monthName } from '../shared/dates.js';
import { useApp, useLoad, Icon, Loading, Seg, offQuery } from './lib.jsx';
import { niceTop, pad, useWidth } from './charts.jsx';

const nth = (m) => Number(m.slice(5)) - 1, color = (m) => `var(--m${nth(m) % 6})`;
// A year has twelve months and six colours, so July to December are dashed there.
const dash = (m, year) => (year && nth(m) > 5 ? '6 5' : undefined);
const H = 230, B = 24, T = 14;
const Mark = ({ m, year }) => <svg width="18" height="8" aria-hidden="true"><line x1="1" x2="17" y1="4" y2="4" stroke={color(m)} strokeWidth="4" strokeLinecap={dash(m, year) ? 'butt' : 'round'} strokeDasharray={dash(m, year) && '6 4'} /></svg>;

/** Spending of several months: six in a row, or a whole year. */
export function Stats({ month }) {
  const { base, off } = useApp(), today = base.today.slice(0, 7);
  const [range, setRange] = useState('six'), [bars, setBars] = useState(false), [sel, setSel] = useState(null), [moved, setMoved] = useState(null);
  const year = range === 'year', end = moved?.of === month ? moved.end : month, y = end.slice(0, 4);
  const from = year ? `${y}-01` : addMonths(end, -5), to = year ? `${y}-12` : end;
  const { data, error, stale } = useLoad(`/stats?from=${from}&to=${to}${offQuery(off)}`);
  const move = (n) => { const next = addMonths(end, n * (year ? 12 : 6)); setSel(null); setMoved({ of: month, end: next > today ? today : next }); };
  const title = year ? y : `${monthName(from, true)}${from.slice(0, 4) === to.slice(0, 4) ? '' : ` ${from.slice(0, 4)}`} to ${monthName(to, true)} ${to.slice(0, 4)}`;
  const list = data?.months || [], one = list.find((m) => m.month === sel), whole = list.filter((m) => m.month < today && (m.spent || m.earned));
  const Chart = bars ? Bars : Lines;
  return <section className="card stats"><div className="headrow" style={{ marginBottom: 10 }}><h2>Spending stats</h2><button className="textbtn" onClick={() => setBars(!bars)}>{bars ? 'Show lines' : 'Show bars'}</button></div>
    <Seg label="How many months" value={range} set={(v) => { setRange(v); setSel(null); }} options={[['six', '6 months'], ['year', 'Full year']]} />
    <div className="monthpick" style={{ margin: '6px -8px' }}><button onClick={() => move(-1)} disabled={!data || from <= data.first} aria-label={year ? 'Year before' : '6 months before'}><Icon name="left" /></button><b aria-live="polite">{title}</b><button onClick={() => move(1)} disabled={to >= today} aria-label={year ? 'Year after' : '6 months after'}><Icon name="right" /></button></div>
    {!data ? <Loading error={error} /> : <div style={{ opacity: stale ? 0.5 : 1, transition: 'opacity .2s' }}>
      <Chart list={list} first={data.first} sel={one?.month} choose={setSel} year={year} />
      <div className="monthkeys" role="group" aria-label="Months">{list.map((m) => <button key={m.month} aria-pressed={sel === m.month} disabled={m.month < data.first} className={one && sel !== m.month ? 'dim' : ''} onClick={() => setSel(sel === m.month ? null : m.month)}><span><Mark m={m.month} year={year && !bars} />{monthName(m.month, true)}</span><b className="num">{m.month < data.first ? 'No data' : rupees(Math.round(m.spent / 100) * 100)}</b></button>)}</div>
      {one ? <dl className="facts" style={{ marginTop: 14 }}><div><dt>{monthName(one.month, true)} earned</dt><dd className="in">{rupees(one.earned)}</dd></div><div><dt>Spent</dt><dd className="out">{rupees(one.spent)}</dd></div><div><dt>Invested</dt><dd>{rupees(one.invested)}</dd></div><div><dt>Saved</dt><dd>{rupees(one.saved)}</dd></div></dl>
        : <p className="soft small" style={{ marginTop: 12 }}>{whole.length > 1 && <>You spent {rupees(Math.round(whole.reduce((n, m) => n + m.spent, 0) / whole.length / 100) * 100)} a month on average{to >= today ? ', not counting this month' : ''}. </>}Tap a month to see only that one.</p>}
    </div>}
  </section>;
}

/** Each month's spending, added up day by day. */
function Lines({ list: every, first, sel, year }) {
  const [box, W] = useWidth(), [at, setAt] = useState(null), list = every.filter((m) => m.month >= first), shown = sel ? list.filter((m) => m.month === sel) : list;
  const top = niceTop(Math.max(...list.flatMap((m) => m.running), 1)), ticks = [0, top / 2, top], L = pad(ticks), days = 31;
  const x = (d) => L + ((d - 1) / (days - 1)) * (W - L - 12), y = (v) => T + (1 - Math.max(0, v) / top) * (H - T - B);
  const pick = (e) => { const r = box.current.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W; setAt(Math.min(days, Math.max(1, Math.round(((px - L) / (W - L - 12)) * (days - 1)) + 1))); };
  const there = at ? shown.filter((m) => m.running.length >= at) : [];
  return <div className="chart" ref={box} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}>
    <svg viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={`Spending added up day by day. ${list.map((m) => `${monthName(m.month)}: ${rupees(m.spent)}`).join('. ')}.`}>
      {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={W - 12} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{shortRupees(t)}</text></g>)}
      {[1, 10, 20, days].map((d) => <text key={d} x={x(d)} y={H - 4} textAnchor={d === days ? 'end' : d === 1 ? 'start' : 'middle'}>{d}</text>)}
      {[...list].sort((a, b) => (a.month === sel) - (b.month === sel)).map((m) => <path key={m.month} d={m.running.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join('')} fill="none" stroke={color(m.month)} strokeDasharray={dash(m.month, year)} strokeWidth={m.month === sel ? 3.5 : 2.25} opacity={!sel || m.month === sel ? 1 : 0.18} strokeLinejoin="round" strokeLinecap={dash(m.month, year) ? 'butt' : 'round'} />)}
      {at && <line x1={x(at)} x2={x(at)} y1={T} y2={y(0)} stroke="var(--soft)" strokeWidth="1" />}
      {there.map((m) => <circle key={m.month} cx={x(at)} cy={y(m.running[at - 1])} r="4.5" fill={color(m.month)} stroke="var(--card)" strokeWidth="2" />)}
    </svg>
    {there.length > 0 && <div className={`tip ${there.length > 6 ? 'many' : ''}`} style={at > days / 2 ? { right: `${100 - ((x(at) - 10) / W) * 100}%` } : { left: `${((x(at) + 10) / W) * 100}%` }}>By day {at}<div>{there.map((m) => <div key={m.month}>{monthName(m.month, true)} <b>{shortRupees(m.running[at - 1])}</b></div>)}</div></div>}
  </div>;
}

/** What each month came to. */
function Bars({ list, sel, choose, year }) {
  const [box, W] = useWidth();
  const top = niceTop(Math.max(...list.map((m) => m.spent), 1)), ticks = [0, top / 2, top], L = pad(ticks), n = year ? 12 : 6, band = (W - L - 8) / n, wide = Math.min(28, band * 0.6), y = (v) => T + 6 + (1 - Math.max(0, v) / top) * (H - T - 6 - B);
  return <div className="chart" ref={box}>
    <svg viewBox={`0 0 ${W} ${H}`} height={H} role="group" aria-label="Spending by month">
      {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={W - 8} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{shortRupees(t)}</text></g>)}
      {list.map((m, i) => { const cx = L + band * (i + 0.5), h = y(0) - y(m.spent), r = Math.min(4, h), name = monthName(m.month, true); return <g key={m.month} style={{ cursor: 'pointer' }} onClick={() => choose(sel === m.month ? null : m.month)}><title>{`${monthName(m.month)}: ${rupees(m.spent)}`}</title><rect x={cx - band / 2} y={0} width={band} height={H} fill="transparent" />
        {h > 0 && <path fill={color(m.month)} opacity={!sel || sel === m.month ? 1 : 0.3} d={`M${cx - wide / 2} ${y(0)}V${y(m.spent) + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z`} />}
        {(year ? sel === m.month : true) && m.spent > 0 && <text x={cx} y={y(m.spent) - 6} textAnchor="middle" style={{ fill: 'var(--ink)', fontWeight: 650 }}>{shortRupees(m.spent)}</text>}
        <text x={cx} y={H - 5} textAnchor="middle">{year && band < 30 ? name[0] : name}</text></g>; })}
    </svg>
  </div>;
}
