import { h, setChildren } from '../../core/dom.js';
import { sortSteps } from './logic.js';
import { button, field, select, range, liveInterval, stats } from './kit.js';

const INFO = {
  bubble: 'Bubble sort: O(n²) typical, O(n) if already sorted (with early exit). Stable, in place.',
  selection: 'Selection sort: always O(n²) comparisons, at most n−1 swaps. Not stable.',
  insertion: 'Insertion sort: O(n²) worst, O(n) on nearly sorted input. Stable, in place.',
  merge: 'Merge sort: O(n log n) always, O(n) extra space. Stable (ties take the left item).',
  quick: 'Quick sort (Lomuto partition): O(n log n) average, O(n²) worst case. In place, not stable.',
  heap: 'Heap sort: O(n log n) always, O(1) extra space. Not stable.',
};

export function sortingDemo() {
  let algo = 'insertion';
  let size = 14;
  let data = [];
  let gen = null;
  let step = null;
  let cmp = 0; let moves = 0; let steps = 0;
  let timer = null;
  let speed = 120;
  const bars = h('div', { class: 'bars', role: 'img', 'aria-label': 'Bars representing the array being sorted' });
  const status = h('p', { class: 'demo-status', 'aria-live': 'polite' });
  const info = h('p', { class: 'muted' });
  const statBox = h('div');
  const playBtn = button('Play', () => toggle(), 'primary');

  function shuffle() {
    stop();
    data = Array.from({ length: size }, () => 8 + Math.floor(Math.random() * 92));
    reset();
  }
  function reset() {
    stop();
    gen = sortSteps(algo, data);
    step = { arr: data.slice(), hi: [], sorted: [], op: 'start' };
    cmp = 0; moves = 0; steps = 0;
    status.textContent = 'Ready. Press Step or Play.';
    info.textContent = INFO[algo];
    draw();
  }
  function draw() {
    const max = Math.max(...step.arr, 1);
    setChildren(bars, ...step.arr.map((v, i) => h('div', { class: `bar${step.hi.includes(i) ? (step.op === 'compare' ? ' cmp' : ' mv') : ''}${step.sorted.includes(i) ? ' ok' : ''}`, style: { height: `${(v / max) * 100}%` }, title: String(v) }, h('span', null, size <= 18 ? String(v) : ''))));
    setChildren(statBox, stats([['comparisons', cmp], ['swaps / writes', moves], ['steps', steps]]));
  }
  function advance() {
    const r = gen.next();
    if (r.done) { stop(); return false; }
    step = r.value; steps++;
    if (step.op === 'compare') cmp++; else if (step.op === 'swap' || step.op === 'write') moves++;
    status.textContent = step.op === 'done' ? `Sorted in ${cmp} comparisons and ${moves} swaps/writes.` : `${step.op === 'compare' ? 'Comparing' : step.op === 'swap' ? 'Swapping' : 'Writing'} position${step.hi.length > 1 ? 's' : ''} ${step.hi.join(' and ')}`;
    draw();
    if (step.op === 'done') { stop(); return false; }
    return true;
  }
  function stop() { if (timer) { timer(); timer = null; } playBtn.textContent = 'Play'; }
  function toggle() {
    if (timer) return stop();
    if (step.op === 'done') reset();
    playBtn.textContent = 'Pause';
    timer = liveInterval(root, () => { if (!advance()) stop(); }, speed);
  }
  const root = h('div', { class: 'sorting-demo' },
    h('div', { class: 'demo-controls' },
      field('Algorithm', select(Object.keys(INFO).map((k) => [k, k[0].toUpperCase() + k.slice(1)]), algo, (v) => { algo = v; reset(); })),
      field('Size', range(5, 30, size, (v) => { size = v; shuffle(); })),
      field('Speed', range(1, 10, 6, (v) => { speed = 420 - v * 40; if (timer) { stop(); toggle(); } })),
      button('Shuffle', shuffle), button('Step', () => { stop(); advance(); }), playBtn, button('Reset', reset)),
    bars, status, statBox, info);
  shuffle();
  return root;
}
