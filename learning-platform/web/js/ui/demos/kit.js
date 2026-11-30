import { h } from '../../core/dom.js';

export const button = (label, onClick, cls = '') => h('button', { class: `btn small ${cls}`.trim(), type: 'button', onClick }, label);
export const field = (label, control) => h('label', { class: 'field' }, h('span', null, label), control);
export function select(options, value, onChange) {
  const el = h('select', { onChange: (e) => onChange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
  return el;
}
export function range(min, max, value, onInput, step = 1) {
  return h('input', { type: 'range', min, max, step, value, onInput: (e) => onInput(Number(e.target.value)) });
}
/** setInterval that stops itself once `root` is detached from the document. Returns a stop function. */
export function liveInterval(root, fn, ms) {
  const id = setInterval(() => { if (!root.isConnected) { clearInterval(id); return; } fn(); }, ms);
  return () => clearInterval(id);
}
export const stats = (items) => h('div', { class: 'demo-stats' }, items.map(([k, v]) => h('div', null, h('b', null, String(v)), h('span', null, k))));
