import { useEffect, useRef, useState } from 'react';
import { Icon } from './lib.jsx';

const FAR = 64;
/** Pull the page down from its top to refresh it. An app opened from the Home Screen has no refresh button of its own. */
export function Pull({ refresh }) {
  const dot = useRef(null), run = useRef(refresh), [busy, setBusy] = useState(false), doing = useRef(false);
  run.current = refresh;
  useEffect(() => {
    let from = null, way = null, far = 0;
    const show = (y) => { far = y; const d = dot.current; if (!d) return; d.style.setProperty('--pull', `${y}px`); d.style.setProperty('--turn', `${y * 4}deg`); d.dataset.on = y > 4 ? '1' : ''; d.dataset.ready = y >= FAR ? '1' : ''; };
    const start = (e) => { way = null; from = e.touches.length === 1 && window.scrollY <= 0 && !doing.current && !document.querySelector('.sheet') ? e.touches[0] : null; if (from) from = { x: from.clientX, y: from.clientY }; };
    const move = (e) => {
      if (!from) return;
      const x = e.touches[0].clientX - from.x, y = e.touches[0].clientY - from.y;
      // The first few pixels decide: sideways and upwards stay with the page.
      if (!way) { if (Math.hypot(x, y) < 6) return; way = y > Math.abs(x) ? 'down' : 'other'; }
      if (way !== 'down') { from = null; return; }
      if (e.cancelable) e.preventDefault();
      show(Math.max(0, Math.min(96, y * 0.5)));
    };
    const end = async () => {
      if (!from) return;
      from = null;
      if (far < FAR) { show(0); return; }
      doing.current = true; setBusy(true); show(FAR);
      try { await run.current(); } finally { doing.current = false; setBusy(false); show(0); }
    };
    const stop = () => { from = null; if (!doing.current) show(0); };
    document.addEventListener('touchstart', start, { passive: true }); document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end); document.addEventListener('touchcancel', stop);
    return () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchmove', move); document.removeEventListener('touchend', end); document.removeEventListener('touchcancel', stop); };
  }, []);
  return <div ref={dot} className={`pull ${busy ? 'busy' : ''}`} role="status"><Icon name="refresh" />{busy && <span className="sr">Refreshing</span>}</div>;
}
