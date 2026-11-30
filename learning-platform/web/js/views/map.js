// Interactive learning map: topics as nodes, columns = prerequisite depth, bands = categories.
// Pan by dragging, zoom with the wheel or buttons, click (or Enter) a node for details. A list view mirrors it for keyboard/screen-reader use.
import { h, svg, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { state } from '../app.js';
import { levelOf, masteryChip, topicHref, topicFlags } from './shared.js';
import { unmetPrereqs } from '../engine/adaptive.js';
import { levelBadge } from '../ui/components.js';

const NW = 168; const NH = 44; const CW = 230; const RH = 62; const BAND_GAP = 26; const PAD = 30;

export function mapLayout(list, cols = 1) {
  const byId = new Map(list.map((t) => [t.id, t]));
  const depth = new Map();
  const dep = (id) => { if (depth.has(id)) return depth.get(id); const t = byId.get(id); const d = t.prerequisites.filter((p) => byId.has(p)).reduce((mx, p) => Math.max(mx, dep(p) + 1), 0); depth.set(id, d); return d; };
  list.forEach((t) => dep(t.id));
  const maxDepth = Math.max(0, ...depth.values());
  const colW = PAD * 2 + maxDepth * CW + NW;
  const specs = [];
  for (const c of D.categories) {
    const items = list.filter((t) => t.category === c.id);
    if (!items.length) continue;
    const stack = new Map();
    const placed = items.map((t) => { const d = depth.get(t.id); const k = stack.get(d) || 0; stack.set(d, k + 1); return { id: t.id, d, k }; });
    specs.push({ cat: c, placed, h: Math.max(...stack.values()) * RH });
  }
  const colY = Array(cols).fill(PAD);
  const pos = new Map();
  const bands = [];
  for (const s of specs) {
    const ci = colY.indexOf(Math.min(...colY)); // pack each band into the currently shortest column
    const y = colY[ci];
    const x0 = ci * colW;
    for (const p of s.placed) pos.set(p.id, { x: x0 + PAD + p.d * CW, y: y + p.k * RH });
    bands.push({ cat: s.cat, x: x0, y, w: colW, h: s.h });
    colY[ci] += s.h + BAND_GAP;
  }
  return { pos, bands, colW, cols, width: cols * colW, height: Math.max(...colY) };
}

function nodeState(st, t) {
  const ts = st.topics[t.id] || {};
  const f = ts.flags || {};
  const rev = st.revisions[t.id] && st.revisions[t.id].active;
  const lvl = levelOf(t);
  return { cls: [lvl === 'mastered' ? 'mastered' : ts.status === 'completed' ? 'completed' : ts.status === 'in-progress' ? 'progress' : 'new', rev || f.revision || f.difficult ? 'revise' : '', unmetPrereqs(st, t).length && ts.status !== 'completed' ? 'locked' : ''].filter(Boolean).join(' '), lvl };
}

export async function mapView(ctx) {
  ctx.setTitle('Learning map');
  const st = state();
  const baseColW = mapLayout(D.list, 1).colW;
  let lay = mapLayout(D.list, 1);
  let showRelated = false;
  let catFilter = ctx.query.cat || 'all';
  let selected = ctx.query.topic || null;
  let k = 1;
  const panel = h('aside', { class: 'map-panel', 'aria-live': 'polite' }, h('p', { class: 'muted' }, 'Select a topic to see its prerequisites, subtopics and your progress.'));
  const g = svg('g');
  const root = svg('svg', { class: 'map-svg', role: 'group', 'aria-label': 'Learning map of all topics' }, svg('defs', null, svg('marker', { id: 'mk', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }, svg('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-head' }))), g);
  const box = h('div', { class: 'map-box', tabindex: 0, 'aria-label': 'Scrollable learning map' }, root);

  function size() { root.setAttribute('viewBox', `0 0 ${lay.width} ${lay.height}`); root.setAttribute('width', Math.round(lay.width * k)); root.setAttribute('height', Math.round(lay.height * k)); }
  function draw() {
    g.replaceChildren();
    const visible = (t) => catFilter === 'all' || t.category === catFilter;
    for (const b of lay.bands) {
      if (catFilter !== 'all' && b.cat.id !== catFilter) continue;
      g.appendChild(svg('rect', { x: b.x + 8, y: b.y - 12, width: b.w - 16, height: b.h + 6, rx: 10, class: 'band', style: { '--cat': b.cat.color } }));
      g.appendChild(svg('text', { x: b.x + 16, y: b.y - 1, class: 'band-label', style: { fill: b.cat.color } }, b.cat.title));
    }
    const edge = (a, c, cls) => { const p = lay.pos.get(a); const q = lay.pos.get(c); const x1 = p.x + NW; const y1 = p.y + NH / 2 + 8; const x2 = q.x; const y2 = q.y + NH / 2 + 8; const mx = (x1 + x2) / 2; g.appendChild(svg('path', { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, class: `edge ${cls}`, 'marker-end': cls === 'prereq' ? 'url(#mk)' : null })); };
    for (const t of D.list) {
      if (!visible(t)) continue;
      t.prerequisites.forEach((p) => { if (visible(D.topics[p])) edge(p, t.id, 'prereq'); });
      if (showRelated) t.related.forEach((r) => { if (t.id < r && visible(D.topics[r])) edge(t.id, r, 'related'); });
    }
    for (const t of D.list) {
      if (!visible(t)) continue;
      const p = lay.pos.get(t.id);
      const ns = nodeState(st, t);
      const label = t.title.length > 26 ? `${t.title.slice(0, 25)}…` : t.title;
      const n = svg('g', { class: `mnode ${ns.cls}${selected === t.id ? ' selected' : ''}`, transform: `translate(${p.x},${p.y + 8})`, tabindex: 0, role: 'button', 'aria-label': `${t.title}. ${ns.lvl}.${ns.cls.includes('revise') ? ' Needs revision.' : ''}${ns.cls.includes('locked') ? ' Prerequisites not completed.' : ''}` },
        svg('rect', { width: NW, height: NH, rx: 8 }), svg('text', { x: 10, y: 19, class: 'mt' }, label), svg('text', { x: 10, y: 35, class: 'ms' }, `${ns.lvl === 'new' ? t.level : ns.lvl}${ns.cls.includes('revise') ? ' · revise' : ''}`));
      n.addEventListener('click', (e) => { e.stopPropagation(); select(t.id); });
      n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(t.id); } });
      g.appendChild(n);
    }
    size();
  }
  function select(id) {
    selected = id;
    const t = D.topics[id];
    const s = state();
    const ts = s.topics[id] || {};
    const f = topicFlags(id);
    const seen = new Set(ts.seen || []);
    const lvl = levelOf(t);
    panel.replaceChildren(h('h2', null, t.title), h('div', { class: 'meta-row' }, levelBadge(t.level), masteryChip(lvl), f.bookmarked ? h('span', { class: 'chip static' }, '★') : null, f.revision || f.difficult ? h('span', { class: 'chip static m-learning' }, 'needs revision') : null), h('p', null, t.summary),
      h('div', { class: 'row' }, h('a', { class: 'btn small primary', href: topicHref(t.id) }, ts.status === 'in-progress' ? 'Continue' : ts.status === 'completed' ? 'Review' : 'Open'), h('a', { class: 'btn small', href: `#/practice?topic=${t.id}` }, 'Practise'), s.revisions[t.id] && s.revisions[t.id].active ? h('a', { class: 'btn small', href: `#/revision/session/${t.id}` }, 'Revise') : null),
      t.prerequisites.length ? h('div', null, h('h3', null, 'Prerequisites'), h('ul', { class: 'plain' }, t.prerequisites.map((p) => h('li', null, h('a', { href: topicHref(p) }, D.topics[p].title), (s.topics[p] && s.topics[p].status === 'completed') ? ' ✓' : h('span', { class: 'muted' }, ' · not completed'))))) : h('p', { class: 'muted' }, 'No prerequisites: a good starting point.'),
      D.list.some((x) => x.prerequisites.includes(t.id)) ? h('div', null, h('h3', null, 'Unlocks'), h('ul', { class: 'plain' }, D.list.filter((x) => x.prerequisites.includes(t.id)).map((x) => h('li', null, h('a', { href: topicHref(x.id) }, x.title))))) : null,
      t.related.length ? h('div', null, h('h3', null, 'Related'), h('ul', { class: 'plain' }, t.related.map((r) => h('li', null, h('a', { href: topicHref(r) }, D.topics[r].title))))) : null,
      h('div', null, h('h3', null, 'Subtopics'), h('ul', { class: 'plain' }, t.sections.map((x) => h('li', null, seen.has(x.id) ? '✓ ' : '○ ', h('a', { href: `#/topic/${t.id}?tab=learn&s=${x.id}` }, x.title))))));
    draw();
  }
  // Use as many columns as fit, so wide screens show the whole map without wasted space.
  function relayout() {
    const w = box.clientWidth || window.innerWidth;
    const cols = Math.max(1, Math.min(3, Math.floor(w / (baseColW * 0.92))));
    if (cols !== lay.cols) { lay = mapLayout(D.list, cols); draw(); }
  }
  // drag-to-pan with a mouse; touch and trackpads use native scrolling
  let drag = null;
  root.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.target.closest('.mnode')) return; drag = { x: e.clientX, y: e.clientY, sl: box.scrollLeft, st: box.scrollTop }; root.setPointerCapture(e.pointerId); root.classList.add('grabbing'); });
  root.addEventListener('pointermove', (e) => { if (!drag) return; box.scrollLeft = drag.sl - (e.clientX - drag.x); box.scrollTop = drag.st - (e.clientY - drag.y); });
  root.addEventListener('pointerup', () => { drag = null; root.classList.remove('grabbing'); });
  box.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
  const zoom = (f) => { k = Math.min(1.8, Math.max(0.5, k * f)); size(); };

  const legend = h('ul', { class: 'legend' }, [['mastered', 'Mastered'], ['completed', 'Lesson done'], ['progress', 'Studying'], ['new', 'Not started'], ['revise', 'Needs revision'], ['locked', 'Prerequisites missing']].map(([c, l]) => h('li', null, h('i', { class: `sw ${c}` }), l)));
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by category' }, [['all', 'All'], ...D.categories.map((c) => [c.id, c.title])].map(([id, l]) => h('button', { class: `chip${id === catFilter ? ' on' : ''}`, type: 'button', 'aria-pressed': String(id === catFilter), onClick: (e) => { catFilter = id; chips.querySelectorAll('.chip').forEach((c) => { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-pressed', 'true'); draw(); } }, l)));
  const relBtn = h('button', { class: 'btn small', type: 'button', 'aria-pressed': 'false', onClick: () => { showRelated = !showRelated; relBtn.setAttribute('aria-pressed', String(showRelated)); relBtn.classList.toggle('on', showRelated); draw(); } }, 'Show related links');
  const list = h('div', { class: 'map-list', hidden: true }, D.categories.map((c) => h('section', null, h('h3', null, c.title), h('ul', { class: 'plain' }, D.list.filter((t) => t.category === c.id).map((t) => h('li', null, h('a', { href: topicHref(t.id) }, t.title), ' ', masteryChip(levelOf(t)), t.prerequisites.length ? h('span', { class: 'muted small' }, ` needs: ${t.prerequisites.map((p) => D.topics[p].title).join(', ')}`) : null))))));
  const listBtn = h('button', { class: 'btn small', type: 'button', 'aria-pressed': 'false', onClick: () => setList(list.hidden) }, 'List view');
  function setList(on) { list.hidden = !on; box.hidden = on; panel.hidden = on; listBtn.setAttribute('aria-pressed', String(on)); listBtn.textContent = on ? 'Map view' : 'List view'; if (!on) relayout(); }
  const out = h('div', { class: 'view wide' }, h('h1', null, 'Learning map'), h('p', { class: 'lede' }, 'Arrows point from a prerequisite to the topic that builds on it. Scroll or drag to move around; Ctrl/⌘ + scroll or the buttons to zoom; click a topic for details.'), chips,
    h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', 'aria-label': 'Zoom in', onClick: () => zoom(1.2) }, '+'), h('button', { class: 'btn small', type: 'button', 'aria-label': 'Zoom out', onClick: () => zoom(1 / 1.2) }, '−'), h('button', { class: 'btn small', type: 'button', onClick: () => { k = 1; size(); box.scrollTo(0, 0); } }, 'Reset view'), relBtn, listBtn), legend,
    h('div', { class: 'map-layout' }, box, panel), list);
  draw();
  if (typeof ResizeObserver !== 'undefined') { const ro = new ResizeObserver(() => relayout()); ro.observe(box); ctx.onCleanup(() => ro.disconnect()); }
  if (selected && D.topics[selected]) select(selected);
  if (window.innerWidth < 720) setList(true); // a 1000px-wide graph is not readable on a phone; the list is
  return out;
}
