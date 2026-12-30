import { useState } from 'react';
import { rupees } from '../shared/money.js';
import { dayName } from '../shared/dates.js';
import { useApp, useLoad, Loading, Top, Sheet, Seg, Icon, Link, accountName } from './lib.jsx';
import { EntrySheet, clock } from './Payments.jsx';

const EMPTY = { all: 'Payments show here as they arrive.', message: 'No payment has come from a bank message yet.', statement: 'No statement has been uploaded yet.', hand: 'Nothing has been added by hand yet.' };
/** Where every payment came from, in the order things arrived. */
export function Logs() {
  const [show, setShow] = useState('all'), [limit, setLimit] = useState(100), [open, setOpen] = useState(null), [file, setFile] = useState(null);
  const { data, error } = useLoad(`/logs?show=${show}&limit=${limit}`);
  if (!data) return <div className="main"><Top title="Logs" back="/" /><Loading error={error} /></div>;
  const days = Map.groupBy(data.items, (x) => x.at.slice(0, 10)), { phone } = data;
  return <div className="main rise">
    <Top title="Logs" back="/" sub="How each payment got here, newest first." />
    <Link to="/iphone" className="rows" style={{ textDecoration: 'none', display: 'block', marginBottom: 16 }}><div className="row" style={{ '--c': 'var(--in-fill)' }}><div className="badge"><Icon name="phone" /></div><div style={{ minWidth: 0 }}><b>{phone.last ? `${dayName(phone.last.slice(0, 10))}, ${clock(phone.last.slice(11))}` : phone.on ? 'Waiting for the first message' : 'iPhone messages are not connected'}</b><small>{phone.last ? 'Last message from your iPhone. If a newer one is missing here, the shortcut didn’t reach the app.' : 'Tap to see the steps'}</small></div><Icon name="right" /></div></Link>
    <div style={{ marginBottom: 16 }}><Seg label="What to show" value={show} set={(v) => { setShow(v); setLimit(100); }} options={[['all', 'All'], ['message', 'Messages'], ['statement', 'Statements'], ['hand', 'By hand']]} /></div>
    {data.items.length ? [...days].map(([d, list]) => <div key={d} style={{ marginBottom: 18 }}><div className="day"><span>{dayName(d)}</span></div><div className="rows">{list.map((x) => <Line key={`${x.kind}${x.id}`} x={x} open={setOpen} file={setFile} />)}</div></div>) : <div className="card empty"><b>Nothing here yet</b><span>{EMPTY[show]}</span></div>}
    {data.total > data.items.length && <button className="btn wide" onClick={() => setLimit(limit + 100)}>Show older</button>}
    {file && !open && <FileSheet f={file} open={setOpen} onClose={() => setFile(null)} />}
    {open && <EntrySheet id={open} onClose={() => setOpen(null)} />}
  </div>;
}
const Money = ({ x }) => <div className={`amt num ${x.direction}`}>{x.direction === 'in' ? '+' : '−'}{rupees(x.amount)}</div>;
function Line({ x, open, file }) {
  const at = clock(x.at.slice(11));
  if (x.unread) return <Link to="/label" className="row" style={{ '--c': 'var(--due-fill)' }}><div className="badge">💬</div><div style={{ minWidth: 0 }}><b>A message I couldn’t read fully</b><small><span>{at}</span><span className="tag due">Needs a look</span></small></div><Icon name="right" /></Link>;
  if (x.kind === 'statement') return <button className="row" style={{ '--c': 'var(--flat)' }} onClick={() => file(x)}><div className="badge">📄</div><div style={{ minWidth: 0 }}><b style={{ overflowWrap: 'anywhere' }}>{x.name}</b><small><span>{at}</span><span className="tag">Statement</span><span>{x.added} added, {x.joined} already here{x.asked > 0 && `, ${x.asked} to check`}</span></small></div><Icon name="right" /></button>;
  return <button className="row" style={{ '--c': x.kind === 'message' ? 'var(--in-fill)' : 'var(--extra)' }} onClick={() => open(x.id)}><div className="badge">{x.kind === 'message' ? '💬' : '✍️'}</div><div style={{ minWidth: 0 }}><b>{x.label || 'No name'}</b><small><span>{at}</span><span className="tag">{x.kind === 'hand' ? 'Added by hand' : x.pasted ? 'Pasted message' : 'Message'}</span>{x.file && <span className="tag in">Also in a statement</span>}{x.status === 'removed' && <span className="tag due">Removed</span>}{x.status === 'ask' && <span className="tag due">Possible repeat</span>}{x.date !== x.at.slice(0, 10) && <span>Paid on {dayName(x.date)}</span>}</small></div><Money x={x} /></button>;
}
function FileSheet({ f, open, onClose }) {
  const { base } = useApp(), { data, error } = useLoad(`/logs/${f.id}`), a = base.accounts.find((x) => x.id === f.account_id);
  return <Sheet title="Statement" onClose={onClose}><div><b style={{ overflowWrap: 'anywhere' }}>{f.name}</b><p className="soft small">{a ? `${accountName(a)}, ` : ''}{dayName(f.first_date)} to {dayName(f.last_date)}. Uploaded on {dayName(f.at.slice(0, 10))}, {clock(f.at.slice(11))}.</p></div>
    {!data ? <Loading error={error} /> : <div className="rows">{data.map((e) => <button key={e.id} className="row" style={{ '--c': 'var(--flat)' }} onClick={() => open(e.id)}><div className="badge">{e.by_message ? '💬' : '📄'}</div><div style={{ minWidth: 0 }}><b>{e.label || 'No name'}</b><small><span>{dayName(e.date)}</span><span className="tag">{e.by_message ? 'Also came by message' : 'Only in the statement'}</span>{e.status === 'removed' && <span className="tag due">Removed</span>}</small></div><Money x={e} /></button>)}</div>}</Sheet>;
}
