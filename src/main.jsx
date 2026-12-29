import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import './fonts.css';
import './styles.css';
import './themes.css';
import { indiaNow } from '../shared/dates.js';
import { THEMES } from '../shared/themes.js';
import { api, App, useRoute, Link, Icon, Waves, Loading, Seg, waitingFor } from './lib.jsx';
import { Home } from './Home.jsx';
import { Payments } from './Payments.jsx';
import { Calendar } from './Calendar.jsx';
import { Banks, Bank } from './Banks.jsx';
import { Dues } from './Dues.jsx';
import { Label } from './Label.jsx';
import { Match } from './Match.jsx';
import { Upload } from './Upload.jsx';
import { Settings, IPhone, Themes } from './Settings.jsx';
import { ready } from './heroes.jsx';

/** Puts a look on the whole app, and on the strip around the phone's clock. */
function wear(id) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  window.appTheme.wear(t.id, t.bar);
}

const saved = (k, or) => { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } };

function Root() {
  const [me, setMe] = useState(null);
  const check = useCallback(() => api('GET', '/me').then(setMe, (e) => setMe({ error: e.message })), []);
  useEffect(() => { check(); const out = () => { setMe(null); check(); }; window.addEventListener('signed-out', out); navigator.serviceWorker?.register('/sw.js').catch(() => {}); return () => window.removeEventListener('signed-out', out); }, [check]);
  if (!me) return <Loading />;
  if (me.error) return <Door><div className="box"><h1>My Expense Diary</h1><p>{me.error}</p><button className="btn go" onClick={check}>Try again</button></div></Door>;
  if (me.setup) return <Door><div className="box"><h1>Almost there</h1><p>{me.setup}.</p><p className="soft small">Add it in Vercel under Settings, then Environment Variables, and redeploy. The setup guide has the exact steps.</p><button className="btn go" onClick={check}>Check again</button></div></Door>;
  return me.signedIn ? <Inside /> : <Door><SignIn mail={me.mail} done={() => setMe({ signedIn: true })} /></Door>;
}
const Door = ({ children }) => <div className="door"><Waves />{children}</div>;

const SAY = { in: ['Your spending, month by month.', 'Sign in'], new: ['Create an account. Your payments are kept apart from everyone else’s.', 'Sign up'], forgot: ['Enter your email and we’ll send you a code to choose a new password.', 'Send me a code'], code: ['', 'Save and sign in'] };
function SignIn({ done, mail }) {
  const [step, setStep] = useState('in'), [f, setF] = useState({ email: '', password: '', code: '' }), [err, setErr] = useState(null), [busy, setBusy] = useState(false);
  const put = (k) => (e) => setF({ ...f, [k]: e.target.value }), turn = (s) => { setStep(s); setErr(null); setF((x) => ({ ...x, password: '', code: '' })); };
  const lost = step === 'forgot' || step === 'code', choose = step === 'new' || step === 'code';
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      if (step === 'forgot') { await api('POST', '/forgot', { email: f.email }); turn('code'); } else { await api('POST', { in: '/login', new: '/signup', code: '/reset' }[step], f); done(); }
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return <form onSubmit={send}><img src="/icon-192.png" alt="" /><h1>{lost ? 'Forgot password' : 'My Expense Diary'}</h1><p className="soft" style={{ overflowWrap: 'anywhere' }}>{step === 'code' ? `If ${f.email.trim()} has an account, a 6-digit code is on its way. It works for 15 minutes. Look in spam too.` : SAY[step][0]}</p>
    {!lost && <Seg label="Sign in or sign up" value={step} set={turn} options={[['in', 'Sign in'], ['new', 'Sign up']]} />}
    {step === 'code' ? <><input type="text" name="email" autoComplete="username" value={f.email} readOnly hidden /><label className="field"><span>Code from the email</span><input className="input" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9 ]{6,8}" title="The 6 digits from the email" maxLength={8} value={f.code} onChange={put('code')} required autoFocus /></label></>
      : <label className="field"><span>Email</span><input className="input" type="email" name="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={254} value={f.email} onChange={put('email')} required /></label>}
    {step !== 'forgot' && <label className="field"><span>{step === 'code' ? 'New password, at least 10 characters' : choose ? 'Choose a password, at least 10 characters' : 'Password'}</span><input key={step} className="input" type="password" name="password" autoComplete={choose ? 'new-password' : 'current-password'} minLength={choose ? 10 : undefined} maxLength={200} value={f.password} onChange={put('password')} required /></label>}
    {err && <p className="err" role="alert">{err}</p>}
    <button className="btn go wide" disabled={busy}>{busy ? 'One moment' : SAY[step][1]}</button>
    {step === 'in' && mail && <button type="button" className="textbtn" onClick={() => turn('forgot')}>Forgot password?</button>}
    {step === 'code' && <button type="button" className="textbtn" onClick={() => turn('forgot')}>Send another code</button>}
    {lost && <button type="button" className="textbtn" onClick={() => turn('in')}>Back to sign in</button>}</form>;
}

const NAV = [['/', 'home', 'Home', 'var(--flat)'], ['/payments', 'list', 'Payments', 'var(--extra)'], ['/calendar', 'calendar', 'Calendar', 'var(--in-fill)'], ['/banks', 'bank', 'Banks', 'var(--normal)'], ['/dues', 'due', 'Dues', 'var(--due-fill)']];
const MORE = [['/label', 'tag', 'To label'], ['/match', 'swap', 'Cancel out'], ['/upload', 'upload', 'Add payments'], ['/settings', 'gear', 'Settings']];

/** On a phone the bar scrolls sideways, and a small arrow shows on the side where there is more. */
function Tabs({ path, children }) {
  const bar = useRef(null), [more, setMore] = useState({ left: false, right: false });
  const look = useCallback(() => { const b = bar.current; if (!b) return; const left = b.scrollLeft > 12, right = b.scrollWidth - b.clientWidth - b.scrollLeft > 12; setMore((m) => (m.left === left && m.right === right ? m : { left, right })); }, []);
  useEffect(() => { const watch = new ResizeObserver(look); watch.observe(bar.current); for (const a of bar.current.children) watch.observe(a); return () => watch.disconnect(); }, [look]);
  // Bring the page that is open into view.
  useEffect(() => { const b = bar.current, on = b.querySelector('[aria-current]'); if (on) b.scrollTo({ left: on.offsetLeft - (b.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' }); }, [path]);
  const go = (way) => bar.current.scrollBy({ left: way * bar.current.clientWidth * 0.7, behavior: 'smooth' });
  return <><div className={`tabs ${more.left ? 'l' : ''} ${more.right ? 'r' : ''}`} ref={bar} onScroll={look}>{children}</div>
    {more.left && <button type="button" className="tabarrow left" onClick={() => go(-1)} aria-label="Show earlier tabs"><Icon name="left" /></button>}
    {more.right && <button type="button" className="tabarrow" onClick={() => go(1)} aria-label="Show more tabs"><Icon name="right" /></button>}</>;
}

function Inside() {
  const { path, query } = useRoute();
  const [base, setBase] = useState(null), [error, setError] = useState(null), [look, setLook] = useState(() => document.documentElement.dataset.theme || 'classic'), [version, setVersion] = useState(0), [toast, setToast] = useState(null);
  const [off, keepOff] = useState(() => saved('off', [])), [month, setMonth] = useState(() => indiaNow().date.slice(0, 7));
  const changed = useCallback(() => setVersion((v) => v + 1), []);
  const say = useCallback((text, act) => setToast({ text, act, id: Math.random() }), []);
  const setOff = useCallback((v) => { keepOff(v); localStorage.setItem('off', JSON.stringify(v)); }, []);
  useEffect(() => { let live = true; api('GET', '/base').then((b) => { if (live) { setBase(b); setError(null); } }, (e) => live && setError(e.message)); return () => { live = false; }; }, [version]);
  // The look can also be changed from another device.
  useEffect(() => { let live = true; if (base?.theme && base.theme !== look) ready(base.theme).then(() => live && setLook(base.theme), () => {}); return () => { live = false; }; }, [base?.theme]); // eslint-disable-line
  useEffect(() => wear(look), [look]);
  // New bank messages may have arrived while the app was in the background.
  useEffect(() => { let last = Date.now(); const f = () => { if (!document.hidden && Date.now() - last > 20000) { last = Date.now(); changed(); } }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [changed]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), toast.act ? 6500 : 3800); return () => clearTimeout(t); }, [toast]);
  const live = useMemo(() => (base ? off.filter((x) => base.accounts.some((a) => a.id === x)) : off), [off, base]);
  const value = useMemo(() => ({ base, off: live, setOff, month, setMonth, version, changed, say, look, setLook }), [base, live, setOff, month, version, changed, say, look]);
  if (!base) return <Loading error={error} />;
  const [, one, two] = path.split('/'), waiting = waitingFor(base);
  const screen = { '': <Home />, payments: <Payments query={query} />, calendar: <Calendar />, banks: two ? <Bank key={two} id={two} /> : <Banks />, dues: <Dues splitId={two} />, label: <Label />, match: <Match query={query} />, upload: <Upload />, settings: <Settings />, themes: <Themes />, iphone: <IPhone /> }[one] || <div className="main"><div className="card empty"><b>There is nothing at this address</b><Link className="btn go" to="/">Go home</Link></div></div>;
  const here = (to) => (to === '/' ? path === '/' : path.startsWith(to) || (to === '/settings' && path === '/themes')) || undefined;
  return <App.Provider value={value}><div className="frame">
    <nav className="nav" aria-label="Main"><div className="brand"><img src="/icon-192.png" alt="" /><span>My Expense Diary</span></div><Tabs path={path}>{NAV.map(([to, i, t, c]) => <Link key={to} to={to} aria-current={here(to) && 'page'} style={{ '--tab': c }}><Icon name={i} /><span>{t}</span>{to === '/' && waiting > 0 && <span className="dot only-phone" aria-label={`${waiting} to look at`}>{waiting > 99 ? '99+' : waiting}</span>}</Link>)}{MORE.map(([to, i, t]) => <Link key={to} to={to} aria-current={here(to) && 'page'}><Icon name={i} /><span>{t}</span>{to === '/label' && waiting > 0 && <span className="dot">{waiting > 99 ? '99+' : waiting}</span>}</Link>)}</Tabs></nav>
    <main key={one}>{screen}</main>
    {toast && <div className="toast" role="status" key={toast.id}><span>{toast.text}</span>{toast.act && <button onClick={() => { toast.act.run(); setToast(null); }}>{toast.act.text}</button>}</div>}
  </div></App.Provider>;
}

class Safe extends Component { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } render() { return this.state.bad ? <div className="door"><div className="box"><h1>Something went wrong</h1><p>Your payments are safe. Load the page again.</p><button className="btn go" onClick={() => location.reload()}>Load again</button></div></div> : this.props.children; } }
// The chosen look is fetched before the first screen is drawn. If that fails, the app still opens.
const first = document.documentElement.dataset.theme;
ready(first).catch(() => {}).then(() => { wear(first); createRoot(document.getElementById('root')).render(<Safe><Root /></Safe>); });
