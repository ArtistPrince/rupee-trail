import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { rupees } from '../shared/money.js';
import { bankName } from '../shared/banks.js';

// ---- Talking to the server ----
export async function api(method, path, body) {
  let res;
  try { res = await fetch(`/api${path}`, { method, credentials: 'same-origin', headers: { 'X-Rupee-Trail': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined }); } catch { throw new Error('No connection. Check your internet and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('signed-out'));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again in a moment.');
  return data;
}

// ---- Addresses ----
export function go(to, { replace } = {}) { if (to === location.pathname + location.search) return; history[replace ? 'replaceState' : 'pushState'](null, '', to); window.dispatchEvent(new Event('went')); if (!replace) window.scrollTo(0, 0); }
export function useRoute() {
  const read = () => ({ path: location.pathname, query: new URLSearchParams(location.search) });
  const [r, set] = useState(read);
  useEffect(() => { const f = () => set(read()); window.addEventListener('popstate', f); window.addEventListener('went', f); return () => { window.removeEventListener('popstate', f); window.removeEventListener('went', f); }; }, []);
  return r;
}
export function Link({ to, children, ...p }) { return <a href={to} {...p} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); p.onClick?.(e); go(to); }}>{children}</a>; }

// ---- What every screen shares ----
export const App = createContext(null);
export const useApp = () => useContext(App);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Loads something, and loads it again after any change. Old data stays on screen while the new arrives. */
export function useLoad(path) {
  const { version } = useApp();
  const [s, set] = useState({ data: null, error: null, path: null });
  useEffect(() => {
    if (!path) return undefined;
    let live = true;
    api('GET', path).then((data) => live && set((o) => (o.path === path && !o.error && same(o.data, data) ? o : { data, error: null, path })), (e) => live && set((o) => ({ ...o, error: e.message, path })));
    return () => { live = false; };
  }, [path, version]);
  return { ...s, stale: s.path !== path };
}
export function useAction() {
  const { changed, say } = useApp();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, done) => {
    setBusy(true);
    try { const r = await fn(); changed(); if (typeof done === 'string') say(done); else done?.(r); return r; } catch (e) { say(e.message); return undefined; } finally { setBusy(false); }
  }, [changed, say]);
  return [run, busy];
}

export const accountName = (a) => (a ? a.name || `${a.bank === 'PNB' || a.bank === 'SBI' ? a.bank : bankName(a.bank).replace(/ Bank$/, '')}${a.kind === 'card' ? ' card' : ''} ··${a.last4 || '?'}` : 'No account');
/** How many payments of one month still need a label. */
export const toLabel = ({ todo }, month) => todo.months[month] || 0;
/** Those, and the things that belong to no month. */
export const waitingFor = (base, month) => toLabel(base, month) + base.todo.asks + base.todo.unread + (base.accounts.length > 1 ? base.todo.accounts : 0);
export const OWNERS = { me: 'Mine', father: "Father's", other: 'Someone else' };

// ---- Movement ----
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function Count({ value, sign }) {
  const [shown, set] = useState(calm() ? value : 0), from = useRef(0);
  useEffect(() => {
    if (calm() || document.hidden) { set(value); from.current = value; return undefined; }
    const start = performance.now(), a = from.current; let raf;
    const step = (now) => { const t = Math.min(1, (now - start) / 800), e = 1 - (1 - t) ** 4; const v = Math.round((a + (value - a) * e) / 100) * 100; from.current = v; set(t === 1 ? value : v); if (t < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <><span aria-hidden="true">{rupees(shown, { sign })}</span><span className="sr">{rupees(value, { sign })}</span></>;
}

const COLOURS = ['#4f83f1', '#2bb09d', '#cb5fd6', '#e8951f', '#38b273'];
/** The fine wave lines printed on banknotes. */
export function Waves({ ink }) {
  const lines = Array.from({ length: 15 }, (_, k) => { let d = ''; for (let x = -30; x <= 430; x += 20) { const y = 110 + (k - 7) * 15 + Math.sin((x / 400) * Math.PI * 2.2 + k * 0.24) * 44 * Math.cos(k * 0.2); d += `${d ? 'L' : 'M'}${x} ${y.toFixed(1)}`; } return d; });
  return <svg className="waves" viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{lines.map((d, k) => <path key={k} d={d} fill="none" stroke={ink || COLOURS[k % 5]} strokeWidth="1" strokeLinejoin="round" />)}</svg>;
}

// ---- Icons ----
const P = {
  home: 'M4 11.2 12 4l8 7.2V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.2H9v5.2H5.5A1.5 1.5 0 0 1 4 19z', list: 'M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4.2 6.5h.1M4.2 12h.1M4.2 17.5h.1', calendar: 'M5.5 5.5h13A1.5 1.5 0 0 1 20 7v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.500V7a1.5 1.5 0 0 1 1.500-1.500zM4 10h16M8.500 3.500v4M15.500 3.500v4', bank: 'M4 9.500 12 4.500l8 5zM5.500 9.500v8M10 9.500v8M14 9.500v8M18.500 9.500v8M4 20h16', due: 'M8.500 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.800 19.500c.3-3.300 2.500-5.300 5.700-5.300 1.700 0 3.100.5 4.100 1.500M15 15.500h6.500M18.800 12.500l2.800 3-2.800 3',
  log: 'M12 7.5V12l3 2M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 0-16.4', refresh: 'M20 11a8 8 0 1 0-2.3 6.7M20 5v6h-6', plus: 'M12 5v14M5 12h14', gear: 'M10.44 5.49L10.64 2.90L13.36 2.90L13.56 5.49L15.50 6.29L17.47 4.60L19.40 6.53L17.71 8.50L18.51 10.44L21.10 10.64L21.10 13.36L18.51 13.56L17.71 15.50L19.40 17.47L17.47 19.40L15.50 17.71L13.56 18.51L13.36 21.10L10.64 21.10L10.44 18.51L8.50 17.71L6.53 19.40L4.60 17.47L6.29 15.50L5.49 13.56L2.90 13.36L2.90 10.64L5.49 10.44L6.29 8.50L4.60 6.53L6.53 4.60L8.50 6.29zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', left: 'm14.500 5.500-6.500 6.500 6.500 6.500', right: 'm9.500 5.500 6.500 6.500-6.500 6.500', close: 'M6 6l12 12M18 6 6 18', upload: 'M12 15.500V4.500M7.500 9 12 4.500 16.500 9M4.500 15v3.500A1.500 1.500 0 0 0 6 20h12a1.500 1.500 0 0 0 1.500-1.500V15', tag: 'M4 4.500h7.500l8.500 8.500-7 7L4.500 11.500zM8.200 8.200h.1', swap: 'M7 4.500 3.500 8 7 11.500M3.500 8H17M17 12.500l3.500 3.500-3.500 3.500M20.500 16H7', search: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.300 15.300 20.500 20.500', bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4', phone: 'M8 3.500h8A1.500 1.500 0 0 1 17.500 5v14a1.500 1.500 0 0 1-1.500 1.500H8A1.500 1.500 0 0 1 6.500 19V5A1.500 1.500 0 0 1 8 3.500zM11 17.500h2',
};
export const Icon = ({ name }) => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>;
export const Tick = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path pathLength="1" d="m5.500 12.800 4.200 4.200 8.800-9.500" /></svg>;

// ---- Small shared pieces ----
export function Sheet({ title, onClose, children }) {
  const box = useRef(null);
  useEffect(() => {
    const before = document.activeElement; box.current?.focus({ preventScroll: true });
    const key = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Tab') { const f = [...box.current.querySelectorAll('button, input, select, textarea, a[href]')].filter((x) => !x.disabled && x.offsetParent); if (!f.length) return; if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === box.current)) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } } };
    document.addEventListener('keydown', key); const old = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = old; before?.focus?.({ preventScroll: true }); };
  }, []); // eslint-disable-line
  // Kept on the page itself: inside a card or a moving part, it would be placed and cut off by that part instead of the screen.
  return createPortal(<><div className="veil" onClick={onClose} /><div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} style={{ outline: 0 }}><div className="sheethead"><div className="top"><h2>{title}</h2><button className="icon plain" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div></div>{children}</div></>, document.body);
}
export const Switch = ({ on, set, fixed, children }) => <button type="button" className="switch" role="switch" aria-checked={on} disabled={fixed} onClick={() => set(!on)}><span>{children}</span><i /></button>;
export const Seg = ({ value, set, options, label }) => <div className="seg" role="group" aria-label={label}>{options.map(([v, t]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => set(v)}>{t}</button>)}</div>;
export const Loading = ({ error }) => <div className="loading">{error ? <div className="empty"><b>This could not be loaded</b><span>{error}</span></div> : <div className="spin" role="status" aria-label="Loading" />}</div>;
export function Amount({ value, set, ...p }) { return <input className="input num" inputMode="decimal" placeholder="0" value={value} onChange={(e) => set(e.target.value.replace(/[^\d.,]/g, ''))} {...p} />; }
export function Top({ title, sub, back, children }) { return <header className="top">{back && <Link to={back} className="icon" aria-label="Back"><Icon name="left" /></Link>}<h1>{title}{sub && <div className="sub">{sub}</div>}</h1>{children}</header>; }

/** Switches any bank account on or off. Every figure on the screen follows. */
export function BankFilter() {
  const { base, off, setOff } = useApp();
  if (base.accounts.length < 2) return null;
  const mine = base.accounts.filter((a) => a.owner === 'me'), notMine = base.accounts.filter((a) => a.owner && a.owner !== 'me');
  const only = notMine.length > 0 && notMine.every((a) => off.includes(a.id)) && !mine.some((a) => off.includes(a.id));
  return <div className="chips banks" role="group" aria-label="Bank accounts shown">
    <button className="chip" aria-pressed={!off.length} onClick={() => setOff([])}>All banks</button>
    {mine.length > 0 && notMine.length > 0 && <button className="chip" aria-pressed={only} onClick={() => setOff(notMine.map((a) => a.id))}>Only mine</button>}
    {base.accounts.map((a) => { const hidden = off.includes(a.id); return <button key={a.id} className={`chip ${hidden ? 'off' : ''}`} aria-pressed={undefined} role="switch" aria-checked={!hidden} onClick={() => setOff(hidden ? off.filter((x) => x !== a.id) : [...off, a.id])}><span>{accountName(a)}</span>{a.owner === 'father' && <small className="soft">Father</small>}</button>; })}
  </div>;
}
export const offQuery = (off) => (off.length ? `&off=${off.join(',')}` : '');
