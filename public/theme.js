// Puts the chosen theme on before anything is drawn, so the screen never flashes in another one.
// The theme is kept in the database and copied here. Light or dark is only for Classic, and stays on this device: 'auto' follows it.
(() => {
  const root = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)');
  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const keep = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private browsing */ } };
  // An earlier version kept light or dark under the name 'theme'.
  const old = read('theme');
  if (old === 'light' || old === 'dark' || old === 'auto') { keep('mode', old); keep('theme', null); }
  let mode = ['light', 'dark'].includes(read('mode')) ? read('mode') : 'auto', look = 'classic', bar = null;
  try { const t = JSON.parse(read('theme')); if (/^[a-z]{3,12}$/.test(t)) look = t; } catch { /* the first look is used */ }
  if (look !== 'classic' && /^#[0-9a-f]{6}$/.test(read('theme-bar'))) bar = read('theme-bar');
  const show = () => {
    root.dataset.theme = look;
    root.dataset.mode = mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode;
    const clock = look === 'classic' ? (root.dataset.mode === 'dark' ? '#0f1226' : '#eef1f6') : bar;
    if (clock) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', clock);
  };
  dark.addEventListener('change', show);
  window.appTheme = {
    mode: () => mode,
    setMode(v) { mode = v; keep('mode', v); show(); },
    wear(id, colour) { look = id; bar = colour; keep('theme', JSON.stringify(id)); keep('theme-bar', id === 'classic' ? null : colour); root.style.background = ''; show(); },
  };
  show();
  if (bar) root.style.background = bar;
})();
