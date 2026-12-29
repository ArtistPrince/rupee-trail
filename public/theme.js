// Puts the chosen look on before anything is drawn, so the screen never flashes in another one.
try { var t = JSON.parse(localStorage.getItem('theme')); if (/^[a-z]{3,12}$/.test(t)) { document.documentElement.dataset.theme = t; var b = localStorage.getItem('theme-bar'); if (/^#[0-9a-f]{6}$/.test(b)) document.documentElement.style.background = b; } } catch (e) { /* the first look is used */ }
