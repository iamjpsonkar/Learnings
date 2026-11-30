// Renders lesson content blocks (see docs/CONTENT-SCHEMA.md) into DOM. All text goes through the escaping
// markdown renderer or text nodes, so authored content cannot inject markup.
import { h, frag, setChildren } from '../core/dom.js';
import { renderMarkdown, renderInline } from '../lib/markdown.js';
import { highlight } from '../lib/highlight.js';
import { assetUrl, githubUrl } from '../core/data.js';
import { renderDiagram } from './diagram.js';
import { getDemo } from './demos/index.js';
import { tabs, copyText, toast, icon } from './components.js';
import { log } from '../core/log.js';

export const md = (text) => renderMarkdown(text, { highlight, headingIds: false });
export const mdInline = (text) => renderInline(text);

export function mdNode(text, cls = 'prose') {
  return h('div', { class: cls, html: md(text) });
}

export function codeBlock({ lang, code, caption, file }) {
  const pre = h('pre', { class: 'code', tabindex: 0, 'data-lang': lang }, h('code', { html: highlight(code, lang) }));
  const copy = h('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'Copy code', onClick: async () => {
    const ok = await copyText(code);
    copy.textContent = ok ? 'Copied' : 'Copy failed';
    if (!ok) toast('Could not copy automatically; select the code and copy it.', 'warn');
    setTimeout(() => { setChildren(copy, icon('copy', 14), ' Copy'); }, 1500);
  } }, icon('copy', 14), ' Copy');
  return h('figure', { class: 'codeblock' },
    h('div', { class: 'codebar' }, h('span', { class: 'lang' }, lang), file ? h('a', { class: 'file', href: githubUrl(file), target: '_blank', rel: 'noopener noreferrer' }, file) : null, copy),
    pre,
    caption ? h('figcaption', null, caption) : null);
}

function renderTabs(b, ctx) {
  const panels = b.tabs.map((t, i) => h('div', { class: 'tabpanel', role: 'tabpanel', 'aria-labelledby': `tab-x`, hidden: i !== 0 }, renderBlocks(t.blocks, ctx)));
  const t = tabs(b.tabs.map((x, i) => ({ id: `t${i}`, label: x.label })), { onChange: (id) => panels.forEach((p, i) => { p.hidden = `t${i}` !== id; }), label: 'Alternatives' });
  // unique ids so multiple tab sets on a page do not clash
  const uid = Math.random().toString(36).slice(2, 7);
  t.el.querySelectorAll('[role=tab]').forEach((el, i) => { el.id = `tab-${uid}-${i}`; panels[i].setAttribute('aria-labelledby', el.id); });
  return h('div', { class: 'tabs-block' }, t.el, ...panels);
}

function renderReveal(b, ctx) {
  const body = h('div', { class: 'reveal-body', hidden: true }, renderBlocks(b.blocks, ctx));
  const hint = b.hint ? h('p', { class: 'hint', hidden: true }, h('strong', null, 'Hint: '), b.hint) : null;
  const hintBtn = b.hint ? h('button', { class: 'btn small ghost', type: 'button', onClick: () => { hint.hidden = false; hintBtn.disabled = true; } }, 'Need a hint?') : null;
  const showBtn = h('button', { class: 'btn small', type: 'button', 'aria-expanded': 'false', onClick: () => {
    body.hidden = !body.hidden;
    showBtn.setAttribute('aria-expanded', String(!body.hidden));
    showBtn.textContent = body.hidden ? 'Reveal answer' : 'Hide answer';
  } }, 'Reveal answer');
  return h('div', { class: 'reveal' }, h('div', { class: 'reveal-q' }, h('span', { class: 'tag' }, 'Try it'), h('div', { class: 'prose', html: md(b.prompt) })), hint, h('div', { class: 'row' }, hintBtn, showBtn), body);
}

function renderCompare(b) {
  const visible = new Set(b.columns.map((_, i) => i));
  const table = h('table', { class: 'compare-table' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Columns to compare' });
  const draw = () => {
    const cols = [...visible].sort((a, c) => a - c);
    setChildren(table, 
      h('thead', null, h('tr', null, h('th', null, ''), cols.map((c) => h('th', null, b.columns[c])))),
      h('tbody', null, b.rows.map((r) => h('tr', null, h('th', { scope: 'row' }, r.label), cols.map((c) => h('td', { html: mdInline(r.cells[c]) }))))));
  };
  b.columns.forEach((name, i) => {
    const chip = h('button', { class: 'chip on', type: 'button', 'aria-pressed': 'true', onClick: () => {
      if (visible.has(i)) { if (visible.size <= 2) return toast('Keep at least two columns to compare.', 'info'); visible.delete(i); } else visible.add(i);
      chip.classList.toggle('on', visible.has(i));
      chip.setAttribute('aria-pressed', String(visible.has(i)));
      draw();
    } }, name);
    chips.appendChild(chip);
  });
  draw();
  return h('div', { class: 'compare' }, h('div', { class: 'block-title' }, b.title), b.columns.length > 2 ? chips : null, h('div', { class: 'table-wrap' }, table));
}

function renderStepper(b) {
  let i = 0;
  const dg = b.diagram ? renderDiagram(b.diagram, { title: b.title }) : null;
  const count = h('span', { class: 'step-count', 'aria-live': 'polite' });
  const title = h('h4', { class: 'step-title' });
  const text = h('div', { class: 'prose' });
  const prev = h('button', { class: 'btn small', type: 'button', onClick: () => go(i - 1) }, '← Previous');
  const next = h('button', { class: 'btn small primary', type: 'button', onClick: () => go(i + 1) }, 'Next →');
  const dots = h('div', { class: 'step-dots' }, b.steps.map((_, k) => h('button', { class: 'dot', type: 'button', 'aria-label': `Go to step ${k + 1}`, onClick: () => go(k) })));
  function go(n) {
    i = Math.max(0, Math.min(b.steps.length - 1, n));
    const s = b.steps[i];
    count.textContent = `Step ${i + 1} of ${b.steps.length}`;
    title.textContent = s.title;
    text.innerHTML = md(s.text);
    prev.disabled = i === 0;
    next.disabled = i === b.steps.length - 1;
    [...dots.children].forEach((d, k) => { d.classList.toggle('on', k === i); d.classList.toggle('done', k < i); });
    if (dg) dg.setHighlight(s.highlight || null);
  }
  go(0);
  const root = h('div', { class: 'stepper', tabindex: 0, 'aria-label': `${b.title}: use left and right arrow keys` }, h('div', { class: 'block-title' }, b.title), dg ? dg.el : null, h('div', { class: 'step-panel' }, count, title, text, h('div', { class: 'row between' }, prev, dots, next)));
  root.addEventListener('keydown', (e) => { if (e.target !== root) return; if (e.key === 'ArrowRight') go(i + 1); if (e.key === 'ArrowLeft') go(i - 1); });
  return root;
}

export function renderBlock(b, ctx = {}) {
  switch (b.t) {
    case 'md': return mdNode(b.text);
    case 'code': return codeBlock(b);
    case 'callout': return h('aside', { class: `callout ${b.tone}`, role: 'note' }, h('div', { class: 'callout-title' }, b.title || { tip: 'Tip', warn: 'Watch out', note: 'Note' }[b.tone]), h('div', { class: 'prose', html: md(b.text) }));
    case 'tabs': return renderTabs(b, ctx);
    case 'reveal': return renderReveal(b, ctx);
    case 'expand': {
      const d = h('details', { class: 'expand' }, h('summary', null, h('span', { class: 'tag adv' }, 'Going deeper'), ' ', b.title), h('div', { class: 'expand-body' }, renderBlocks(b.blocks, ctx)));
      return d;
    }
    case 'compare': return renderCompare(b);
    case 'diagram': return h('figure', { class: 'figure' }, h('div', { class: 'block-title' }, b.title), renderDiagram(b, { title: b.title }).el, b.caption ? h('figcaption', null, b.caption) : null);
    case 'stepper': return renderStepper(b);
    case 'timeline': return h('ol', { class: 'timeline' }, b.items.map((it) => h('li', null, h('strong', null, it.label), h('div', { class: 'prose', html: md(it.text) }))));
    case 'image': return h('figure', { class: 'figure' }, h('img', { src: assetUrl(b.src), alt: b.alt, loading: 'lazy', onError: (e) => { log.warn('image.load_failed', { src: b.src }); e.target.replaceWith(h('p', { class: 'muted' }, `Image unavailable: ${b.alt}`)); } }), b.caption ? h('figcaption', null, b.caption) : null);
    case 'demo': {
      const demo = getDemo(b.id);
      if (!demo) { log.error('demo.unknown', { id: b.id }); return h('p', { class: 'muted' }, 'Demo unavailable.'); }
      return h('section', { class: 'demo', 'aria-label': demo.title }, h('div', { class: 'block-title' }, h('span', { class: 'tag' }, 'Interactive'), ' ', demo.title), demo.render());
    }
    default:
      log.warn('block.unknown', { t: b.t });
      return h('span');
  }
}

export function renderBlocks(blocks, ctx) {
  return frag(...blocks.map((b) => renderBlock(b, ctx)));
}
