import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { rupees } from '../shared/money.js';
import { dayName, addMonths } from '../shared/dates.js';
import { findPayments } from '../shared/find.js';
import { byPerson } from '../shared/dues.js';
import { useApp, useLoad, useAction, api, Seg, Switch, Loading, BankFilter, Top, offQuery, Icon } from './lib.jsx';
import { MonthPick } from './Home.jsx';

/**
 * Drag money in onto an expense and the two cancel. Works with a finger, a mouse, or two taps.
 * The tray scrolls sideways, so any downward pull is a drag (touch-action: pan-x hands those moves to us).
 */
function useDrag(onDrop) {
  const [drag, setDrag] = useState(null), ref = useRef(null), over = useRef(null), ghost = useRef(null), drop = useRef(onDrop);
  useEffect(() => { drop.current = onDrop; });
  const mark = (el) => { if (over.current === el) return; over.current?.classList.remove('over'); el?.classList.add('over'); over.current = el; };
  const start = (e, item) => {
    if (e.button) return;
    const el = e.currentTarget, r = el.getBoundingClientRect();
    ref.current = { item, el, id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, live: false, mouse: e.pointerType === 'mouse' };
  };
  useEffect(() => {
    let raf = 0, scroll = 0;
    const tick = () => { if (ref.current?.live) { if (scroll) window.scrollBy(0, scroll); raf = requestAnimationFrame(tick); } };
    const move = (e) => {
      const d = ref.current; if (!d || e.pointerId !== d.id) return;
      if (!d.live) {
        const x = Math.abs(e.clientX - d.x), y = e.clientY - d.y;
        if (Math.hypot(x, y) < 7) return;
        if (!d.mouse && y < x) { ref.current = null; return; }
        d.live = true; setDrag(d.item); navigator.vibrate?.(8); raf = requestAnimationFrame(tick);
      }
      e.preventDefault();
      if (ghost.current) ghost.current.style.transform = `translate(${e.clientX - d.dx}px, ${e.clientY - d.dy}px)`;
      const h = window.innerHeight; scroll = e.clientY > h - 110 ? 11 : e.clientY < 90 ? -11 : 0;
      mark(document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]') || null);
    };
    const end = (e) => {
      const d = ref.current; if (!d || e.pointerId !== d.id) return;
      const hit = d.live && e.type === 'pointerup' ? over.current : null;
      if (d.live) { const stop = (c) => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', stop, true), 60); }
      mark(null); ref.current = null; scroll = 0; cancelAnimationFrame(raf); setDrag(null);
      if (hit) drop.current(d.item, hit.dataset.drop);
    };
    const hold = (e) => { if (ref.current?.live) e.preventDefault(); };
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); window.addEventListener('touchmove', hold, { passive: false });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); window.removeEventListener('touchmove', hold); cancelAnimationFrame(raf); };
    // Set up once: redrawing the screen mid-drag must not stop the page from scrolling under the finger.
  }, []);
  const float = (node) => drag && createPortal(<div className="ghost" ref={(el) => { ghost.current = el; const d = ref.current; if (el && d && !el.style.transform) el.style.transform = `translate(${d.x - d.dx}px, ${d.y - d.dy}px)`; }} style={{ width: ref.current?.w }}>{node(drag)}</div>, document.body);
  return { drag, start, float };
}

const year = String(new Date().getFullYear()), dayYear = (d) => `${dayName(d)}${d.slice(0, 4) === year ? '' : ` ${d.slice(0, 4)}`}`;
const Coin = ({ e }) => <><b>{e.label || e.vpa || 'No name'}</b><div className="num">+{rupees(e.remaining)}</div><small>{dayYear(e.date)}</small></>;

export function Match({ query }) {
  const { base, off, month, setMonth, say } = useApp(), [run, busy] = useAction();
  const { data: now, error } = useLoad(`/entries?month=${month}${offQuery(off)}`), { data: old } = useLoad(`/entries?month=${addMonths(month, -1)}${offQuery(off)}`);
  const [held, setHeld] = useState(query.get('in')), [show, setShow] = useState('pay'), [boom, setBoom] = useState(null), want = query.get('out');
  // A search looks at every month, because money can come back long after it was spent.
  const [text, setText] = useState(''), find = useDeferredValue(text.trim()), [every, setEvery] = useState(false), { data: all, error: lost } = useLoad(find || want || every ? `/entries?direction=out${offQuery(off)}` : null);
  const { data: owed, error: noDues } = useLoad('/dues'), { data: came } = useLoad(want || every ? `/entries?direction=in${offQuery(off)}` : null);
  // Opened from one expense: that expense stays on top, and all the money that came in after it can be chosen.
  const wanted = want && all?.find((e) => e.id === want), once = (l) => [...new Map(l.map((e) => [e.id, e])).values()];
  const list = once([...(now || []), ...(old || []), ...(every ? [...(all || []), ...(came || [])] : []), ...(wanted ? [wanted, ...(came || []).filter((e) => e.date >= wanted.date)] : [])]), usable = (e) => e.remaining > 0 && e.bucket !== 'none';
  const ins = list.filter((e) => e.direction === 'in' && usable(e) && !e.split_of).sort((a, b) => (wanted ? (b.remaining === wanted.remaining) - (a.remaining === wanted.remaining) : 0) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)), outs = (find ? all || [] : list).filter((e) => e.direction === 'out' && usable(e));
  // Dues are never tied to a month: whatever is still open can be cleared.
  const open = byPerson(owed?.dues || []).map((d) => ({ ...d, label: d.person, payee: d.list.map((x) => x.entry_label).filter(Boolean).join(', '), note: d.list.map((x) => x.note).filter(Boolean).join(', '), amount: d.left, remaining: d.left })), dues = findPayments(open, find, base.categories);
  const join = async (inn, to) => {
    if (busy || !inn) return;
    if (to.startsWith('cat:')) { const c = base.categories.find((x) => x.id === to.slice(4)); if (await run(() => api('PATCH', `/entries/${inn.id}`, { category_id: c.id }))) { say(['flat', 'normal', 'extra', 'invest'].includes(c.grp) ? `Taken out of Earnings. It lowers ${c.name} instead.` : `Moved to ${c.name}.`); setHeld(null); } return; }
    if (to.startsWith('due:')) {
      const d = open.find((x) => x.key === to.slice(4)); if (!d) return;
      const r = await run(() => api('POST', '/dues/clear', { ids: d.ids, entry_id: inn.id })); if (!r) return;
      setHeld(null); setBoom({ a: inn.remaining, b: d.left, left: d.left - inn.remaining }); setTimeout(() => setBoom(null), 1700);
      say(r.left ? `${rupees(r.left)} is still due from ${d.person}.` : `${d.person}'s due is cleared.`, { text: 'Undo', run: () => run(() => api('POST', '/dues/undo', { payments: r.payments }), 'The due is open again.') });
      return;
    }
    const o = outs.find((e) => e.id === to); if (!o) return;
    const r = await run(() => api('POST', '/offsets', { in_id: inn.id, out_id: o.id }));
    if (!r) return;
    setHeld(null); const left = o.remaining - inn.remaining; setBoom({ a: inn.remaining, b: o.remaining, left }); setTimeout(() => setBoom(null), 1700);
    say(left === 0 ? 'They cancel out.' : left > 0 ? `${rupees(left)} of the expense still counts.` : `${rupees(-left)} still counts as earning.`, { text: 'Undo', run: () => run(() => api('DELETE', `/offsets/${r.id}`), 'They count separately again.') });
  };
  const { drag, start, float } = useDrag(join);
  const inn = drag || ins.find((e) => e.id === held);
  // Closest amounts first once something is picked up, then closest dates.
  const sorted = find ? findPayments(outs, find, base.categories) : [...outs].sort((a, b) => (b.id === want) - (a.id === want) || (inn && !drag ? (b.remaining === inn.remaining) - (a.remaining === inn.remaining) : 0) || (a.date < b.date ? 1 : -1));
  const result = (total) => { if (!inn) return null; const left = total - inn.remaining; return <span className={left === 0 ? 'zero' : ''}>{left === 0 ? 'Cancels to ₹0' : left > 0 ? `Leaves ${rupees(left)}` : `Leaves ${rupees(-left)} in`}</span>; };
  const dueRows = <section className="rows" style={{ marginBottom: 12 }}>{dues.map((d) => <button key={d.key} data-drop={`due:${d.key}`} className="row target" style={{ '--c': 'var(--due-fill)' }} onClick={() => (held ? join(ins.find((x) => x.id === held), `due:${d.key}`) : say('Choose the money in first, then tap the due.'))}><div className="badge">🤝</div><div style={{ minWidth: 0 }}><b>{d.person} owes you</b><small><span>{d.list.length > 1 ? `${d.list.length} dues since ${dayYear(d.given_on)}` : `Given ${dayYear(d.given_on)}${d.payee && d.payee !== d.person ? ` for ${d.payee}` : ''}`}</span>{result(d.left)}</small></div><div className="amt num due">{rupees(d.left)}</div></button>)}</section>;
  return <div className="main">
    <Top title="Cancel out" back="/payments" sub="For money you received and passed on, or a friend's share." />
    <BankFilter />
    <Switch on={every} set={(v) => { setEvery(v); setHeld(null); }}>Show old months too</Switch>
    {!every && <MonthPick onpage month={month} set={setMonth} today={base.today} />}
    {!now || (every && !(all && came)) ? <Loading error={error || lost} /> : <>
      <div className="stickytop"><div className="day" style={{ paddingBottom: 2 }}><span className="in">Money in</span><span className="soft small">{held ? 'Now tap what it cancels' : 'Drag one down, or tap it'}</span></div>
        {ins.length ? <div className="tray">{ins.map((e) => <button key={e.id} className={`coin ${drag?.id === e.id ? 'lifted' : ''}`} aria-pressed={held === e.id} onPointerDown={(x) => start(x, e)} onClick={() => setHeld(held === e.id ? null : e.id)} onContextMenu={(x) => x.preventDefault()}><Coin e={e} /></button>)}</div> : <p className="note" style={{ margin: '8px 0 14px' }}>{every ? 'No money in is left to match.' : 'No money in is left to match in these two months. Turn on “Show old months too” to see more.'}</p>}</div>
      <Seg label="Match with" value={show} set={setShow} options={[['pay', 'An expense'], ['due', 'A due'], ['cat', 'A category']]} />
      {show !== 'cat' && <label className="field" style={{ margin: '12px 0' }}><span className="sr">Search</span><input className="input" type="search" placeholder={show === 'due' ? 'Search name or amount' : 'Search name, category or amount'} value={text} onChange={(e) => setText(e.target.value)} /></label>}
      {show === 'pay' && find && dues.length > 0 && dueRows}
      {show === 'due' ? (!owed ? <Loading error={noDues} /> : dues.length ? dueRows : <div className="card empty">{find ? <><b>Nothing matches that</b><span>Try a shorter word, or the amount.</span></> : <span>Nobody owes you anything right now. To add a due, open a payment and choose “Someone owes me for this”.</span>}</div>)
        : show === 'pay' ? (find && !all ? <Loading error={lost} /> : sorted.length ? <section className="rows">{sorted.slice(0, 200).map((e) => { const c = base.categories.find((x) => x.id === e.category_id); return <button key={e.id} data-drop={e.id} className="row target" style={{ '--c': `var(--${c?.grp || 'unsorted'})` }} onClick={() => (held ? join(ins.find((x) => x.id === held), e.id) : say('Choose the money in first, then tap the expense.'))}><div className="badge">{c?.icon || '❔'}</div><div style={{ minWidth: 0 }}><b>{e.label || e.vpa || 'No name'}</b><small><span>{dayYear(e.date)}</span>{find && c && <span>{c.name}</span>}{result(e.remaining)}</small></div><div className="amt num out">−{rupees(e.remaining)}</div></button>; })}</section> : find && dues.length > 0 ? null : <div className="card empty">{find ? <><b>Nothing matches that</b><span>Try a shorter word, or the amount.</span></> : <span>{every ? 'No expenses are left to match.' : 'No expenses are left to match in these two months. Turn on “Show old months too” to see more.'}</span>}</div>)
        : <div className="form">{['flat', 'normal', 'extra'].map((g) => <div key={g}><h3 style={{ marginBottom: 8 }}>{base.groups.find((x) => x.id === g).name}</h3><div className="catdrop">{base.categories.filter((c) => c.grp === g && !c.hidden).map((c) => <button key={c.id} data-drop={`cat:${c.id}`} className="catbtn" style={{ '--c': `var(--${g})` }} onClick={() => (held ? join(ins.find((x) => x.id === held), `cat:${c.id}`) : say('Choose the money in first, then tap a category.'))}><span>{c.icon}</span>{c.name}</button>)}</div></div>)}</div>}
      <p className="soft small"><Icon name="swap" /> {show === 'due' ? 'Shows everything still owed to you, from every month.' : every || (find && show === 'pay') ? `Shows ${every ? 'every month' : 'expenses from every month'}${show === 'pay' && sorted.length > 200 ? ', first 200 expenses. Search to find an older one' : ''}.` : 'Shows this month and the one before.'} {show === 'due' ? 'To undo later, open Dues and choose “Reopen this due”.' : 'To undo later, open either payment.'}</p>
    </>}
    {float((e) => <div className="coin"><Coin e={e} /></div>)}
    {boom && <div className="boom" aria-hidden="true"><div><div className="sums"><span style={{ color: '#7fe3ae' }}>+{rupees(boom.a)}</span><span style={{ color: '#ff9d95' }}>−{rupees(boom.b)}</span></div><div className="res">{boom.left === 0 ? '₹0' : rupees(-boom.left, { sign: true })}</div></div></div>}
  </div>;
}
