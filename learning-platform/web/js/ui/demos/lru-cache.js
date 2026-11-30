import { h, setChildren } from '../../core/dom.js';
import { LRU } from './logic.js';
import { button, field, range, stats } from './kit.js';

const PRESET = ['A', 'B', 'C', 'A', 'D', 'B', 'E', 'A', 'C', 'B'];

export function lruDemo() {
  let capacity = 3;
  let cache = new LRU(capacity);
  let hits = 0; let misses = 0; let i = 0; let lastEvicted = null; let lastKey = null; let lastHit = null;
  const list = h('div', { class: 'lru-list', role: 'list', 'aria-label': 'Cache contents, most recently used first' });
  const status = h('p', { class: 'demo-status', 'aria-live': 'polite' });
  const statBox = h('div');
  const input = h('input', { type: 'text', maxlength: 4, placeholder: 'key', 'aria-label': 'Key to access', onKeydown: (e) => { if (e.key === 'Enter') access(input.value.trim()); } });

  function draw() {
    const slots = Array.from({ length: capacity }, (_, s) => cache.keys[s]);
    setChildren(list, ...slots.map((k, s) => h('div', { class: `lru-slot${k === undefined ? ' empty' : ''}${k === lastKey ? (lastHit ? ' hit' : ' new') : ''}`, role: 'listitem' }, k === undefined ? '—' : k, h('small', null, s === 0 ? 'most recent' : s === capacity - 1 ? 'next evicted' : ''))));
    setChildren(statBox, stats([['hits', hits], ['misses', misses], ['hit ratio', hits + misses ? `${Math.round((hits / (hits + misses)) * 100)}%` : '–']]));
  }
  function access(key) {
    if (!key) return;
    const r = cache.access(key);
    r.hit ? hits++ : misses++;
    lastKey = key; lastHit = r.hit; lastEvicted = r.evicted;
    status.textContent = r.hit ? `Hit: "${key}" moved to the front.` : `Miss: "${key}" loaded${lastEvicted ? `, evicting least recently used "${lastEvicted}"` : ''}.`;
    draw();
  }
  function reset() { cache = new LRU(capacity); hits = 0; misses = 0; i = 0; lastKey = null; status.textContent = 'Access keys to see recency order change.'; draw(); }
  const root = h('div', { class: 'lru-demo' },
    h('div', { class: 'demo-controls' }, field('Capacity', range(2, 6, capacity, (v) => { capacity = v; reset(); })), field('Key', input),
      button('Access', () => { access(input.value.trim()); input.value = ''; input.focus(); }, 'primary'),
      button('Next in sequence', () => { access(PRESET[i % PRESET.length]); i++; }), button('Reset', reset)),
    list, status, statBox,
    h('p', { class: 'muted' }, `Sequence button replays: ${PRESET.join(' ')}. Try capacity 3, then 5, and compare the hit ratio.`));
  reset();
  return root;
}
