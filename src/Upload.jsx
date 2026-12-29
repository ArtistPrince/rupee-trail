import { useRef, useState } from 'react';
import { rupees } from '../shared/money.js';
import { dayName, monthName } from '../shared/dates.js';
import { readGrid } from '../shared/statement.js';
import { bankName } from '../shared/banks.js';
import { useApp, useLoad, useAction, api, Icon, Top, Link, accountName } from './lib.jsx';

const several = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Upload() {
  const input = useRef(null), [over, setOver] = useState(false), [jobs, setJobs] = useState([]);
  const put = (id, v) => setJobs((l) => l.map((j) => (j.id === id ? { ...j, ...v } : j)));
  const read = async (job, password) => {
    put(job.id, { state: 'reading', error: null });
    try {
      const { readFile } = await import('./reader.js');
      const r = await readFile(job.file, password);
      if (r.kind === 'scan') put(job.id, { state: 'failed', error: 'This PDF is a picture of a statement, so there is no text to read. Download the statement from your bank’s app or website instead of scanning it.' });
      else if (r.kind === 'unknown') put(job.id, r.grid?.some((x) => x.length > 3) ? { state: 'map', grid: r.grid } : { state: 'failed', error: 'I couldn’t find the table of payments in this file. Try the Excel or CSV version from the same bank.' });
      else if (!r.rows?.length) put(job.id, { state: 'failed', error: 'There are no payments in this file.' });
      else put(job.id, { state: 'check', result: r });
    } catch (e) { put(job.id, e.code === 'PASSWORD_NEEDED' ? { state: 'locked' } : e.code === 'PASSWORD' ? { state: 'locked', error: e.message } : { state: 'failed', error: e.code === undefined && e.message ? e.message : 'This file could not be read.' }); }
  };
  const take = (files) => { const fresh = [...files].slice(0, 24).map((file) => ({ id: crypto.randomUUID(), file, state: 'reading' })); setJobs((l) => [...fresh, ...l]); (async () => { for (const j of fresh) await read(j); })(); };
  return <div className="main">
    <Top title="Add payments" back="/" />
    <div className="two"><div>
      <label className={`dropzone ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
        <Icon name="upload" /><h2>Choose statements</h2><span className="soft small">PDF, Excel, or CSV from your bank, Google Pay, PhonePe, or Paytm. Old months are fine, and so are several files at once. If a file has a password, you’ll be asked for it after you choose it.</span>
        <input ref={input} type="file" className="sr" multiple accept=".pdf,.xls,.xlsx,.csv,.txt,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { take(e.target.files); e.target.value = ''; }} /><span className="btn go" aria-hidden="true">Choose files</span>
      </label>
      {jobs.map((j) => <Job key={j.id} j={j} put={(v) => put(j.id, v)} read={(p) => read(j, p)} drop={() => setJobs((l) => l.filter((x) => x.id !== j.id))} />)}
      <p className="note">Files are opened on this device. The file and its password are never sent or saved. Only the payments inside go to your account, with long account numbers hidden.</p>
    </div><div><Paste /><Past /></div></div>
  </div>;
}

function Job({ j, put, read, drop }) {
  const [pw, setPw] = useState('');
  return <section className="card form"><div className="headrow" style={{ margin: 0 }}><h3 style={{ overflowWrap: 'anywhere' }}>{j.file.name}</h3>{j.state !== 'saving' && <button className="textbtn" onClick={drop}>{j.state === 'done' ? 'Close' : 'Cancel'}</button>}</div>
    {j.state === 'reading' && <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><div className="spin" />Reading it on this device</div>}
    {j.state === 'failed' && <p className="err">{j.error}</p>}
    {j.state === 'locked' && <form className="form" onSubmit={(e) => { e.preventDefault(); read(pw); setPw(''); }}><label className="field"><span>This file is locked. Enter its password.</span><input className="input" type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>{j.error && <p className="err">{j.error}</p>}<p className="soft small">Your bank’s email or app says what the password is. It is used only on this device.</p><button className="btn go">Open file</button></form>}
    {j.state === 'map' && <MapColumns grid={j.grid} done={(r) => put({ state: 'check', result: r })} />}
    {(j.state === 'check' || j.state === 'saving') && <Check j={j} put={put} />}
    {j.state === 'done' && <Done r={j.saved} />}
  </section>;
}

function Check({ j, put }) {
  const { base } = useApp(), [run, busy] = useAction(), r = j.result;
  const guess = base.accounts.find((a) => a.kind === 'bank' && r.last4 && a.last4 && r.last4.endsWith(a.last4.slice(-r.last4.length)) && (!r.bank || !a.bank || a.bank === r.bank));
  const [acc, setAcc] = useState(guess?.id || (r.last4 ? 'new' : '')), [all, setAll] = useState(false), [last, setLast] = useState('');
  const months = Map.groupBy([...r.rows].sort((a, b) => (a.date < b.date ? -1 : 1)), (x) => x.date.slice(0, 7)), days = r.rows.map((x) => x.date).sort();
  const sum = (d) => r.rows.filter((x) => x.direction === d).reduce((n, x) => n + x.amount, 0);
  const wrong = r.proof.wrong.length, needs = r.kind === 'bank' && (!acc || (acc === 'other' && !/^\d{4}$/.test(last)));
  const save = async () => {
    put({ state: 'saving' });
    const out = await run(() => api('POST', '/imports', { name: j.file.name, kind: r.kind, rows: r.rows, bank: r.bank, last4: acc === 'other' ? last : r.last4, account_id: acc && !['new', 'other'].includes(acc) ? acc : null }));
    put(out ? { state: 'done', saved: { ...out, months: [...months.keys()] } } : { state: 'check' });
  };
  return <>
    <p><b>{several(r.rows.length, 'payment')}</b> from {dayName(days[0])} {days[0].slice(0, 4)} to {dayName(days.at(-1))} {days.at(-1).slice(0, 4)}. <span className="in">{rupees(sum('in'))} in</span>, <span className="out">{rupees(sum('out'))} out</span>.</p>
    {r.proof.checked > 0 && (wrong ? <p className="note out">The running balance doesn’t add up at {several(wrong, 'place')}, first near {dayName(r.proof.wrong[0].date)}. Check those payments below before you save.</p> : <p className="note in">✓ The running balance adds up on every row, so nothing was missed or misread.</p>)}
    {r.proof.checked === 0 && r.kind === 'bank' && <p className="note">This statement has no running balance to check against. Look through the list before you save.</p>}
    {(r.unsure > 0 || r.skipped > 0) && <p className="note due">{[r.unsure > 0 && `${several(r.unsure, 'row')} didn’t say whether money came in or went out, so ${r.unsure === 1 ? 'it was' : 'they were'} left out.`, r.skipped > 0 && `${several(r.skipped, 'row')} with no amount, or a failed payment, ${r.skipped === 1 ? 'was' : 'were'} left out.`].filter(Boolean).join(' ')}</p>}
    {r.kind === 'bank' && <label className="field"><span>Which account is this?</span><select className="input" value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">Choose</option>{r.last4 && !guess && <option value="new">{`${bankName(r.bank)} ending ${r.last4} (new)`}</option>}{base.accounts.map((a) => <option key={a.id} value={a.id}>{accountName(a)}</option>)}<option value="other">Another account</option></select></label>}
    {acc === 'other' && <label className="field"><span>Its last 4 digits. The full number is never needed.</span><input className="input num" inputMode="numeric" maxLength={4} value={last} onChange={(e) => setLast(e.target.value.replace(/\D/g, ''))} /></label>}
    <button type="button" className="textbtn" style={{ textAlign: 'left' }} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Hide the list' : 'Look through the list'}</button>
    {all && <div className="scroll" style={{ maxHeight: 360 }}><table className="plain"><thead><tr><th>Date</th><th style={{ textAlign: 'left' }}>Name</th><th>Amount</th></tr></thead><tbody>{r.rows.slice(0, 1500).map((x, i) => <tr key={i}><td>{dayName(x.date).split(', ')[1]}</td><td style={{ textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{x.payee || x.vpa || x.narration || 'No name'}</td><td className={`num ${x.direction}`}>{x.direction === 'in' ? '+' : '−'}{rupees(x.amount)}</td></tr>)}</tbody></table></div>}
    <button className="btn go wide" disabled={busy || needs || j.state === 'saving'} onClick={save}>{j.state === 'saving' ? 'Saving' : `Save ${several(r.rows.length, 'payment')}`}</button>
  </>;
}
function Done({ r }) {
  const { setMonth } = useApp(), m = r.months.at(-1);
  return <><p className="note in"><b>✓ {several(r.added, 'new payment')} added.</b>{r.joined > 0 && ` ${several(r.joined, 'was', 'were').replace(/^(\d+) (was|were)$/, '$1 $2')} already here from your messages or another statement, so ${r.joined === 1 ? 'it is' : 'they are'} counted once.`}{r.repeated > 0 && ` ${r.repeated} had been uploaded before.`}{r.asked > 0 && ` ${r.asked} might be a repeat, and I need you to check.`}</p><p className="soft small">Sorted into {r.months.map((x) => monthName(x, true)).join(', ')}.</p><div className="btnrow"><Link className="btn go" to="/" onClick={() => setMonth(m)}>See {monthName(m).split(' ')[0]}</Link><Link className="btn" to="/label" onClick={() => setMonth(m)}>Add labels</Link></div></>;
}

/** For a bank whose headings the app doesn't know: the person says which column is which. */
function MapColumns({ grid, done }) {
  const wide = Math.max(...grid.slice(0, 200).map((r) => r.length)), rows = grid.filter((r) => r.filter((c) => String(c).trim()).length > 2);
  const [map, setMap] = useState({}), [err, setErr] = useState(null);
  const ROLES = [['date', 'Date'], ['desc', 'Details'], ['debit', 'Money out'], ['credit', 'Money in'], ['amount', 'Amount (one column)'], ['type', 'Dr or Cr'], ['balance', 'Balance'], ['ref', 'Reference']];
  const go = () => { const m = Object.fromEntries(Object.entries(map).filter(([, v]) => v !== '')); if (!('date' in m) || !(('debit' in m && 'credit' in m) || 'amount' in m)) return setErr('Choose the date column, and either money out and money in, or one amount column.'); const r = readGrid(grid, { map: m, above: grid.slice(0, 12).map((x) => x.join(' ')).join('\n') }); return r.rows?.length ? done(r) : setErr('No payments were found with those columns. Check the choices.'); };
  return <><p>I don’t know this bank’s layout yet. Say which column is which, once.</p><div className="scroll"><table className="plain"><tbody>{rows.slice(0, 6).map((r, i) => <tr key={i}>{Array.from({ length: wide }, (_, k) => <td key={k} style={{ textAlign: 'left' }}>{String(r[k] ?? '').slice(0, 26)}</td>)}</tr>)}</tbody></table></div><div className="pair">{ROLES.map(([k, t]) => <label className="field" key={k}><span>{t}</span><select className="input" value={map[k] ?? ''} onChange={(e) => setMap({ ...map, [k]: e.target.value === '' ? '' : Number(e.target.value) })}><option value="">None</option>{Array.from({ length: wide }, (_, i) => <option key={i} value={i}>{`${i + 1}: ${String(rows[0]?.[i] || rows[1]?.[i] || '').slice(0, 22)}`}</option>)}</select></label>)}</div>{err && <p className="err">{err}</p>}<button className="btn go" onClick={go}>Read the payments</button></>;
}

function Paste() {
  const { say } = useApp(), [run, busy] = useAction(), [t, setT] = useState(''), [r, setR] = useState(null);
  const save = async () => { const x = await run(() => api('POST', '/paste', { text: t })); if (x) { setR(x); if (x.tally.added || x.tally.joined || x.tally.asked) setT(''); else say('Nothing was added.'); } };
  const say2 = r && [r.tally.added && `${r.tally.added} added`, (r.tally.joined || r.tally.repeated) && `${(r.tally.joined || 0) + (r.tally.repeated || 0)} already here`, r.tally.asked && `${r.tally.asked} to check`, r.tally.unread && `${r.tally.unread} not clear, waiting under To label`, r.tally.ignored && `${r.tally.ignored} left out because ${r.tally.ignored === 1 ? "it isn't a completed payment" : "they aren't completed payments"}`].filter(Boolean).join('; ');
  return <section className="card form"><h2>Paste bank messages</h2><label className="field"><span>Put an empty line between two messages</span><textarea className="input" value={t} onChange={(e) => setT(e.target.value)} placeholder="Paste here" /></label>{say2 && <p className="note" role="status">{say2}.</p>}<button className="btn go" disabled={busy || !t.trim()} onClick={save}>Read messages</button><Link className="textbtn" to="/iphone">Have your iPhone do this by itself</Link></section>;
}
function Past() {
  const { data } = useLoad('/imports'), { base } = useApp(), [run, busy] = useAction(), [sure, setSure] = useState(null);
  if (!data?.length) return null;
  return <section className="card"><h2>Uploaded before</h2>{data.slice(0, 30).map((i) => <div key={i.id} style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}><div className="headrow" style={{ margin: 0 }}><b style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{i.name}</b><button className="textbtn" onClick={() => setSure(sure === i.id ? null : i.id)}>Remove</button></div><div className="soft small">{i.account_id ? `${accountName(base.accounts.find((a) => a.id === i.account_id))}, ` : ''}{dayName(i.first_date)} to {dayName(i.last_date)}. {i.added} added, {i.joined} already here.</div>{sure === i.id && <div className="note" style={{ marginTop: 8 }}>This takes back the payments only this file added.<div className="btnrow" style={{ marginTop: 10 }}><button className="btn danger" disabled={busy} onClick={() => run(() => api('DELETE', `/imports/${i.id}`), 'Removed.')}>Remove</button><button className="btn" onClick={() => setSure(null)}>Keep</button></div></div>}</div>)}</section>;
}
