import { useEffect, useRef } from 'react';

// ---- Keeping an open app up to date ----
// Data is loaded again every half minute while the app is on screen and in use, and at once when it comes back on screen.
// A new version of the app is loaded by itself too, and the person is put back on the same page, month and spot.

const EVERY = 30_000, VERSION_EVERY = 120_000, ASLEEP = 10 * 60_000, STILL = 2000;
const PLACE = 'place', TRIED = 'tried-version';
const read = (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } };
const keep = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const script = (html) => /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] || null;
const running = () => script([...document.scripts].map((s) => s.src).join(' '));
/** The version to load, or null. With `tell`, no connection is an error. */
async function newer(tell) {
  const mine = running(); if (!mine && !tell) return null;
  try { const r = await fetch('/', { cache: 'no-store' }), now = r.ok ? script(await r.text()) : null; return mine && now && now !== mine ? now : null; } catch { if (tell) throw new Error('No connection. Check your internet and try again.'); return null; }
}

/** The month that was open before the app loaded its new version, if that has just happened here. */
const back = read(PLACE); try { sessionStorage.removeItem(PLACE); } catch { /* private browsing */ }
const place = back && back.at === location.pathname + location.search && Date.now() - back.on < 60_000 ? back : null;
export const monthBefore = () => place?.month || null;

const typing = () => { const el = document.activeElement; return !!el && (el.isContentEditable || el.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=button])')); };
const popup = () => !!document.querySelector('.sheet');
/** Pages where an unfinished form or a file in hand could be disturbed. */
const working = () => /^\/(label|upload)/.test(location.pathname);

/** Returns what pulling the page down does: load everything again now. */
export function useFresh({ path, month, changed, say }) {
  const now = useRef(null); now.current = { month, changed, say };
  const touched = useRef(false), found = useRef(null), first = useRef(true);
  const load = useRef((id) => {
    // Never twice for the same version, so a slow rollout can't make the app load over and over.
    if (read(TRIED) === id || !keep(TRIED, id)) return;
    keep(PLACE, { at: location.pathname + location.search, month: now.current.month, y: window.scrollY, on: Date.now() }); location.reload();
  });

  // Another page is about to open anyway: the best moment for a new version.
  useEffect(() => { touched.current = false; if (first.current) { first.current = false; return; } if (found.current && !popup()) load.current(found.current); }, [path]);

  // Back to the same spot, once the page is long enough again. A touch means the person has moved on.
  useEffect(() => {
    if (!place?.y) return undefined;
    const end = Date.now() + 5000, stop = () => { clearInterval(t); for (const e of ['pointerdown', 'wheel', 'keydown']) window.removeEventListener(e, stop); };
    const t = setInterval(() => { const room = document.documentElement.scrollHeight - innerHeight; if (room >= place.y || Date.now() > end) { window.scrollTo(0, Math.min(place.y, room)); stop(); } }, 60);
    for (const e of ['pointerdown', 'wheel', 'keydown']) window.addEventListener(e, stop, { passive: true });
    return stop;
  }, []);

  useEffect(() => {
    let used = Date.now(), loaded = Date.now(), checked = Date.now(), checking = false;
    const data = () => { loaded = Date.now(); now.current.changed(); };
    const check = async () => { if (checking) return; checking = true; checked = Date.now(); found.current = await newer(); checking = false; };
    const tick = () => {
      const t = Date.now();
      if (document.hidden || t - used > ASLEEP || t - used < STILL || typing() || popup()) return;
      if (found.current && !touched.current && !working()) load.current(found.current);
      if (t - checked > VERSION_EVERY) check();
      if (t - loaded > EVERY && !(working() && touched.current)) data();
    };
    const use = () => { used = Date.now(); };
    const touch = (e) => { if (e.target.closest?.('main, .sheet')) touched.current = true; };
    const shown = () => { if (document.hidden) return; use(); if (Date.now() - loaded > 3000 && !(working() && touched.current)) data(); check(); };
    const timer = setInterval(tick, 1000), uses = ['pointerdown', 'keydown', 'wheel', 'scroll'];
    for (const e of uses) window.addEventListener(e, use, { passive: true });
    document.addEventListener('click', touch); document.addEventListener('input', touch);
    document.addEventListener('visibilitychange', shown); window.addEventListener('online', shown);
    return () => {
      clearInterval(timer); for (const e of uses) window.removeEventListener(e, use);
      document.removeEventListener('click', touch); document.removeEventListener('input', touch);
      document.removeEventListener('visibilitychange', shown); window.removeEventListener('online', shown);
    };
  }, []);

  return useRef(async () => {
    try {
      const [id] = await Promise.all([newer(true), new Promise((r) => setTimeout(r, 700)), now.current.changed()]);
      if (id) load.current(id);
      now.current.say('Up to date.');
    } catch (e) { now.current.say(e.message); }
  }).current;
}
