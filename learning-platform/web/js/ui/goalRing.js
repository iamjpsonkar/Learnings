import { h, svg } from '../core/dom.js';

/** Small progress ring for the daily goal. progress: { goal, done, pct, met } from engine/activity.js */
export function goalRing(progress, { size = 64 } = {}) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const ring = svg('svg', { class: 'ring', width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': `Daily goal: ${progress.done} of ${progress.goal} actions` },
    svg('circle', { cx: size / 2, cy: size / 2, r, class: 'ring-bg' }),
    svg('circle', { cx: size / 2, cy: size / 2, r, class: `ring-fg${progress.met ? ' met' : ''}`, 'stroke-dasharray': `${(c * progress.pct) / 100} ${c}`, transform: `rotate(-90 ${size / 2} ${size / 2})` }));
  return h('div', { class: 'goal-ring' }, ring, h('div', null, h('strong', null, progress.met ? 'Goal met' : `${progress.done}/${progress.goal}`), h('span', { class: 'muted small' }, progress.met ? ` ${progress.done} actions today` : ' actions today')));
}
