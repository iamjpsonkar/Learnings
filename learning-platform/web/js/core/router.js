// Hash router: works on GitHub Pages under any repository sub-path with no server rewrites.
// Routes: '#/topic/:id?tab=quiz', '#/notes/*' (wildcard captures the remainder, may contain slashes).
import { h, clear } from './dom.js';
import { log } from './log.js';

const routes = [];
let container;
let cleanups = [];
let renderToken = 0;
let notFound;

export function route(pattern, handler) {
  const segs = pattern.split('/').filter(Boolean);
  routes.push({ pattern, segs, handler });
}
export function setNotFound(handler) { notFound = handler; }

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const query = {};
  for (const [k, v] of new URLSearchParams(queryPart)) query[k] = v;
  return { path: pathPart.startsWith('/') ? pathPart : `/${pathPart}`, query };
}

function match(path) {
  const parts = path.split('/').filter(Boolean);
  for (const r of routes) {
    const params = {};
    let ok = true;
    for (let i = 0; i < r.segs.length; i++) {
      const s = r.segs[i];
      if (s === '*') { params.rest = decodeSafe(parts.slice(i).join('/')); ok = parts.length > i; break; }
      if (i >= parts.length) { ok = false; break; }
      if (s.startsWith(':')) params[s.slice(1)] = decodeSafe(parts[i]);
      else if (s !== parts[i]) { ok = false; break; }
      if (i === r.segs.length - 1 && parts.length > r.segs.length) ok = false;
    }
    if (ok && (r.segs.length > 0 || parts.length === 0)) return { route: r, params };
  }
  return null;
}

function decodeSafe(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

export function navigate(path) {
  const target = `#${path}`;
  if (location.hash === target) render();
  else location.hash = target;
}

export function link(path, props, ...children) {
  return h('a', { href: `#${path}`, ...props }, ...children);
}

async function render() {
  const token = ++renderToken;
  const { path, query } = parseHash();
  for (const fn of cleanups) { try { fn(); } catch (e) { log.error('router.cleanup_failed', { reason: String(e) }); } }
  cleanups = [];
  const m = match(path);
  log.debug('router.navigate', { path, query: Object.keys(query), matched: m ? m.route.pattern : null });
  const ctx = {
    params: m ? m.params : {}, query, path,
    onCleanup: (fn) => cleanups.push(fn),
    setTitle: (t) => { document.title = t ? `${t} · Learnings` : 'Learnings'; },
  };
  ctx.setTitle('');
  let node;
  try {
    const handler = m ? m.route.handler : notFound;
    node = await handler(ctx);
  } catch (e) {
    log.error('router.render_failed', { path, reason: String(e && e.message), stack: String(e && e.stack).split('\n').slice(0, 3).join(' | ') });
    node = h('section', { class: 'view narrow' }, h('h1', null, 'Something went wrong'), h('p', null, 'This page failed to load. Try reloading, or go back to the home page.'), h('p', null, h('a', { href: '#/' }, 'Go home')));
  }
  if (token !== renderToken) return; // a newer navigation superseded this one
  clear(container);
  container.appendChild(node);
  window.scrollTo(0, 0);
  const heading = container.querySelector('h1');
  if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
  document.dispatchEvent(new CustomEvent('route:rendered', { detail: { path } }));
}

export function start(el) {
  container = el;
  window.addEventListener('hashchange', render);
  return render();
}

export { render as rerender };
