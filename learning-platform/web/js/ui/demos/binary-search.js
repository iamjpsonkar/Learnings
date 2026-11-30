import { h, setChildren } from '../../core/dom.js';
import { binarySearchTrace } from './logic.js';
import { button, field, stats } from './kit.js';

export function binarySearchDemo() {
  let arr = [];
  let target = 0;
  let trace = [];
  let result = -1;
  let shown = 0;
  const cells = h('div', { class: 'cells', role: 'list' });
  const status = h('p', { class: 'demo-status', 'aria-live': 'polite' });
  const statBox = h('div');
  const input = h('input', { type: 'number', value: '0', 'aria-label': 'Target value', onChange: (e) => { target = Number(e.target.value); restart(); } });

  function newArray() {
    const set = new Set();
    while (set.size < 16) set.add(1 + Math.floor(Math.random() * 99));
    arr = [...set].sort((a, b) => a - b);
    target = arr[Math.floor(Math.random() * arr.length)];
    input.value = String(target);
    restart();
  }
  function restart() {
    ({ trace, index: result } = binarySearchTrace(arr, target));
    shown = 0;
    draw();
  }
  function draw() {
    const cur = shown > 0 ? trace[shown - 1] : null;
    const lo = cur ? (cur.action === 'right' ? cur.mid + 1 : cur.lo) : 0;
    const hi = cur ? (cur.action === 'left' ? cur.mid - 1 : cur.hi) : arr.length - 1;
    const finished = cur && (cur.action === 'found' || lo > hi);
    setChildren(cells, ...arr.map((v, i) => {
      const inRange = cur ? (finished && cur.action === 'found' ? i === cur.mid : i >= lo && i <= hi) : true;
      const cls = ['cell', inRange ? '' : 'out', cur && i === cur.mid ? 'mid' : '', finished && cur.action === 'found' && i === cur.mid ? 'found' : ''].filter(Boolean).join(' ');
      return h('div', { class: cls, role: 'listitem' }, h('div', { class: 'v' }, String(v)), h('div', { class: 'ptr' }, !finished && inRange && i === lo ? 'lo' : '', !finished && inRange && i === hi ? (i === lo ? '/hi' : 'hi') : ''));
    }));
    if (!cur) status.textContent = `Looking for ${target} in ${arr.length} sorted values. Each probe discards half the remaining range.`;
    else if (cur.action === 'found') status.textContent = `Probe ${shown}: a[${cur.mid}] = ${cur.value}, found at index ${cur.mid}.`;
    else if (lo > hi) status.textContent = `Range is empty after ${shown} probes: ${target} is not in the array.`;
    else status.textContent = `Probe ${shown}: a[${cur.mid}] = ${cur.value} is ${cur.action === 'right' ? 'less' : 'greater'} than ${target}, so discard ${cur.action === 'right' ? 'the left half' : 'the right half'}.`;
    setChildren(statBox, stats([['probes so far', shown], ['probes needed', trace.length], ['linear scan would need', result === -1 ? arr.length : result + 1]]));
  }
  const root = h('div', { class: 'bs-demo' },
    h('div', { class: 'demo-controls' }, field('Target', input), button('New array', newArray),
      button('Step', () => { if (shown < trace.length) { shown++; draw(); } }, 'primary'),
      button('Run to end', () => { shown = trace.length; draw(); }), button('Restart', restart)),
    cells, status, statBox);
  newArray();
  return root;
}
