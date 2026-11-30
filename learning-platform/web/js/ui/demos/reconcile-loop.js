import { h, setChildren } from '../../core/dom.js';
import { reconcileTick } from './logic.js';
import { button, field, liveInterval } from './kit.js';

export function reconcileDemo() {
  let desired = 3;
  let pods = [];
  const id = { n: 1 };
  const log = [];
  let timer = null;
  const podsEl = h('div', { class: 'pods', role: 'list', 'aria-label': 'Pods' });
  const logEl = h('ol', { class: 'ctl-log', 'aria-live': 'polite', reversed: true });
  const desiredEl = h('output', null, String(desired));
  const autoBtn = button('Auto-run', () => toggle());

  function draw() {
    desiredEl.textContent = String(desired);
    setChildren(podsEl, ...pods.map((p) => h('div', { class: `pod ${p.phase.toLowerCase()}`, role: 'listitem' }, h('b', null, p.id), h('span', null, p.phase), h('button', { class: 'btn small ghost', type: 'button', 'aria-label': `Kill ${p.id}`, onClick: () => { pods = pods.filter((x) => x.id !== p.id); note(`✗ ${p.id} was killed (crash or node loss).`); draw(); } }, 'Kill'))), pods.length ? null : h('span', { class: 'muted' }, 'No Pods yet'));
    setChildren(logEl, ...log.slice(-8).reverse().map((l) => h('li', null, l)));
  }
  const note = (m) => { log.push(m); if (log.length > 50) log.shift(); };
  function tick() { const r = reconcileTick(pods, desired, id); pods = r.pods; r.actions.forEach(note); draw(); }
  function toggle() { if (timer) { timer(); timer = null; autoBtn.textContent = 'Auto-run'; } else { autoBtn.textContent = 'Stop'; timer = liveInterval(root, tick, 1200); } }
  const root = h('div', { class: 'reconcile-demo' },
    h('div', { class: 'demo-controls' },
      field(['Desired replicas (spec): ', desiredEl], h('input', { type: 'range', min: 0, max: 8, value: desired, onInput: (e) => { desired = Number(e.target.value); note(`spec.replicas set to ${desired}`); draw(); } })),
      button('Run one control-loop tick', tick, 'primary'), autoBtn, button('Reset', () => { pods = []; log.length = 0; id.n = 1; draw(); })),
    podsEl,
    h('p', { class: 'muted' }, 'Kubernetes controllers continuously compare desired state with observed state and act on the difference. Change the replica count or kill a Pod, then tick: the loop heals the gap. You declare the goal; the controller does the work.'),
    h('div', { class: 'block-title' }, 'Controller log'), logEl);
  note('Controller started. Desired replicas: 3.');
  draw();
  return root;
}
