import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { state, act } from '../app.js';
import { topicRow, levelOf } from './shared.js';
import { buildTopicIndex, searchTopics } from '../engine/search.js';
import { progressBar, empty } from '../ui/components.js';
import { debounce } from '../core/util.js';
import { pathProgress } from './home.js';
import { nextInPath } from '../engine/adaptive.js';
import { topicHref } from './shared.js';

let index;

export async function topicsView(ctx) {
  ctx.setTitle('Topics');
  index = index || buildTopicIndex(D.list);
  const f = { q: ctx.query.q || '', level: ctx.query.level || 'all', cat: ctx.query.cat || 'all', status: ctx.query.status || 'all' };
  const results = h('div', { class: 'topic-results' });
  const count = h('p', { class: 'muted', 'aria-live': 'polite' });
  const mode = () => state().prefs.mode;

  const sel = (name, opts, val, on) => h('label', { class: 'field' }, h('span', null, name), h('select', { onChange: (e) => on(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l))));
  const search = h('input', { type: 'search', value: f.q, placeholder: 'Search topics, sections and questions…', 'aria-label': 'Search topics', onInput: debounce((e) => { f.q = e.target.value; draw(); }, 120) });

  function filtered() {
    let list = D.list;
    if (f.q.trim()) { const hits = searchTopics(index, f.q, 60); const order = new Map(hits.map((h2, i) => [h2.topicId, i])); list = list.filter((t) => order.has(t.id)).sort((a, b) => order.get(a.id) - order.get(b.id)); }
    if (f.level !== 'all') list = list.filter((t) => t.level === f.level);
    if (f.cat !== 'all') list = list.filter((t) => t.category === f.cat);
    if (f.status !== 'all') {
      const st = state();
      list = list.filter((t) => {
        const ts = st.topics[t.id] || {}; const fl = ts.flags || {}; const lvl = levelOf(t);
        return { new: lvl === 'new', progress: ts.status === 'in-progress', completed: ts.status === 'completed', revision: fl.revision || fl.difficult || (st.revisions[t.id] && st.revisions[t.id].active), bookmarked: fl.bookmarked, mastered: lvl === 'mastered' }[f.status];
      });
    }
    return list;
  }
  function draw() {
    const list = filtered();
    count.textContent = `${list.length} of ${D.list.length} topics`;
    if (!list.length) { setChildren(results, empty('No topics match', 'Try removing a filter or searching for something broader.')); return; }
    if (f.q.trim() || f.cat !== 'all' || f.level !== 'all' || f.status !== 'all') { setChildren(results, h('ul', { class: 'topic-list' }, list.map((t) => topicRow(t)))); return; }
    setChildren(results, ...D.categories.map((c) => { const items = list.filter((t) => t.category === c.id); return items.length ? h('section', { class: 'cat-block' }, h('h2', { style: { '--cat': c.color } }, c.title), h('p', { class: 'muted' }, c.blurb), h('ul', { class: 'topic-list' }, items.map((t) => topicRow(t)))) : null; }));
  }

  const modeToggle = h('div', { class: 'seg', role: 'group', 'aria-label': 'Learning mode' }, [['guided', 'Guided path'], ['explore', 'Explore freely']].map(([v, l]) => h('button', { class: v === mode() ? 'on' : '', type: 'button', 'aria-pressed': String(v === mode()), onClick: () => { act((s) => { s.prefs.mode = v; }); modeToggle.querySelectorAll('button').forEach((b, i) => { const on = i === (v === 'guided' ? 0 : 1); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); drawPaths(); } }, l)));
  const pathsBox = h('div');
  function drawPaths() {
    const st = state();
    if (st.prefs.mode !== 'guided') { setChildren(pathsBox, h('p', { class: 'muted' }, 'Explore mode: open any topic. Prerequisites are shown on each topic, never enforced.')); return; }
    setChildren(pathsBox, h('div', { class: 'path-tabs' }, D.paths.map((p) => { const pp = pathProgress(st, p); const cur = st.prefs.pathId === p.id; return h('details', { class: 'path', open: cur }, h('summary', null, h('strong', null, p.title), h('span', { class: 'muted small' }, ` ${pp.done}/${pp.total}`), cur ? h('span', { class: 'chip static on' }, 'My path') : null),
      h('p', { class: 'muted' }, p.blurb), progressBar(pp.done, pp.total, `${p.title} progress`),
      h('ol', { class: 'path-steps' }, p.topics.map((id) => { const t = D.topics[id]; const done = st.topics[id] && st.topics[id].status === 'completed'; return h('li', { class: done ? 'done' : '' }, h('a', { href: topicHref(id, { path: p.id }) }, t.title)); })),
      h('div', { class: 'row' }, h('a', { class: 'btn small primary', href: topicHref((nextInPath(st, p, D.topics) || { topicId: p.topics[0] }).topicId, { path: p.id }) }, pp.done === pp.total ? 'Review the path' : pp.done ? 'Continue' : 'Start'), cur ? null : h('button', { class: 'btn small', type: 'button', onClick: () => { act((s) => { s.prefs.pathId = p.id; }); drawPaths(); } }, 'Set as my path'))); })));
  }

  const root = h('div', { class: 'view' }, h('h1', null, 'Topics'), h('p', { class: 'lede' }, 'Follow a guided path, or explore freely: search, filter by level, category or your own progress.'), modeToggle, pathsBox,
    h('div', { class: 'filters' }, search,
      sel('Level', [['all', 'All levels'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']], f.level, (v) => { f.level = v; draw(); }),
      sel('Category', [['all', 'All categories'], ...D.categories.map((c) => [c.id, c.title])], f.cat, (v) => { f.cat = v; draw(); }),
      sel('Progress', [['all', 'Any progress'], ['new', 'Not started'], ['progress', 'In progress'], ['completed', 'Lesson completed'], ['revision', 'Needs revision'], ['bookmarked', 'Bookmarked'], ['mastered', 'Mastered']], f.status, (v) => { f.status = v; draw(); })),
    count, results);
  drawPaths(); draw();
  return root;
}
