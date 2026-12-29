import '@fontsource-variable/unbounded';
import '@fontsource-variable/familjen-grotesk';
import './words.css';
import { rupees } from '../../shared/money.js';
import { monthName } from '../../shared/dates.js';
import { Count, Link } from '../lib.jsx';
import { kindsOf, against, useParts } from '../heroes.jsx';

// ---- Big words: no chart and no boxes. The month is one large sentence, and every amount in it can be tapped ----
const SAID = { flat: 'on flat costs', normal: 'on normal things', extra: 'on extras', unsorted: 'with no category yet' };
export default function Words({ s, base, pick, todo, nothing }) {
  const pc = against(s), parts = useParts(s, base, 99), top = parts.filter((c) => c.g !== 'unsorted').slice(0, 3), kinds = kindsOf(s), n = s.now, name = monthName(s.month).split(' ')[0], prev = monthName(s.prev).split(' ')[0]; let i = 0;
  const say = (key, children, big) => <p key={key} className={big ? 'v-one' : ''} style={{ animationDelay: `${(i += 1) * 110}ms` }}>{children}</p>, amt = (v, k, to, after = '') => <span className="v-keep"><Link to={to} className={`v-amt v-${k}`}>{rupees(v)}</Link>{after}</span>;
  return <section className="h-words">{pick}{nothing ? say('none', <>Nothing spent in {name} yet.</>, true) : <>
    {say('spent', <>In {name} you spent <Link to="/payments?direction=out" className="v-total"><Count value={n.spent} /></Link></>, true)}
    {pc !== null && say('pc', <>That is {pc === 0 ? 'the same as' : <><b className="v-pc">{Math.abs(pc)}% {pc > 0 ? 'more' : 'less'}</b> than</>} {prev}{s.current ? ' by this day' : ''}.</>)}
    {kinds.length > 0 && say('kinds', <>{kinds.map(([k], j) => <span key={k}>{j === 0 ? '' : j === kinds.length - 1 ? ' and ' : ', '}{amt(n[k], k, `/payments?group=${k}`)} {SAID[k]}</span>)}.</>)}
    {top.length > 0 && say('top', <>The most went on {top.map((c, j) => <span key={c.key}>{j === 0 ? '' : j === top.length - 1 ? ' and ' : ', '}<Link to={c.to} className="v-link">{c.name.toLowerCase().replace('emi', 'EMI').replace('wi-fi', 'Wi-Fi')}</Link></span>)}.</>)}
    {say('kept', <>You earned {amt(n.earned, 'earned', '/payments?group=earning', n.invested > 0 ? ',' : '')}{n.invested > 0 && <> invested {amt(n.invested, 'invest', '/payments?group=invest')}</>}{n.saved >= 0 ? <> and kept {amt(n.saved, 'saved', '/payments', '.')}</> : <> and went over by {amt(-n.saved, 'over', '/payments', '.')}</>}</>)}</>}
    {todo && say('todo', <><Link to="/label" className="v-link">{todo.title}</Link>.</>)}</section>;
}
Words.owns = ['tiles', 'todo'];
