// Applies the saved appearance before the first paint. Loaded as a classic,
// render-blocking script in <head> (the CSP forbids inline scripts), so it must
// stay tiny and dependency-free. Keep the key and the logic in sync with
// src/lib/theme.ts.
(function () {
  var pref = 'dark';
  try {
    var saved = localStorage.getItem('hovod_theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') pref = saved;
  } catch {
    /* storage blocked: keep the default */
  }
  var theme = pref;
  if (pref === 'system') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  var root = document.documentElement;
  root.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f7fbfa' : '#071b20');
})();
