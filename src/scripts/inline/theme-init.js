// Runs in <head> before first paint (classic inline script; its SHA-256 is
// added to the CSP by astro.config.mjs, so edit freely).
// Mark that scripts run, so JS-only states (collapsed menu, pending
// reveals, pause buttons) never hide content when JavaScript is off.
document.documentElement.classList.add('js');
// Apply a saved theme before first paint. Stored only when the visitor picks
// a theme other than the system one (Header.astro); never sent anywhere.
try {
  const saved = localStorage.getItem('theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
} catch (_) {}
