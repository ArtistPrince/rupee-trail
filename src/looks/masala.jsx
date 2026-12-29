import '@fontsource/laila/latin-600.css';
import '@fontsource/laila/latin-ext-600.css';
import '@fontsource/laila/latin-700.css';
import '@fontsource/laila/latin-ext-700.css';
import '@fontsource/hind/latin-400.css';
import '@fontsource/hind/latin-ext-400.css';
import '@fontsource/hind/latin-600.css';
import '@fontsource/hind/latin-ext-600.css';
import '@fontsource/hind/latin-700.css';
import '@fontsource/hind/latin-ext-700.css';
import './masala.css';
import { rupees, shortRupees } from '../../shared/money.js';
import { Count, go } from '../lib.jsx';
import { useParts, num, Keys, Figures } from '../heroes.jsx';

// ---- Masala box: seven bowls in a round tin, each heaped by what the category cost ----
const R = 57, AT = [[0, 0], ...Array.from({ length: 6 }, (_, i) => [118 * Math.sin((i * Math.PI) / 3 - 0.52), -118 * Math.cos((i * Math.PI) / 3 - 0.52)])];
const heap = (r, seed) => { let p = ''; for (let i = 0; i <= 40; i++) { const t = (i / 40) * 2 * Math.PI, q = r * (1 + 0.035 * Math.sin(5 * t + seed) + 0.03 * Math.sin(9 * t + seed * 2)); p += `${i ? 'L' : 'M'}${(q * Math.cos(t)).toFixed(1)} ${(q * Math.sin(t)).toFixed(1)}`; } return `${p}Z`; };
export default function Masala({ s, base, pick, say }) {
  const parts = useParts(s, base, 6), max = Math.max(...parts.map((c) => c.v), 1);
  return <section className="h-masala"><div className="a-text">{pick}<div className="lead">You spent</div><div className="big num"><Count value={s.now.spent} /></div><p>{say}</p><Keys s={s} /></div>
    <div className="a-tin"><svg viewBox="-190 -190 380 380" role="group" aria-label="Your biggest costs. A fuller bowl cost more."><defs><pattern id="grain" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(23)"><circle cx="2" cy="2" r="0.900" fill="#3a1508" opacity=".3" /><circle cx="6.500" cy="5" r="0.700" fill="#fff" opacity=".6" /><circle cx="3.500" cy="7.500" r="0.600" fill="#3a1508" opacity=".2" /></pattern><radialGradient id="steel" cx=".4" cy=".35"><stop offset="0" stopColor="#fff" /><stop offset=".7" stopColor="#dfe3e6" /><stop offset="1" stopColor="#aeb6bc" /></radialGradient></defs>
      {AT.map(([x, y], i) => { const c = parts[i], r = c ? Math.max(24, (R - 7) * Math.sqrt(c.v / max)) : 0, name = !c ? '' : c.g === 'unsorted' ? 'Unsorted' : c.name.length < 13 ? c.name : c.name.split(/ and |,| /)[0];
        return <g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}><circle r={R} fill="url(#steel)" /><circle r={R - 1} className="a-rim" /><circle r={R - 7} className="a-base" />{c && <g role="link" tabIndex={0} aria-label={`${c.name}: ${rupees(c.v)}`} onClick={() => go(c.to)} onKeyDown={(e) => e.key === 'Enter' && go(c.to)} style={{ cursor: 'pointer' }}><circle r={R} fill="transparent" /><g className="a-heap" style={{ animationDelay: `${200 + i * 110}ms` }}><path d={heap(r, i * 1.7)} fill={`var(--${c.g})`} /><path d={heap(r, i * 1.7)} fill="url(#grain)" /><path d={heap(r * 0.62, i + 2)} fill="#fff" opacity=".16" transform="translate(-2 -3)" /></g><text y="-3" textAnchor="middle" className="a-n">{name}</text><text y="16" textAnchor="middle" className="a-v">{c.v >= 10000000 ? shortRupees(c.v) : num(c.v)}</text></g>}</g>; })}</svg></div><Figures s={s} /></section>;
}
Masala.owns = ['tiles'];
