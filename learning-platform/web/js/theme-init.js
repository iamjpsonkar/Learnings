// Apply the saved theme before first paint to avoid a flash. Kept as an external file so the page can forbid inline scripts (CSP).
try {
  var s = JSON.parse(localStorage.getItem('learnings.progress.v1') || '{}');
  var t = s.prefs && s.prefs.theme;
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
} catch (e) { /* storage blocked: fall back to the system theme */ }
