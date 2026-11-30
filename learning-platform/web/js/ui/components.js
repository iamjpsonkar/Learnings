import { h, svg } from '../core/dom.js';
import { LEVEL_NAME } from '../core/util.js';

const ICONS = {
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  check: 'M5 12l5 5 9-10',
  flag: 'M6 3v18M6 4h11l-2 4 2 4H6',
  alert: 'M12 4l9 16H3zM12 10v4M12 17v1',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  moon: 'M20 14A8 8 0 0110 4a8 8 0 1010 10z',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17l-5.6 3.2 1.2-6.3L3 9.6l6.3-.8z',
  reset: 'M4 12a8 8 0 108-8M4 4v5h5',
  menu: 'M4 6h16M4 12h16M4 18h16',
};

export function icon(name, size = 16) {
  return svg('svg', { class: 'icon', width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] || '' }));
}

export const levelBadge = (level) => h('span', { class: `badge level-${level}` }, typeof level === 'number' ? LEVEL_NAME[level] : level);

export function progressBar(value, max, label) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label || 'Progress' }, h('span', { style: { width: `${pct}%` } }));
}

let toastHost;
export function toast(message, kind = 'info') {
  if (!toastHost) {
    toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(toastHost);
  }
  const t = h('div', { class: `toast ${kind}` }, message);
  toastHost.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3500);
}

/** Promise-based confirm built on <dialog>; resolves true/false. */
export function confirmDialog(message, { okText = 'Confirm', danger = false, title = 'Are you sure?' } = {}) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'dialog', 'aria-labelledby': 'dlg-title' },
      h('h2', { id: 'dlg-title' }, title),
      h('p', null, message),
      h('div', { class: 'row end' },
        h('button', { class: 'btn', onClick: () => dlg.close('no') }, 'Cancel'),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onClick: () => dlg.close('yes') }, okText)));
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'yes'); dlg.remove(); });
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

/** Accessible tabs (roving tabindex, arrow keys). items: [{id,label,badge?}]. Returns {el, select(id)}. */
export function tabs(items, { active, onChange, label = 'Sections' } = {}) {
  let current = active || items[0].id;
  const list = h('div', { class: 'tabs', role: 'tablist', 'aria-label': label });
  const btns = new Map();
  const select = (id, focus = false) => {
    current = id;
    for (const [bid, b] of btns) {
      const on = bid === id;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    if (onChange) onChange(id);
  };
  items.forEach((it) => {
    const b = h('button', { class: 'tab', role: 'tab', id: `tab-${it.id}`, 'aria-selected': it.id === current ? 'true' : 'false', tabindex: it.id === current ? 0 : -1, onClick: () => select(it.id) }, it.label, it.badge !== undefined && it.badge !== '' ? h('span', { class: 'tab-badge' }, String(it.badge)) : null);
    btns.set(it.id, b);
    list.appendChild(b);
  });
  list.addEventListener('keydown', (e) => {
    const ids = items.map((i) => i.id);
    const i = ids.indexOf(current);
    let n = null;
    if (e.key === 'ArrowRight') n = ids[(i + 1) % ids.length];
    else if (e.key === 'ArrowLeft') n = ids[(i - 1 + ids.length) % ids.length];
    else if (e.key === 'Home') n = ids[0];
    else if (e.key === 'End') n = ids[ids.length - 1];
    if (n) { e.preventDefault(); select(n, true); }
  });
  return { el: list, select, get current() { return current; } };
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export const empty = (title, text, action) => h('div', { class: 'empty' }, h('h3', null, title), text ? h('p', null, text) : null, action || null);

export function stat(label, value, sub) {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, String(value)), h('div', { class: 'stat-label' }, label), sub ? h('div', { class: 'stat-sub' }, sub) : null);
}
