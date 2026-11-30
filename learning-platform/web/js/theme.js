// Theme: 'auto' follows the OS; 'light'/'dark' force it. Applied as data-theme on <html>.
export function applyTheme(pref) {
  const root = document.documentElement;
  if (pref === 'light' || pref === 'dark') root.setAttribute('data-theme', pref);
  else root.removeAttribute('data-theme');
}
