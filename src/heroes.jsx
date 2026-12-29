import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rupees, shortRupees } from '../shared/money.js';
import { monthName, dayName } from '../shared/dates.js';
import { useLoad, useApp, go, Link, Icon, Waves, Count, offQuery } from './lib.jsx';

/**
 * The top of the dashboard, drawn once for each look.
 * Every one gets the same props and shows the same figures: s is the month's summary, pick the month buttons, say the sentence comparing it with last month.
 * `owns` names the parts of the dashboard a look draws itself, so they are not shown twice.
 */
export const KINDS = [['flat', 'Flat'], ['normal', 'Normal'], ['extra', 'Extra'], ['unsorted', 'No category']];
export const kindsOf = (s) => KINDS.filter(([k]) => s.now[k] > 0);
export const num = (p) => rupees(p).replace('₹', '');
export const dayTotal = (d) => KINDS.reduce((n, [k]) => n + Math.max(0, d[k]), 0);
export const goKind = (k) => go(`/payments?group=${k}`);
export const change = (now, was) => { if (!(was > 0)) return 'New'; const p = Math.round(((now - was) / was) * 100); return p === 0 ? 'Same' : `${p > 0 ? '▲' : '▼'} ${Math.abs(p)}%`; };

/** One or two huge days (rent) would flatten the rest, so bars stop at a round amount a little above the third biggest day. Taller ones are broken and labelled. */
export function dayTop(days) {
  const a = days.map(dayTotal).sort((x, y) => y - x), want = Math.max((a[2] || 0) * 1.12, a[0] / 6, 10000);
  if (a[0] <= want * 1.4) return Math.max(a[0], 10000);
  const p = 10 ** Math.floor(Math.log10(want)); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => k >= want);
}
export function useSize() {
  const ref = useRef(null), [z, set] = useState([0, 0]);
  useLayoutEffect(() => { const el = ref.current, f = () => set([Math.round(el.clientWidth), Math.round(el.clientHeight)]), r = new ResizeObserver(f); f(); r.observe(el); return () => r.disconnect(); }, []);
  return [ref, z[0], z[1]];
}
/** Spending by category, biggest first, with the small ones gathered so every shape has room for its words. */
export function useParts(s, base, most) {
  return useMemo(() => {
    const list = s.categories.filter((c) => c.now > 0 && ['flat', 'normal', 'extra', 'unsorted'].includes(c.bucket)).map((c) => { const k = base.categories.find((x) => x.id === c.id); return { key: c.id || c.bucket, name: k?.name || 'Not sorted yet', icon: k?.icon || '❔', g: c.bucket, v: c.now, n: c.n, was: s.current ? c.beforeCut : c.before, to: c.id ? `/payments?category=${c.id}` : `/payments?group=${c.bucket}&category=none` }; }).sort((a, b) => b.v - a.v);
    const whole = list.reduce((n, c) => n + c.v, 0), big = most > 50 ? list : list.filter((c, i) => i < most && c.v > whole * 0.028), rest = list.slice(big.length);
    if (rest.length === 1) big.push(rest[0]); else if (rest.length) big.push({ key: 'rest', name: `${rest.length} more`, icon: '➕', g: 'rest', v: rest.reduce((n, c) => n + c.v, 0), n: rest.reduce((n, c) => n + c.n, 0), was: rest.reduce((n, c) => n + c.was, 0), to: '/payments?direction=out' });
    return big.sort((a, b) => b.v - a.v);
  }, [s, base, most]);
}
/** The same list, kept in its groups: flat, normal, extra and no category. */
export function useGroups(s, base, most) {
  const all = useParts(s, base, 99);
  return useMemo(() => kindsOf(s).map(([k, t]) => { const list = all.filter((c) => c.g === k), cut = list.length > most ? most - 1 : most, rest = list.slice(cut); return { k, t, v: s.now[k], list: rest.length ? [...list.slice(0, cut), { key: `${k}-rest`, name: `${rest.length} more`, icon: '➕', g: k, v: rest.reduce((n, c) => n + c.v, 0), n: rest.reduce((n, c) => n + c.n, 0), was: rest.reduce((n, c) => n + c.was, 0), to: `/payments?group=${k}` }] : list }; }), [s, all, most]);
}
export function useWide(at = 960) {
  const q = `(min-width: ${at}px)`, [wide, set] = useState(() => matchMedia(q).matches);
  useLayoutEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return wide;
}
/** Spending against the month before, by the same day. Null when there is nothing to compare with. */
export const against = (s) => { const then = s.current ? s.beforeSoFar.spent : s.before.spent; return then > 0 ? Math.round(((s.now.spent - then) / then) * 100) : null; };
export const Keys = ({ s }) => <div className="keys">{kindsOf(s).map(([k, t]) => <button key={k} style={{ '--c': `var(--${k})` }} onClick={() => goKind(k)}><i />{t} <b>{rupees(s.now[k])}</b></button>)}</div>;
export const Broken = ({ s, top }) => (s.days.some((d) => dayTotal(d) > top) ? <p className="broken">A day over {rupees(top)} is cut short, so its amount is written.</p> : null);
export const Todo = ({ todo, children }) => (todo ? <Link to="/label" className="h-todo">{children}<span><b>{todo.title}</b><small>{todo.text}</small></span><Icon name="right" /></Link> : null);
const Fig = ({ to, name, v, sign }) => <Link to={to}><small>{name}</small><b className="num"><Count value={v} sign={sign} /></b></Link>;
export const Figures = ({ s }) => <div className="h-figs"><Fig to="/payments?group=earning" name="Earned" v={s.now.earned} /><Fig to="/payments?group=invest" name="Invested" v={s.now.invested} /><Fig to="/payments" name="Saved" v={s.now.saved} /></div>;

// ---- Classic ----
function Classic({ s, pick, say }) {
  const whole = kindsOf(s).reduce((n, [k]) => n + s.now[k], 0);
  return <section className="hero"><Waves />{pick}<div className="lead">You spent</div><div className="big"><Count value={s.now.spent} /></div><p>{say}</p>
    {whole > 0 && <><div className="split" aria-hidden="true">{kindsOf(s).map(([k]) => <i key={k} style={{ '--c': `var(--${k})`, flex: s.now[k] / whole }} />)}</div><Keys s={s} /></>}</section>;
}

// ---- Colour blocks: the area of each tile is its share of the month ----
function tree(list, x, y, w, h, out = []) {
  if (!list.length) return out;
  const sum = list.reduce((n, c) => n + c.v, 0), side = Math.min(w, h), area = w * h; let row = [], best = Infinity, i = 0;
  for (; i < list.length; i++) { const t = [...row, list[i]], thick = ((t.reduce((n, c) => n + c.v, 0) / sum) * area) / side, worst = Math.max(...t.map((c) => { const l = ((c.v / sum) * area) / thick; return Math.max(l / thick, thick / l); })); if (worst > best) break; best = worst; row = t; }
  const thick = ((row.reduce((n, c) => n + c.v, 0) / sum) * area) / side; let p = 0;
  for (const c of row) { const l = ((c.v / sum) * area) / thick; out.push(w >= h ? { c, x, y: y + p, w: thick, h: l } : { c, x: x + p, y, w: l, h: thick }); p += l; }
  return w >= h ? tree(list.slice(i), x + thick, y, w - thick, h, out) : tree(list.slice(i), x, y + thick, w, h - thick, out);
}
export const PETAL = { flat: [4, 'M50 50 32 20 50 2 68 20z'], normal: [8, 'M50 50C38 34 42 12 50 3c8 9 12 31 0 47z'], extra: [12, 'M50 50 45 10 50 1l5 9z'], unsorted: [6, 'M43 16a7 7 0 1 0 14 0 7 7 0 1 0-14 0'], sun: [16, 'M50 50 43 12 50 0l7 12z'] };
export const Wheel = ({ k }) => (PETAL[k] ? <svg className={`wheel ${k}`} viewBox="0 0 100 100" aria-hidden="true"><g>{Array.from({ length: PETAL[k][0] }, (_, i) => <path key={i} transform={`rotate(${(360 / PETAL[k][0]) * i} 50 50)`} d={PETAL[k][1]} />)}</g></svg> : null);
function Blocks({ s, base, pick, say, todo }) {
  const [box, W, H] = useSize(), wide = W > 520, parts = useParts(s, base, wide ? 11 : 8), top = Math.max(...s.days.map(dayTotal), 1), best = s.days.map(dayTotal).indexOf(top) + 1;
  return <section className="h-blocks">
    <div className="b-left"><div className="b-tile b-spent"><Wheel k="sun" />{pick}<div><div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div></div>
      <div className="b-three">{[['Earned', s.now.earned, 'earned', '/payments?group=earning'], ['Saved', s.now.saved, 'saved', '/payments'], ['Invested', s.now.invested, 'invested', '/payments?group=invest']].map(([n, v, c, to], i) => <Link key={n} to={to} className={`b-tile b-${c}`} style={{ animationDelay: `${150 + i * 80}ms` }}><span>{n}</span><b className="num"><Count value={v} /></b></Link>)}</div>
      <Todo todo={todo}><Icon name="tag" /></Todo></div>
    <div className="b-map" ref={box} hidden={!parts.length}>{W > 0 && tree(parts, 0, 0, W, H).map(({ c, x, y, w, h }, i) => { const f = Math.min(w / 5, h / 2.8, wide ? 56 : 46), n = Math.max(12, Math.min(wide ? 18 : 16, w / 6.4)); return <Link key={c.key} to={c.to} className="b-tile b-part" aria-label={`${c.name}: ${rupees(c.v)}`} style={{ '--c': `var(--${c.g})`, left: x, top: y, width: w, height: h, animationDelay: `${240 + i * 60}ms` }}><Wheel k={c.g} /><span style={{ fontSize: n }}>{w < 74 || h < 62 ? c.icon : c.name}</span><span><b className="num" style={{ fontSize: Math.max(14, f) }}>{w < 74 ? shortRupees(c.v) : num(c.v)}</b>{h > 104 && w > 74 && <small>{change(c.v, c.was)}</small>}</span></Link>; })}</div>
    <div className="b-days" hidden={!parts.length}><b>Day by day</b> {top > 1 && <small>The tallest is {dayName(`${s.month}-${String(best).padStart(2, '0')}`)}, {rupees(top)}</small>}<div className="b-bars" aria-hidden="true">{s.days.map((d, i) => <div key={i} style={{ animationDelay: `${500 + i * 20}ms` }}>{KINDS.map(([k]) => (d[k] > 0 ? <i key={k} style={{ background: `var(--${k})`, height: `${(d[k] / top) * 100}%` }} /> : null))}</div>)}</div></div>
  </section>;
}
Blocks.owns = ['tiles', 'todo'];

// ---- Month dial ----
function Dial({ s, pick, say, todo }) {
  const R0 = 98, R1 = 170, top = dayTop(s.days), n = s.days.length, st = (2 * Math.PI) / n, at = (r, a) => [200 + r * Math.sin(a), 200 - r * Math.cos(a)], pt = (r, a) => at(r, a).map((v) => v.toFixed(2)).join(' ');
  const seg = (a, b, r1, r2) => `M${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r2, b)}A${r2} ${r2} 0 0 0 ${pt(r2, a)}Z`, Txt = ({ r, a, children, ...p }) => { const [x, y] = at(r, a); return <text x={x} y={y + 4} textAnchor="middle" {...p}>{children}</text>; };
  const done = s.current ? s.day : n;
  return <section className="h-dial"><div className="d-left"><div className="d-face"><svg viewBox="0 0 400 400" role="img" aria-label={`Spending on each day of ${monthName(s.month)}, drawn around a circle`}>
      {[0.5, 1].map((k) => <circle key={k} cx="200" cy="200" r={R0 + (R1 - R0) * k} className="d-ring" />)}
      {s.days.map((d, i) => { const a = st * i + st * 0.11, b = st * (i + 1) - st * 0.11, m = (a + b) / 2, t = dayTotal(d), k = t > top ? top / t : 1; let v = 0; return <g key={i}><g className="d-ray" style={{ animationDelay: `${180 + i * 30}ms` }}>
        {!t && <path d={seg(a, b, R0, R0 + 2)} className="d-none" />}{KINDS.map(([g]) => { if (!(d[g] > 0)) return null; const r1 = R0 + ((R1 - R0) * v * k) / top; v += d[g]; return <path key={g} d={seg(a, b, r1, Math.max(r1 + 1.2, R0 + ((R1 - R0) * v * k) / top))} fill={`var(--${g})`} />; })}
        {t > top && <><path d={seg(a - 0.02, b + 0.02, R1 - 15, R1 - 12)} className="d-cut" /><path d={seg(a - 0.02, b + 0.02, R1 - 9, R1 - 6)} className="d-cut" /><Txt r={R1 + 13} a={m} className="d-over">{shortRupees(t)}</Txt></>}</g>
        {[1, 8, 15, 22, 29].includes(i + 1) && t <= top && <Txt r={R1 + 14} a={m}>{i + 1}</Txt>}</g>; })}
      <circle cx="200" cy="200" r={R0 - 9} className="d-track" />{done > 0 && <path className="draw d-hand" pathLength="1" d={done >= n ? `M200 ${200 - R0 + 9}A${R0 - 9} ${R0 - 9} 0 1 1 199.900 ${200 - R0 + 9}` : `M${pt(R0 - 9, 0)}A${R0 - 9} ${R0 - 9} 0 ${done > n / 2 ? 1 : 0} 1 ${pt(R0 - 9, st * done)}`} />}
    </svg><div className="d-mid">{pick}<div className="big"><Count value={s.now.spent} /></div><small>spent</small></div></div></div>
    <div className="d-right"><p className="d-say">{say}</p><Keys s={s} /><Broken s={s} top={top} /><Figures s={s} /><Todo todo={todo} /></div></section>;
}
Dial.owns = ['tiles', 'todo'];

// ---- Passbook ----
function Passbook({ s, base, pick, say, todo, where }) {
  const wide = useWide();
  const p = s.current ? s.beforeSoFar.spent : s.before.spent, more = s.now.spent - p, pc = p > 0 ? Math.abs(Math.round((more / p) * 100)) : null, Line = ({ n, v, c, sign }) => <div className="p-line"><span>{n}</span><i /><b className={c}>{sign}{num(v)}</b></div>;
  return <section className="h-book"><div className="p-page">{pick}<div className="p-sum"><div className="lead">Spent this month</div><div className="big num"><Count value={s.now.spent} /></div>{pc !== null && <div className="p-stamp" aria-hidden="true"><b>{pc}%</b>{more >= 0 ? 'more than' : 'less than'}<br />{monthName(s.prev).split(' ')[0]}</div>}<p>{say}</p></div>
      <div className="p-lines"><Line n="Earned" v={s.now.earned} c="in" sign="+" /><Line n="Spent" v={s.now.spent} c="out" sign="−" /><Line n="Invested" v={s.now.invested} sign="−" /><div className="p-line p-total"><b>Saved</b><i /><b>{num(s.now.saved)}</b></div></div>
      <Todo todo={todo}><Icon name="tag" /></Todo>{where}</div>{wide && <Latest s={s} base={base} />}</section>;
}
/** The right-hand page: payments line by line. Only an open book on a wide screen has one. */
function Latest({ s, base }) {
  const { off } = useApp(), { data } = useLoad(`/entries?month=${s.month}${offQuery(off)}`), list = (data || []).filter((e) => e.bucket !== 'none').slice(0, 30);
  return <div className="p-page p-right"><div className="p-row p-th"><span>Date</span><span>Particulars</span><span>Out</span><span>In</span></div>{list.map((e, i) => { const c = base.categories.find((x) => x.id === e.category_id); return <button key={e.id} className="p-row" onClick={() => go(`/payments?open=${e.id}`)} style={{ '--c': `var(--${c?.grp || (e.direction === 'in' ? 'earning' : 'unsorted')})`, animationDelay: `${i * 35}ms` }}><span>{list[i - 1]?.date === e.date ? '' : dayName(e.date).split(', ')[1]}</span><span><em>{e.label || 'Add a label'}</em></span><b className="out">{e.direction === 'out' ? num(e.remaining) : ''}</b><b className="in">{e.direction === 'in' ? num(e.remaining) : ''}</b></button>; })}<Link to="/payments" className="textbtn">See all payments</Link></div>;
}
Passbook.owns = ['tiles', 'todo', 'where'];

// ---- Rupee: engraved line patterns made from circles rolling on circles ----
export const petals = (n, a, b, turn = 0) => { let p = ''; for (let i = 0; i <= 720; i++) { const t = (i / 720) * 2 * Math.PI, r = a + b * Math.cos(n * t + turn); p += `${i ? 'L' : 'M'}${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t)).toFixed(1)}`; } return `${p}Z`; };
const ROSE = [...Array.from({ length: 9 }, (_, i) => petals(12, 86 - i * 3.4, 9 - i * 0.5, (i * Math.PI) / 9)), ...Array.from({ length: 6 }, (_, i) => petals(18, 53 - i * 2, 5, (i * Math.PI) / 6))];
const Rosette = ({ children }) => <svg className="r-rose" viewBox="-100 -100 200 200" aria-hidden="true"><g>{ROSE.map((d, i) => <path key={i} d={d} pathLength="1" style={{ animationDelay: `${i * 60}ms` }} />)}</g>{children}</svg>;
function band(y, amp, len, shift) { let p = ''; for (let x = 0; x <= 800; x += 4) p += `${x ? 'L' : 'M'}${x} ${(y + amp * Math.sin((x / len) * 2 * Math.PI + shift) * (0.55 + 0.45 * Math.sin(x / 90))).toFixed(1)}`; return p; }
const LINES = Array.from({ length: 26 }, (_, i) => band(10 + i * 8, 15, 210, i * 0.26));
function Rupee({ s, pick, say }) {
  const whole = kindsOf(s).reduce((n, [k]) => n + s.now[k], 0);
  return <section className="h-rupee"><div className="r-note"><svg className="r-lines" viewBox="0 0 800 220" preserveAspectRatio="none" aria-hidden="true">{LINES.map((d, i) => <path key={i} d={d} />)}</svg><div className="r-micro" aria-hidden="true">{'my expense diary '.repeat(30)}</div>
      {pick}<div className="r-body"><div className="r-seal"><Rosette><text y="24" textAnchor="middle">₹</text></Rosette></div><div><div className="lead">Spent in {monthName(s.month).split(' ')[0]}</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div></div><div className="r-micro" aria-hidden="true">{'my expense diary '.repeat(30)}</div></div>
    {whole > 0 && <div className="r-small">{kindsOf(s).map(([k, t], i) => <button key={k} style={{ '--c': `var(--${k})`, animationDelay: `${300 + i * 90}ms` }} onClick={() => goKind(k)}><svg viewBox="-60 -60 120 120" aria-hidden="true">{[0, 1, 2, 3].map((j) => <path key={j} d={petals(8 + i * 2, 44 - j * 6, 9, (j * Math.PI) / 4)} />)}</svg><span>{t}</span><b className="num">{rupees(s.now[k])}</b><small>{Math.round((s.now[k] / whole) * 100)}% of spending</small></button>)}</div>}</section>;
}

// ---- Executive: how what was earned became what was saved ----
function Executive({ s, pick, say, todo }) {
  const [box, W] = useSize(), H = W > 620 ? 250 : 220, n = s.now, steps = [['Earned', n.earned, 'earning', '/payments?group=earning'], ...kindsOf(s).map(([k, t]) => [k === 'unsorted' ? (W > 620 ? t : 'Other') : t, -n[k], k, `/payments?group=${k}`]), ...(n.invested > 0 ? [['Invested', -n.invested, 'invest', '/payments?group=invest']] : []), ['Saved', n.saved, 'saved', '/payments']];
  const lows = []; let run = 0; const bars = steps.map(([t, v, k, to], i) => { const from = i === steps.length - 1 ? 0 : run, end = from + v; if (i < steps.length - 1) run = end; lows.push(from, end); return { t, v, k, to, from, end }; });
  const hi = Math.max(...lows, 1), lo = Math.min(...lows, 0), T = 26, B = 24, y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B), bw = W / bars.length;
  const Kpi = ({ name, v, was, to, good }) => { const d = v - was; return <Link to={to}><small>{name}</small><b className="num"><Count value={v} /></b><span className={d === 0 ? '' : (d > 0) === good ? 'in' : 'out'}>{was ? (d === 0 ? 'Same as last month' : `${d > 0 ? '+' : '−'}${rupees(Math.abs(d))}`) : 'Nothing last month'}</span></Link>; };
  return <section className="h-exec card"><div className="e-head">{pick}<div><div className="lead">Total spending</div><div className="big num"><Count value={n.spent} /></div><p>{say}</p></div></div>
    <div className="e-chart" ref={box} hidden={!lows.some((v) => v)}>{W > 0 && <svg width={W} height={H} role="img" aria-label={bars.map((b) => `${b.t} ${rupees(Math.abs(b.v))}`).join(', ')}><line x1="0" x2={W} y1={y(0)} y2={y(0)} className="e-base" />{bars.map((b, i) => { const x = i * bw + bw * 0.13, w = bw * 0.74, y1 = y(Math.max(b.from, b.end)), h = Math.max(2, Math.abs(y(b.from) - y(b.end))); return <g key={b.t} onClick={() => go(b.to)} style={{ cursor: 'pointer' }}><rect x={i * bw} y="0" width={bw} height={H} fill="transparent" />{i < bars.length - 1 && <line x1={x + w} x2={x + bw} y1={y(b.end)} y2={y(b.end)} className="e-link" />}<rect className="e-bar" x={x} y={y1} width={w} height={h} fill={b.k === 'saved' ? (b.v < 0 ? 'var(--out-fill)' : 'var(--ink)') : `var(--${b.k})`} style={{ animationDelay: `${i * 90}ms` }} /><text x={x + w / 2} y={y1 - 7} textAnchor="middle" className="e-v">{b.v < 0 && i < bars.length - 1 ? '−' : ''}{shortRupees(Math.abs(b.v))}</text><text x={x + w / 2} y={H - 6} textAnchor="middle">{b.t}</text></g>; })}</svg>}</div>
    <div className="e-kpis"><Kpi name="Earned" v={n.earned} was={s.before.earned} to="/payments?group=earning" good /><Kpi name="Invested" v={n.invested} was={s.before.invested} to="/payments?group=invest" good /><Kpi name="Saved" v={n.saved} was={s.before.saved} to="/payments" good /></div><Todo todo={todo} /></section>;
}
Executive.owns = ['tiles', 'todo'];

// ---- Morning paper ----
function Paper({ s, pick, say, nothing }) {
  const then = s.current ? s.beforeSoFar.spent : s.before.spent, d = s.now.spent - then, pc = then > 0 ? Math.round((d / then) * 100) : null, whole = kindsOf(s).reduce((n, [k]) => n + s.now[k], 0);
  const head = nothing ? 'No payments yet for this month' : pc === null ? `Spending stands at ${rupees(s.now.spent)}` : pc === 0 ? `Spending holds steady at ${rupees(s.now.spent)}` : `Spending ${pc > 0 ? 'rises' : 'falls'} ${Math.abs(pc)}% to ${rupees(s.now.spent)}`;
  return <section className="h-paper"><div className="n-mast"><span>Your money, every month</span><strong>My Expense Diary</strong><span>{dayName(s.today)} {s.today.slice(0, 4)}</span></div>{pick}<h2 className="n-head">{head}</h2><p className="n-lede">{say}</p>
    {whole > 0 && <figure><div className="split" aria-hidden="true">{kindsOf(s).map(([k]) => <i key={k} style={{ '--c': `var(--${k})`, flex: s.now[k] / whole }} />)}</div><figcaption><Keys s={s} /></figcaption></figure>}
    <div className="n-cols">{s.findings.slice(0, 6).map((f) => <article key={f.title}><h3>{f.title}</h3><p>{f.text}</p></article>)}</div></section>;
}
Paper.owns = ['finds'];

// ---- Palace: four windows that fill with colour ----
const ARCH = 'M8 200V92C8 78 14 74 20 70C20 56 28 48 38 46C40 32 48 26 60 14C72 26 80 32 82 46C92 48 100 56 100 70C106 74 112 78 112 92V200Z';
function Palace({ s, pick, say }) {
  const top = Math.max(...KINDS.map(([k]) => s.now[k]), 1);
  return <section className="h-palace"><svg className="l-jali" aria-hidden="true"><defs><pattern id="jali" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M18 2 23 13 34 18 23 23 18 34 13 23 2 18 13 13zM0 0l5 5M36 0l-5 5M0 36l5-5M36 36l-5-5" fill="none" stroke="currentColor" strokeWidth="1.100" /></pattern></defs><rect width="100%" height="100%" fill="url(#jali)" /></svg>
    <div className="l-text">{pick}<div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div>
    <div className="l-row">{KINDS.map(([k, t], i) => { const f = Math.max(0, s.now[k]) / top, y = 200 - f * 178; return <button key={k} onClick={() => goKind(k)} style={{ '--c': `var(--${k})` }}><svg viewBox="0 0 120 214" aria-hidden="true"><clipPath id={`arch-${k}`}><path d={ARCH} /></clipPath><path d={ARCH} className="l-in" /><g clipPath={`url(#arch-${k})`}><g className="l-fill" style={{ animationDelay: `${200 + i * 130}ms` }}>{f > 0 && <><path d={`M-120 ${y}q30 -9 60 0t60 0t60 0t60 0t60 0V220H-120Z`} fill="var(--c)" className="l-wave" /></>}</g></g><path d={ARCH} className="l-gold" /><path d="M60 2l4 7-4 7-4-7z" className="l-tip" /><path d="M2 206h116M6 211h108" className="l-gold" /></svg><span>{t}</span><b className="num">{rupees(s.now[k])}</b></button>; })}</div></section>;
}

// ---- City skyline ----
function Skyline({ s, pick, say }) {
  const [box, W] = useSize(), H = W > 700 ? 230 : 190, top = dayTop(s.days), n = s.days.length, bw = W / n, max = H - 34, wide = W > 700;
  return <section className="h-sky"><div className="y-sun" aria-hidden="true" /><div className="y-text">{pick}<div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div>
    <div className="y-city" ref={box}>{W > 0 && <svg width={W} height={H} role="img" aria-label={`Each building is one day of ${monthName(s.month)}. Taller means more was spent.`}>
      <path className="y-far" d={`M0 ${H}${Array.from({ length: 24 }, (_, i) => `V${H - 34 - ((i * 37) % 53)}H${((i + 1) * W) / 24}`).join('')}V${H}Z`} />
      {s.days.map((d, i) => { const t = dayTotal(d), k = Math.min(1, t / top), h = Math.max(t ? 5 : 2, k * max), x = i * bw + bw * 0.08, w = bw * 0.84; let v = 0; const cols = wide ? 3 : 2, ww = w / (cols * 2 + 1), rows = Math.floor((h - 6) / 9);
        return <g key={i} className="y-b" style={{ animationDelay: `${120 + i * 28}ms` }}>{t > top && <path d={`M${x + w / 2} ${H - h}v-12`} className="y-mast" />}{KINDS.map(([g]) => { if (!(d[g] > 0)) return null; const y1 = H - (v / t) * h; v += d[g]; const y2 = H - (v / t) * h; return <rect key={g} x={x} y={y2} width={w} height={Math.max(1, y1 - y2 + 0.5)} fill={`var(--${g})`} />; })}{!t && <rect x={x} y={H - 2} width={w} height="2" className="y-flat" />}
          {Array.from({ length: Math.max(0, rows) * cols }, (_, q) => { const r = Math.floor(q / cols), c = q % cols; return (i * 7 + r * 5 + c * 3) % 4 ? <rect key={q} x={x + ww * (c * 2 + 1)} y={H - h + 6 + r * 9} width={ww} height="4" className="y-win" /> : null; })}
          {t > top && <text x={Math.min(W - 18, Math.max(18, x + w / 2))} y={H - h - 16} textAnchor="middle">{shortRupees(t)}</text>}</g>; })}</svg>}</div>
    <div className="y-axis" aria-hidden="true">{[1, 8, 15, 22, n].map((d) => <span key={d} style={{ left: `${((d - 0.5) / n) * 100}%` }}>{d}</span>)}</div><div className="y-foot"><Keys s={s} /><Broken s={s} top={top} /></div></section>;
}

// ---- Kite festival: the area of each kite is what the category cost ----
function pack(list, W, H) {
  const max = Math.max(...list.map((c) => c.v), 1), aim = [[0.3, 0.42], [0.72, 0.36], [0.5, 0.74], [0.86, 0.7], [0.12, 0.76], [0.52, 0.2], [0.94, 0.3], [0.08, 0.2]];
  for (let k = Math.min(H * 0.47, W * 0.3); k > 14; k *= 0.95) {
    const out = [];
    for (const [i, c] of list.entries()) { const r = Math.max(20, k * Math.sqrt(c.v / max)); let best = null; for (let x = r + 3; x <= W - r - 3; x += 9) for (let y = r + 3; y <= H - r - 14; y += 9) { if (out.some((o) => Math.abs(o.x - x) / (o.r + r + 5) + Math.abs(o.y - y) / (o.r + r + 5) < 1)) continue; const [ax, ay] = aim[i % aim.length], d = (x - ax * W) ** 2 + (y - ay * H) ** 2; if (!best || d < best.d) best = { d, x, y }; } if (!best) break; out.push({ c, r, x: best.x, y: best.y }); }
    if (out.length === list.length) return out;
  }
  return [];
}
function Kites({ s, base, pick, say }) {
  const [box, W] = useSize(), H = W > 700 ? 330 : 320, parts = useParts(s, base, W > 700 ? 7 : 6), spots = useMemo(() => (W ? pack(parts, W, H) : []), [parts, W, H]);
  return <section className="h-kites"><div className="k-cloud" aria-hidden="true" /><div className="k-cloud two" aria-hidden="true" /><div className="k-text">{pick}<div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p></div>
    <div className="k-sky" ref={box} hidden={!parts.length}>{W > 0 && <svg width={W} height={H} role="group" aria-label="Your biggest costs. A bigger kite cost more.">{spots.map(({ c, r, x, y }, i) => <path key={c.key} className="k-line" d={`M${x} ${y + r * 0.7}C${x} ${y + r + 60} ${W * 0.5 + (x - W / 2) * 0.3} ${H - 30} ${W / 2 + (i - spots.length / 2) * 5} ${H + 4}`} />)}
      {spots.map(({ c, r, x, y }, i) => { const text = r > 47 ? num(c.v) : shortRupees(c.v), name = c.g === 'unsorted' ? 'Unsorted' : c.name.length * 6.4 < r * 1.22 ? c.name : c.name.split(/ and |,| /)[0]; return <g key={c.key} transform={`translate(${x} ${y})`} role="link" tabIndex={0} aria-label={`${c.name}: ${rupees(c.v)}`} onClick={() => go(c.to)} onKeyDown={(e) => e.key === 'Enter' && go(c.to)} style={{ cursor: 'pointer' }}><g className="k-fly" style={{ animationDelay: `${120 + i * 110}ms, ${i * -0.7}s` }}><path d={`M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`} fill={`var(--${c.g})`} /><path d={`M0 ${-r}L${r} 0H${-r}Z`} fill="#fff" opacity=".22" /><path d={`M0 ${-r}V${r}M${-r} 0Q0 ${-r * 0.95} ${r} 0`} className="k-stick" /><path d={`M0 ${r}l${-r * 0.2} ${r * 0.26}h${r * 0.4}z`} fill={`var(--${c.g})`} />
        {r > 39 ? <><text y={-1} textAnchor="middle" className="k-n" style={{ fontSize: Math.min(15, r / 4) }}>{name}</text><text y={Math.min(20, r * 0.34)} textAnchor="middle" className="num k-v" style={{ fontSize: Math.min(25, r / 2.9) }}>{text}</text></> : <><text y={1} textAnchor="middle" style={{ fontSize: r * 0.5 }}>{c.icon}</text><text y={r * 0.42} textAnchor="middle" className="num k-v" style={{ fontSize: Math.max(10.5, r * 0.34) }}>{text}</text></>}</g></g>; })}</svg>}</div><div className="k-foot"><Keys s={s} /></div></section>;
}

export const HEROES = { classic: Classic, blocks: Blocks, dial: Dial, passbook: Passbook, rupee: Rupee, executive: Executive, paper: Paper, palace: Palace, skyline: Skyline, kites: Kites };

// The other looks are fetched, with their styles and fonts, only when one of them is chosen.
const LATER = {
  metro: () => import('./looks/metro.jsx'), scoreboard: () => import('./looks/scoreboard.jsx'), masala: () => import('./looks/masala.jsx'), marigold: () => import('./looks/marigold.jsx'), truck: () => import('./looks/truck.jsx'),
  stars: () => import('./looks/stars.jsx'), trail: () => import('./looks/trail.jsx'), terminal: () => import('./looks/terminal.jsx'), wallet: () => import('./looks/wallet.jsx'), words: () => import('./looks/words.jsx'),
};
/** Resolves once a look can be drawn. Fails when it could not be fetched. */
export const ready = async (id) => { if (!HEROES[id] && LATER[id]) HEROES[id] = (await LATER[id]()).default; };
