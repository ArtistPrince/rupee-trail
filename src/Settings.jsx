import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { dayName } from '../shared/dates.js';
import { THEMES, KINDS_OF_THEME } from '../shared/themes.js';
import { ready } from './heroes.jsx';
import { useApp, useLoad, useAction, api, go, Icon, Link, Top, Sheet, Seg, Switch } from './lib.jsx';

export function Settings() {
  const { base, look } = useApp(), [run, busy] = useAction(), [cat, setCat] = useState(null), [wipe, setWipe] = useState(null);
  // This device stops getting this person's reminders, because someone else may sign in here next.
  const leave = async (all) => { await stopReminders().catch(() => {}); await run(() => api('POST', '/logout', { everywhere: all })); window.dispatchEvent(new Event('signed-out')); };
  return <div className="main">
    <Top title="Settings" back="/" />
    <Link to="/themes" className="rows wearing"><img src={`/themes/${look}.webp`} alt="" width="72" height="100" /><div><small>Theme</small><b>{THEMES.find((t) => t.id === look)?.name}</b><span>Choose from {THEMES.length}</span></div><Icon name="right" /></Link>
    <div className="two even"><div>
      <section className="rows">{[['/iphone', 'phone', 'iPhone messages', 'Send bank messages here by themselves'], ['/upload', 'upload', 'Statements', 'Upload PDF, Excel, or CSV'], ['/banks', 'bank', 'Bank accounts', 'Names, owners, and investment accounts']].map(([to, i, t, s]) => <Link key={to} to={to} className="row" style={{ '--c': 'var(--flat)' }}><div className="badge"><Icon name={i} /></div><div><b>{t}</b><small>{s}</small></div><Icon name="right" /></Link>)}</section>
      <Account email={base.email} leave={leave} />
      {look === 'classic' && <Appearance />}
      <Reminders />
      <section className="card form"><h2>Your data</h2><p className="soft small">Your payments are kept in a space of their own, and nobody else who signs in can see them. Whoever runs this app can open its database. Message texts, statement files, and file passwords are never saved. A bank message that couldn’t be read is kept for up to 60 days so you can deal with it.</p><a className="btn" href="/api/export.csv" download>Download everything as a spreadsheet</a>{wipe === null ? <button className="btn danger" onClick={() => setWipe('')}>Erase all payments</button> : <form className="form note out" onSubmit={async (e) => { e.preventDefault(); if (await run(() => api('POST', '/erase', { password: wipe }), 'Everything is erased.')) { setWipe(null); go('/'); } }}><b>This erases every payment, label, and due for good.</b><label className="field"><span>Enter your password to go ahead</span><input className="input" type="password" autoComplete="current-password" value={wipe} onChange={(e) => setWipe(e.target.value)} required /></label><div className="btnrow"><button className="btn danger" disabled={busy}>Erase everything</button><button type="button" className="btn" onClick={() => setWipe(null)}>Keep it</button></div></form>}</section>
    </div><div>
      <section className="card"><div className="headrow"><h2>Categories</h2><button className="textbtn" onClick={() => setCat({ grp: 'normal' })}>Add one</button></div>{base.groups.map((g) => <div key={g.id} style={{ '--c': `var(--${g.id})` }}><div className="grouphead"><span><i />{g.name}</span></div><p className="soft small" style={{ marginBottom: 8 }}>{g.hint}</p><div className="chips" style={{ flexWrap: 'wrap', margin: '0 0 8px', padding: 0 }}>{base.categories.filter((c) => c.grp === g.id).map((c) => <button key={c.id} className="chip" style={c.hidden ? { opacity: 0.5 } : undefined} onClick={() => setCat(c)}>{c.icon} {c.name}</button>)}</div></div>)}</section>
    </div></div>
    {cat && <CategorySheet c={cat} onClose={() => setCat(null)} />}
  </div>;
}
function Account({ email, leave }) {
  const [run, busy] = useAction(), [f, setF] = useState(null);
  const save = async (e) => { e.preventDefault(); if (await run(() => api('POST', '/password', f), 'Your password is changed. Other devices are signed out.')) setF(null); };
  return <section className="card form"><h2>Your account</h2><p className="soft small" style={{ overflowWrap: 'anywhere' }}>Signed in as {email}</p>
    {f ? <form className="form note" onSubmit={save}><input type="text" name="username" autoComplete="username" value={email} readOnly hidden /><label className="field"><span>Your password now</span><input className="input" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label><label className="field"><span>New password, at least 10 characters</span><input className="input" type="password" autoComplete="new-password" minLength={10} maxLength={200} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required /></label><div className="btnrow"><button className="btn go" disabled={busy}>Save</button><button type="button" className="btn" onClick={() => setF(null)}>Cancel</button></div></form> : <button className="btn" onClick={() => setF({ password: '', next: '' })}>Change password</button>}
    <button className="btn danger" disabled={busy} onClick={() => leave(false)}>Sign out</button><button className="btn" disabled={busy} onClick={() => leave(true)}>Sign out on every device</button></section>;
}
/** The looks to choose from. One tap changes every screen, here and on your other devices. */
export function Themes() {
  const { look, setLook, say } = useApp(), busy = useRef(null), chosen = useRef(null), [wait, setWait] = useState(null), [kind, setKind] = useState('');
  useEffect(() => { chosen.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const wear = async (id) => {
    if (id === look && !busy.current) return;
    const before = look; let shown; busy.current = id; setWait(id);
    try { await ready(id); } catch { if (busy.current === id) { busy.current = null; setWait(null); say('This theme could not be loaded. Load the page again, then choose it.'); } return; }
    if (busy.current !== id) return;
    setWait(null);
    const put = () => setLook(id);
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) shown = document.startViewTransition(() => flushSync(put)).updateCallbackDone; else put();
    try { await api('POST', '/theme', { theme: id }); } catch (e) { await shown; if (busy.current === id) setLook(before); say(e.message); }
    if (busy.current === id) busy.current = null;
  };
  const list = THEMES.filter((t) => t.kinds.includes(kind));
  return <div className="main"><Top title="Themes" sub="Tap one to change every screen. Your other devices follow the next time they open the app." back="/settings" />
    <div className="chips" role="group" aria-label="Show">{KINDS_OF_THEME.map(([k, t]) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{t} <small>{THEMES.filter((x) => x.kinds.includes(k)).length}</small></button>)}</div>
    <div className="themes" role="radiogroup" aria-label="Theme">{list.map((t) => <button key={t.id} ref={look === t.id ? chosen : null} role="radio" aria-checked={look === t.id} aria-busy={wait === t.id || undefined} className="theme" onClick={() => wear(t.id)}><img src={`/themes/${t.id}.webp`} alt="" width="180" height="250" loading="lazy" /><b>{t.name}</b><small>{t.about}</small></button>)}</div></div>;
}
function CategorySheet({ c, onClose }) {
  const { base } = useApp(), [run, busy] = useAction(), [name, setName] = useState(c.name || ''), [icon, setIcon] = useState(c.icon || '🏷️'), [grp, setGrp] = useState(c.grp);
  const send = (b, m) => run(() => api(c.id ? 'PATCH' : 'POST', c.id ? `/categories/${c.id}` : '/categories', b), m).then((r) => r && onClose());
  return <Sheet title={c.id ? 'Change category' : 'New category'} onClose={onClose}><form className="form" onSubmit={(e) => { e.preventDefault(); send({ name, icon, grp }, 'Saved.'); }}><div style={{ display: 'grid', gridTemplateColumns: '76px 1fr', gap: 12 }}><label className="field"><span>Emoji</span><input className="input" style={{ textAlign: 'center' }} value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={8} /></label><label className="field"><span>Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} /></label></div><label className="field"><span>Counts as</span><select className="input" value={grp} onChange={(e) => setGrp(e.target.value)}>{base.groups.map((g) => <option key={g.id} value={g.id}>{g.name}: {g.hint}</option>)}</select></label><button className="btn go" disabled={busy}>Save</button>{c.id && <button type="button" className="btn" disabled={busy} onClick={() => send({ hidden: !c.hidden }, c.hidden ? 'Shown again.' : 'Hidden from the choices.')}>{c.hidden ? 'Show in the choices again' : 'Hide from the choices'}</button>}</form></Sheet>;
}

const bytes = (k) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(k.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
function Appearance() {
  const [mode, setMode] = useState(() => window.appTheme.mode());
  return <section className="card form"><h2>Light or dark</h2><Seg label="Light or dark" value={mode} set={(v) => { window.appTheme.setMode(v); setMode(v); }} options={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} /><p className="soft small">For the Classic theme. Automatic follows this device, and your choice applies only here.</p></section>;
}

async function stopReminders() {
  const r = await navigator.serviceWorker?.getRegistration(), s = await r?.pushManager?.getSubscription();
  if (s) { await api('POST', '/push/off', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); }
}
export function Reminders() {
  const { say } = useApp(), [state, setState] = useState('checking'), [busy, setBusy] = useState(false);
  const isPhone = /iPhone|iPad/.test(navigator.userAgent), installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  useEffect(() => { if (!able) { setState(isPhone && !installed ? 'install' : 'no'); return; } navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setState(s ? 'on' : Notification.permission === 'denied' ? 'blocked' : 'off')).catch(() => setState('off')); }, []); // eslint-disable-line
  const on = async () => {
    setBusy(true);
    try {
      // iPhone only shows its question if this runs straight from the tap.
      if ((await Notification.requestPermission()) !== 'granted') { setState('blocked'); return; }
      const { key } = await api('GET', '/push-key'), r = await navigator.serviceWorker.ready, s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
      await api('POST', '/push', { ...s.toJSON(), device: isPhone ? 'iPhone' : 'Computer' }); setState('on');
      const t = await api('POST', '/push/test'); say(t.sent ? 'Reminders are on. A test one is on its way.' : 'Reminders are on.');
    } catch (e) { say(e.message || 'Reminders could not be turned on.'); } finally { setBusy(false); }
  };
  const offNow = async () => { await stopReminders(); setState('off'); };
  return <section className="card form"><h2>Reminders</h2><p className="soft small">Checked once a day, between 10 and 11 in the morning: 3 days before a due date and on the day, a total of open dues at the start of each month, and at month end anyone who hasn’t paid a shared bill.</p>
    {state === 'install' && <p className="note due">On iPhone, reminders work only from the Home Screen. In Safari, tap Share, then Add to Home Screen. Open My Expense Diary from there and come back to this page.</p>}
    {state === 'no' && <p className="note">This browser can’t show reminders. They still appear on the Dues screen.</p>}
    {state === 'blocked' && <p className="note out">Notifications are blocked for My Expense Diary. Turn them on in this device’s notification settings, then come back.</p>}
    {(state === 'on' || state === 'off') && <Switch on={state === 'on'} set={(v) => !busy && (v ? on() : offNow())}>Remind me on this device</Switch>}
    {state === 'on' && <button className="btn" onClick={() => api('POST', '/push/test').then((t) => say(t.sent ? 'Sent. It should arrive in a moment.' : 'It could not be sent. Turn reminders off and on again.'), (e) => say(e.message))}>Send a test reminder</button>}
  </section>;
}

const WORDS = ['debited', 'credited', 'Rs.', 'INR'];
export function IPhone() {
  const { say } = useApp(), { data: keys } = useLoad('/phone-keys'), [run, busy] = useAction(), [key, setKey] = useState(null);
  const url = `${location.origin}/api/sms`, copy = (t) => navigator.clipboard.writeText(t).then(() => say('Copied.'), () => say('Press and hold the text to copy it.'));
  const Copy = ({ t }) => <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'center' }}><div className="code">{t}</div><button className="btn" onClick={() => copy(t)}>Copy</button></div>;
  return <div className="main">
    <Top title="iPhone messages" back="/settings" />
    {keys?.map((k) => <section key={k.id} className="card"><div className="headrow" style={{ margin: 0 }}><h3>{k.last_used_at ? <span className="in">✓ Connected</span> : 'Waiting for the first message'}</h3><button className="textbtn" disabled={busy} onClick={() => run(() => api('DELETE', `/phone-keys/${k.id}`), 'That key no longer works.')}>Turn off</button></div><p className="soft small">{k.last_used_at ? `Last message on ${dayName(new Date(new Date(k.last_used_at).getTime() + 198e5).toISOString().slice(0, 10))}. ${k.received} received, ${k.saved === 1 ? '1 was a payment' : `${k.saved} were payments`}.` : `Key made on ${dayName(k.created_at.slice(0, 10))}.`}</p></section>)}
    <section className="card"><h2>Set it up once, on your iPhone</h2><ol className="steps" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      <li><div><b>Make a key</b><span className="soft small">The key only lets your iPhone hand messages in. It can’t open or read anything here.</span>{key ? <><Copy t={`Bearer ${key}`} /><p className="note due">Copy it now. It is shown only this once. Keep it private.</p></> : <button className="btn go" disabled={busy} onClick={() => run(() => api('POST', '/phone-keys', { name: 'iPhone' }), (r) => setKey(r.key))}>Make a key</button>}</div></li>
      <li><div><b>Start an automation</b><span>Open the Shortcuts app, tap <b>Automation</b>, then <b>+</b>, and choose <b>Message</b>.</span></div></li>
      <li><div><b>Say which messages</b><span>Leave the sender empty. In <b>Message Contains</b>, type one word:</span><Copy t={WORDS[0]} /><span>Choose <b>Run Immediately</b>, turn <b>Notify When Run</b> off, and tap <b>Next</b>. Then choose <b>New Blank Automation</b>.</span></div></li>
      <li><div><b>Send it here</b><span>Add the action <b>Get Contents of URL</b> and put in this address:</span><Copy t={url} /><span>Tap the arrow to show more. Set <b>Method</b> to <b>POST</b>.</span><span>Under <b>Headers</b>, add one. Key: <b>Authorization</b>. Text: the key from step 1, starting with the word Bearer.</span><span>Set <b>Request Body</b> to <b>JSON</b> and add two Text fields. <b>message</b>: choose Shortcut Input, tap it, and choose Content. <b>sender</b>: choose Shortcut Input, tap it, and choose Sender.</span><span>Tap <b>Done</b>.</span></div></li>
      <li><div><b>Repeat for the other words</b><span>Make the same automation for <b>{WORDS[1]}</b>, <b>{WORDS[2]}</b>, and <b>{WORDS[3]}</b>. If one message holds two of these words it arrives twice, and is still counted once.</span></div></li>
      <li><div><b>Check it</b><span>After your next payment, this page shows Connected. If your bank doesn’t send a message for small payments, upload its statement to fill the gaps.</span></div></li>
    </ol></section>
    <p className="note">Every message that contains one of these words is sent here, including any from friends. Anything that isn’t a completed payment, OTPs included, is dropped straight away and not saved.</p>
  </div>;
}
