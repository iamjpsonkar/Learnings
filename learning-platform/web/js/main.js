// Bootstrap: load content, register routes, wire the header (search, theme, due-revision badge), start the router.
import { h, setChildren } from './core/dom.js';
import { route, setNotFound, start, parseHash, navigate } from './core/router.js';
import { loadContent, D } from './core/data.js';
import { app, state } from './app.js';
import { applyTheme } from './theme.js';
import { log } from './core/log.js';
import { revisionBuckets } from './engine/srs.js';
import { buildTopicIndex, searchTopics } from './engine/search.js';
import { debounce } from './core/util.js';
import { setupOffline } from './offline.js';

import { homeView } from './views/home.js';
import { topicsView } from './views/topics.js';
import { topicView } from './views/topic.js';
import { searchView } from './views/search.js';
import { settingsView } from './views/settings.js';
import { revisionView } from './views/revision.js';
import { revisionSessionView } from './views/revisionSession.js';
import { practiceView } from './views/practice.js';
import { interviewView } from './views/interviewSim.js';
import { flashcardsView } from './views/flashcardsView.js';
import { mapView } from './views/map.js';
import { dashboardView } from './views/dashboard.js';
import { notesIndexView, noteView } from './views/notes.js';
import { aiQuizView } from './views/aiQuiz.js';
import { examView } from './views/exam.js';
import { glossaryView } from './views/glossary.js';
import { myNotesView } from './views/myNotes.js';

window.addEventListener('error', (e) => log.error('window.error', { message: e.message, at: `${(e.filename || '').split('/').pop()}:${e.lineno}` }));
window.addEventListener('unhandledrejection', (e) => log.error('window.unhandled_rejection', { reason: String(e.reason && e.reason.message || e.reason) }));

const banner = document.getElementById('banner');
function showBanner(text) { banner.hidden = false; banner.textContent = text; }

function showUpdateBanner(apply) {
  banner.hidden = false;
  banner.replaceChildren('A new version of this site is ready. ', h('button', { class: 'btn small primary', type: 'button', onClick: apply }, 'Reload now'), ' ', h('button', { class: 'btn small ghost', type: 'button', onClick: () => { banner.hidden = true; } }, 'Later'));
}

function updateTheme() {
  const pref = state().prefs.theme;
  applyTheme(pref);
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  const btn = document.getElementById('theme-btn');
  btn.textContent = dark ? '☀' : '☾';
  btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}

function updateBadge() {
  const b = revisionBuckets(state(), app.now());
  const n = b.overdue.length + b.today.length;
  const el = document.getElementById('rev-badge');
  el.hidden = n === 0;
  el.textContent = String(n);
  el.setAttribute('aria-label', `${n} revisions due`);
}

function markNav() {
  const seg = parseHash().path.split('/')[1] || '';
  const map = { topic: 'topics', topics: 'topics', notes: 'notes', search: 'topics', glossary: 'notes', 'my-notes': 'notes' };
  document.querySelectorAll('[data-nav]').forEach((a) => { const on = a.dataset.nav === (map[seg] || seg); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}

function setupSearch() {
  const form = document.getElementById('search-form');
  const input = document.getElementById('search-input');
  const pop = document.getElementById('search-pop');
  const index = buildTopicIndex(D.list);
  const close = () => { pop.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const draw = debounce(() => {
    const q = input.value.trim();
    if (q.length < 2) return close();
    const hits = searchTopics(index, q, 6);
    setChildren(pop, ...hits.map((r) => h('a', { href: `#/topic/${r.topicId}`, role: 'option', onClick: () => { close(); input.value = ''; } }, h('strong', null, D.topics[r.topicId].title), h('small', null, r.sections[0] ? r.sections[0].title : D.topics[r.topicId].summary))),
      h('a', { href: `#/search?q=${encodeURIComponent(q)}`, class: 'all', role: 'option', onClick: close }, `Search everything for “${q}” (including library notes)`));
    pop.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }, 120);
  input.addEventListener('input', draw);
  form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (q) { close(); navigate(`/search?q=${encodeURIComponent(q)}`); } });
  document.addEventListener('click', (e) => { if (!form.contains(e.target)) close(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); input.blur(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); input.focus(); input.select(); }
  });
}

async function main() {
  const main = document.getElementById('main');
  updateTheme();
  try {
    await loadContent();
  } catch (e) {
    log.error('boot.content_failed', { reason: String(e && e.message) });
    setChildren(main, h('section', { class: 'view narrow' }, h('h1', null, 'Could not load the course content'), h('p', null, 'The content bundle failed to load. If you are running this locally, build it first with ', h('code', null, 'node learning-platform/scripts/build.mjs'), ' and serve the dist folder. Otherwise check your connection and reload.')));
    return;
  }
  if (!app.store.persistent) showBanner('Progress cannot be saved in this browser session (storage is blocked or full). You can still learn; use Settings → Export to keep a copy.');
  setupSearch();
  updateBadge();
  app.store.subscribe(() => { updateBadge(); });
  document.getElementById('theme-btn').addEventListener('click', () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
    app.store.update((s) => { s.prefs.theme = dark ? 'light' : 'dark'; });
    updateTheme();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateTheme);
  const toggle = document.querySelector('.nav-toggle');
  toggle.addEventListener('click', () => { const open = document.body.classList.toggle('nav-open'); toggle.setAttribute('aria-expanded', String(open)); });
  document.addEventListener('route:rendered', () => { markNav(); document.body.classList.remove('nav-open'); toggle.setAttribute('aria-expanded', 'false'); updateTheme(); });

  route('/', homeView);
  route('/topics', topicsView);
  route('/topic/:id', topicView);
  route('/search', searchView);
  route('/settings', settingsView);
  route('/revision', revisionView);
  route('/revision/session/:id', revisionSessionView);
  route('/practice', practiceView);
  route('/interview', interviewView);
  route('/ai-quiz', aiQuizView);
  route('/exam', examView);
  route('/glossary', glossaryView);
  route('/my-notes', myNotesView);
  route('/flashcards', flashcardsView);
  route('/map', mapView);
  route('/dashboard', dashboardView);
  route('/notes', notesIndexView);
  route('/notes/*', noteView);
  setNotFound(() => h('section', { class: 'view narrow' }, h('h1', null, 'Page not found'), h('p', null, 'There is nothing at this address. ', h('a', { href: '#/' }, 'Go to the home page'), ' or ', h('a', { href: '#/topics' }, 'browse topics'), '.')));
  await start(main);
  log.info('boot.ready', { topics: D.list.length });
  setupOffline({ enabled: state().prefs.offline !== false, onUpdateReady: showUpdateBanner });
}

main();
