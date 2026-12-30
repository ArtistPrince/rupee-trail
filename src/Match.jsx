import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { rupees } from '../shared/money.js';
import { addMonths } from '../shared/dates.js';
import { findPayments } from '../shared/find.js';
import { useApp, useLoad, Seg, Switch, Loading, BankFilter, Top, offQuery, Icon } from './lib.jsx';
import { MonthPick } from './Home.jsx';
import { CancelSheet, useCancel, openDues, aboutDue, dayYear, usable } from './Cancel.jsx';

/**
 * Drag money in onto an expense and the two cancel. Works with a finger or a mouse. A tap opens the pop-up instead.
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

const Coin = ({ e }) => <><b>{e.label || e.vpa || 'No name'}</b><div className="num">+{rupees(e.remaining)}</div><small>{dayYear(e.date)}</small></>;

export function Match() {
  const { base, off, month, setMonth, say } = useApp(), [cancel] = useCancel();
  const { data: now, error } = useLoad(`/entries?month=${month}${offQuery(off)}`), { data: old } = useLoad(`/entries?month=${addMonths(month, -1)}${offQuery(off)}`);
  // `pick` is what was tapped. Its pop-up lists the other side.
  const [pick, setPick] = useState(null), [show, setShow] = useState('pay'), [boom, setBoom] = useState(null);
  // A search looks at every month, because money can come back long after it was spent.
  const [text, setText] = useState(''), find = useDeferredValue(text.trim()), [every, setEvery] = useState(false), { data: all, error: lost } = useLoad(find || every ? `/entries?direction=out${offQuery(off)}` : null);
  const { data: owed, error: noDues } = useLoad('/dues'), { data: came } = useLoad(every ? `/entries?direction=in${offQuery(off)}` : null);
  const list = [...new Map([...(now || []), ...(old || []), ...(every ? [...(all || []), ...(came || [])] : [])].map((e) => [e.id, e])).values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const ins = list.filter((e) => e.direction === 'in' && usable(e)), outs = (find ? all || [] : list).filter((e) => e.direction === 'out' && usable(e)), sorted = findPayments(outs, find, base.categories);
  // Dues are never tied to a month: whatever is still open can be cleared.
  const dues = findPayments(openDues(owed?.dues), find, base.categories);
  const celebrate = (r) => { if (r?.a) { setBoom(r); setTimeout(() => setBoom(null), 1700); } };
  const { drag, start, float } = useDrag(async (inn, to) => {
    const [kind, ...rest] = to.split(':'), id = rest.join(':');
    const target = kind === 'cat' ? { cat: base.categories.find((c) => c.id === id) } : kind === 'due' ? { due: dues.find((d) => d.key === id) } : { entry: outs.find((e) => e.id === id) };
    const [other] = Object.values(target); if (!other) return;
    // Equal amounts cancel at once. Otherwise the person says how much.
    if (kind === 'cat' || (other.left ?? other.remaining) === inn.remaining) celebrate(await cancel(inn, target)); else setPick({ entry: inn, first: target });
  });
  const dueRows = <section className="rows" style={{ marginBottom: 12 }}>{dues.map((d) => <button key={d.key} data-drop={`due:${d.key}`} className="row target" style={{ '--c': 'var(--due-fill)' }} onClick={() => setPick({ due: d })}><div className="badge">🤝</div><div style={{ minWidth: 0 }}><b>{d.person} owes you</b><small><span>{aboutDue(d)}</span></small></div><div className="amt num due">{rupees(d.left)}</div></button>)}</section>;
  return <div className="main">
    <Top title="Cancel out" back="/payments" sub="Tap any payment, then choose what it cancels." />
    <BankFilter />
    <Switch on={every} set={setEvery}>Show old months too</Switch>
    {!every && <MonthPick onpage month={month} set={setMonth} today={base.today} />}
    {!now || (every && !(all && came)) ? <Loading error={error || lost} /> : <>
      <div className="stickytop"><div className="day" style={{ paddingBottom: 2 }}><span className="in">Money in</span><span className="soft small">Tap one, or drag it down</span></div>
        {ins.length ? <div className="tray">{ins.map((e) => <button key={e.id} className={`coin ${drag?.id === e.id ? 'lifted' : ''}`} onPointerDown={(x) => start(x, e)} onClick={() => setPick({ entry: e })} onContextMenu={(x) => x.preventDefault()}><Coin e={e} /></button>)}</div> : <p className="note" style={{ margin: '8px 0 14px' }}>{every ? 'No money in is left to match.' : 'No money in is left to match in these two months. Turn on “Show old months too” to see more.'}</p>}</div>
      <Seg label="Match with" value={show} set={setShow} options={[['pay', 'Expenses'], ['due', 'Dues'], ['cat', 'Categories']]} />
      {show !== 'cat' && <label className="field" style={{ margin: '12px 0' }}><span className="sr">Search</span><input className="input" type="search" placeholder={show === 'due' ? 'Search name or amount' : 'Search name, category or amount'} value={text} onChange={(e) => setText(e.target.value)} /></label>}
      {show === 'pay' && find && dues.length > 0 && dueRows}
      {show === 'due' ? (!owed ? <Loading error={noDues} /> : dues.length ? dueRows : <div className="card empty">{find ? <><b>Nothing matches that</b><span>Try a shorter word, or the amount.</span></> : <span>Nobody owes you anything right now. To add a due, open a payment and choose “Someone owes me for this”.</span>}</div>)
        : show === 'pay' ? (find && !all ? <Loading error={lost} /> : sorted.length ? <section className="rows">{sorted.slice(0, 200).map((e) => { const c = base.categories.find((x) => x.id === e.category_id); return <button key={e.id} data-drop={`pay:${e.id}`} className="row target" style={{ '--c': `var(--${c?.grp || 'unsorted'})` }} onClick={() => setPick({ entry: e })}><div className="badge">{c?.icon || '❔'}</div><div style={{ minWidth: 0 }}><b>{e.label || e.vpa || 'No name'}</b><small><span>{dayYear(e.date)}</span>{find && c && <span>{c.name}</span>}</small></div><div className="amt num out">−{rupees(e.remaining)}</div></button>; })}</section> : find && dues.length > 0 ? null : <div className="card empty">{find ? <><b>Nothing matches that</b><span>Try a shorter word, or the amount.</span></> : <span>{every ? 'No expenses are left to match.' : 'No expenses are left to match in these two months. Turn on “Show old months too” to see more.'}</span>}</div>)
        : <div className="form"><p className="soft small" style={{ marginTop: 12 }}>Drag money in onto a category, and it lowers that spending instead of counting as earning.</p>{['flat', 'normal', 'extra'].map((g) => <div key={g}><h3 style={{ marginBottom: 8 }}>{base.groups.find((x) => x.id === g).name}</h3><div className="catdrop">{base.categories.filter((c) => c.grp === g && !c.hidden).map((c) => <button key={c.id} data-drop={`cat:${c.id}`} className="catbtn" style={{ '--c': `var(--${g})` }} onClick={() => say('Tap the money in first, then choose “A category”.')}><span>{c.icon}</span>{c.name}</button>)}</div></div>)}</div>}
      <p className="soft small"><Icon name="swap" /> {show === 'due' ? 'Shows everything still owed to you, from every month.' : every || (find && show === 'pay') ? `Shows ${every ? 'every month' : 'expenses from every month'}${show === 'pay' && sorted.length > 200 ? ', first 200 expenses. Search to find an older one' : ''}.` : 'Shows this month and the one before.'} {show === 'due' ? 'To undo later, open Dues and choose “Reopen this due”.' : 'To undo later, open either payment.'}</p>
    </>}
    {pick && <CancelSheet {...pick} onClose={() => setPick(null)} onDone={(r) => { setPick(null); celebrate(r); }} />}
    {float((e) => <div className="coin"><Coin e={e} /></div>)}
    {boom && <div className="boom" aria-hidden="true"><div><div className="sums"><span style={{ color: '#7fe3ae' }}>+{rupees(boom.a)}</span><span style={{ color: '#ff9d95' }}>−{rupees(boom.b)}</span></div><div className="res">{boom.left === 0 ? '₹0' : rupees(-boom.left, { sign: true })}</div></div></div>}
  </div>;
}
