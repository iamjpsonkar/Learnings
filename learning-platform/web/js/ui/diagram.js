// Auto-laid-out interactive diagrams. Input: {direction:'LR'|'TB', nodes:[{id,label,detail,group}], edges:[[from,to,label?]]}.
// Layout: longest-path layering (back edges are ignored for layering so cycles are safe), nodes keep input order within a layer.
// Clicking or pressing Enter on a node shows its `detail`; stepper blocks call setHighlight() to spotlight nodes.
import { h, svg, setChildren } from '../core/dom.js';

const NODE_H = 46;
const GAP_MAIN = 78; // distance between layers
const GAP_CROSS = 22;
const CHAR_W = 7.2;

export function layout(d) {
  const ids = d.nodes.map((n) => n.id);
  // DFS to find back edges so cycles do not break layering
  const back = new Set();
  const adj = new Map(ids.map((i) => [i, []]));
  d.edges.forEach((e, k) => adj.get(e[0]).push([e[1], k]));
  const color = new Map();
  const visit = (u) => {
    color.set(u, 1);
    for (const [v, k] of adj.get(u)) {
      if (color.get(v) === 1) back.add(k);
      else if (!color.has(v)) visit(v);
    }
    color.set(u, 2);
  };
  ids.forEach((i) => { if (!color.has(i)) visit(i); });
  const layer = new Map(ids.map((i) => [i, 0]));
  const fwd = d.edges.filter((_, k) => !back.has(k));
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const [a, b] of fwd) if (layer.get(b) < layer.get(a) + 1) { layer.set(b, layer.get(a) + 1); changed = true; }
    if (!changed) break;
  }
  const layers = [];
  ids.forEach((i) => { (layers[layer.get(i)] = layers[layer.get(i)] || []).push(i); });
  const nodeById = new Map(d.nodes.map((n) => [n.id, n]));
  const width = (n) => Math.max(84, Math.min(190, n.label.length * CHAR_W + 28));
  const horiz = d.direction !== 'TB';
  const pos = new Map();
  // cross-axis extent of each layer, centred against the widest layer
  const extents = layers.map((l) => (l || []).reduce((s, id) => s + (horiz ? NODE_H : width(nodeById.get(id))) + GAP_CROSS, -GAP_CROSS));
  const maxExtent = Math.max(...extents, 0);
  let mainCursor = 0;
  layers.forEach((l, li) => {
    const members = l || [];
    const mainSize = horiz ? Math.max(...members.map((id) => width(nodeById.get(id))), 0) : NODE_H;
    let cross = (maxExtent - extents[li]) / 2;
    for (const id of members) {
      const n = nodeById.get(id);
      const w = width(n);
      if (horiz) { pos.set(id, { x: mainCursor + (mainSize - w) / 2, y: cross, w, h: NODE_H }); cross += NODE_H + GAP_CROSS; }
      else { pos.set(id, { x: cross, y: mainCursor, w, h: NODE_H }); cross += w + GAP_CROSS; }
    }
    mainCursor += mainSize + GAP_MAIN;
  });
  const W = horiz ? mainCursor - GAP_MAIN : maxExtent;
  const H = horiz ? maxExtent : mainCursor - GAP_MAIN;
  return { pos, width: W, height: H, back };
}

function edgePath(a, b, horiz) {
  if (horiz) {
    const x1 = a.x + a.w; const y1 = a.y + a.h / 2; const x2 = b.x; const y2 = b.y + b.h / 2;
    if (x2 <= x1) { // same or backwards layer: loop under the nodes
      const yy = Math.max(a.y, b.y) + NODE_H + 18;
      return { d: `M${a.x + a.w / 2},${a.y + a.h} C${a.x + a.w / 2},${yy} ${b.x + b.w / 2},${yy} ${b.x + b.w / 2},${b.y + b.h}`, lx: (a.x + b.x + b.w) / 2, ly: yy };
    }
    const mx = (x1 + x2) / 2;
    return { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, lx: mx, ly: (y1 + y2) / 2 - 6 };
  }
  const x1 = a.x + a.w / 2; const y1 = a.y + a.h; const x2 = b.x + b.w / 2; const y2 = b.y;
  if (y2 <= y1) {
    const xx = Math.max(a.x + a.w, b.x + b.w) + 18;
    return { d: `M${a.x + a.w},${a.y + a.h / 2} C${xx},${a.y + a.h / 2} ${xx},${b.y + b.h / 2} ${b.x + b.w},${b.y + b.h / 2}`, lx: xx, ly: (a.y + b.y) / 2 };
  }
  const my = (y1 + y2) / 2;
  return { d: `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`, lx: (x1 + x2) / 2 + 4, ly: my - 4 };
}

let uid = 0;

/** Returns {el, setHighlight(ids|null)}. */
export function renderDiagram(d, { title } = {}) {
  const lay = layout(d);
  const horiz = d.direction !== 'TB';
  const pad = 24;
  const W = lay.width + pad * 2;
  const H = lay.height + pad * 2;
  const markerId = `arrow-${++uid}`;
  const groups = [...new Set(d.nodes.map((n) => n.group || 'default'))];
  const nodeEls = new Map();
  const detail = h('div', { class: 'diagram-detail', 'aria-live': 'polite' }, h('em', null, 'Select a box to see what it does.'));

  const root = svg('svg', { class: 'diagram-svg', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': title || 'Diagram', style: { maxWidth: `${Math.max(W, 320)}px` } },
    svg('defs', null, svg('marker', { id: markerId, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-head' }))));
  const edgeLayer = svg('g', { transform: `translate(${pad},${pad})` });
  const nodeLayer = svg('g', { transform: `translate(${pad},${pad})` });
  d.edges.forEach(([from, to, label]) => {
    const e = edgePath(lay.pos.get(from), lay.pos.get(to), horiz);
    edgeLayer.appendChild(svg('path', { d: e.d, class: 'edge', 'marker-end': `url(#${markerId})` }));
    if (label) edgeLayer.appendChild(svg('text', { x: e.lx, y: e.ly, class: 'edge-label', 'text-anchor': 'middle' }, label));
  });
  let selected = null;
  const show = (n) => {
    selected = n.id;
    nodeEls.forEach((el, id) => el.classList.toggle('selected', id === n.id));
    setChildren(detail, h('strong', null, n.label), ' ', n.detail || '');
  };
  d.nodes.forEach((n) => {
    const p = lay.pos.get(n.id);
    const gi = groups.indexOf(n.group || 'default') % 6;
    const g = svg('g', { class: `node g${gi}`, tabindex: 0, role: 'button', 'aria-label': `${n.label}${n.detail ? ': ' + n.detail : ''}`, transform: `translate(${p.x},${p.y})` },
      svg('rect', { width: p.w, height: p.h, rx: 8 }),
      svg('text', { x: p.w / 2, y: p.h / 2 + 4, 'text-anchor': 'middle' }, n.label));
    g.addEventListener('click', () => show(n));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(n); } });
    nodeEls.set(n.id, g);
    nodeLayer.appendChild(g);
  });
  root.append(edgeLayer, nodeLayer);

  const el = h('div', { class: 'diagram' }, h('div', { class: 'diagram-scroll' }, root), detail);
  return {
    el,
    setHighlight(ids) {
      const on = ids && ids.length ? new Set(ids) : null;
      nodeEls.forEach((g, id) => { g.classList.toggle('dim', !!on && !on.has(id)); g.classList.toggle('hl', !!on && on.has(id)); });
      if (on) { const first = d.nodes.find((n) => on.has(n.id)); if (first && selected !== first.id) show(first); }
    },
  };
}
