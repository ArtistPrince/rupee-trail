// Picks light or dark before the page is drawn, so the wrong colours never flash.
// The choice stays on this device: 'auto' follows the phone or laptop.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const get = () => { try { const v = localStorage.getItem('theme'); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; } };
  const show = (v) => {
    const now = v === 'auto' ? (dark.matches ? 'dark' : 'light') : v;
    document.documentElement.dataset.theme = now;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', now === 'dark' ? '#0f1226' : '#eef1f6');
  };
  let choice = get();
  dark.addEventListener('change', () => show(choice));
  window.appTheme = { get: () => choice, set(v) { choice = v; try { localStorage.setItem('theme', v); } catch { /* private window: lasts until the page closes */ } show(v); } };
  show(choice);
})();
