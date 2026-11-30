import { h, setChildren } from '../../core/dom.js';
import { TokenBucket } from './logic.js';
import { button, field, range, liveInterval, stats } from './kit.js';

export function tokenBucketDemo() {
  let capacity = 5;
  let rate = 1;
  let bucket = new TokenBucket(capacity, rate, performance.now() / 1000);
  let allowed = 0; let denied = 0;
  const log = [];
  const dots = h('div', { class: 'tokens', role: 'img', 'aria-label': 'Tokens in bucket' });
  const statBox = h('div');
  const logEl = h('div', { class: 'reqlog', 'aria-live': 'polite' });
  const cap = h('span', null); const rt = h('span', null);
  const now = () => performance.now() / 1000;

  function draw() {
    bucket.refill(now());
    const full = Math.floor(bucket.tokens);
    setChildren(dots, ...Array.from({ length: capacity }, (_, i) => h('span', { class: `token${i < full ? ' on' : ''}${i === full ? ' partial' : ''}`, style: i === full ? { '--fill': `${(bucket.tokens - full) * 100}%` } : null })));
    setChildren(statBox, stats([['tokens', bucket.tokens.toFixed(1)], ['allowed', allowed], ['denied (429)', denied]]));
    setChildren(logEl, ...log.slice(-24).map((ok) => h('span', { class: `req ${ok ? 'ok' : 'no'}`, title: ok ? 'allowed' : 'rate limited' }, ok ? '✓' : '✗')));
  }
  function send(n = 1) {
    for (let i = 0; i < n; i++) { const ok = bucket.tryTake(now()); ok ? allowed++ : denied++; log.push(ok); }
    draw();
  }
  function rebuild() { bucket = new TokenBucket(capacity, rate, now()); allowed = 0; denied = 0; log.length = 0; cap.textContent = String(capacity); rt.textContent = `${rate}/s`; draw(); }
  const root = h('div', { class: 'tb-demo' },
    h('div', { class: 'demo-controls' },
      field(['Capacity (burst): ', cap], range(1, 12, capacity, (v) => { capacity = v; rebuild(); })),
      field(['Refill rate: ', rt], range(1, 5, rate, (v) => { rate = v; rebuild(); })),
      button('Send 1 request', () => send(1), 'primary'), button('Burst of 8', () => send(8)), button('Reset', rebuild)),
    dots, statBox, h('p', { class: 'muted' }, 'Each request costs one token. Tokens refill continuously up to the capacity, so short bursts are allowed but the long-run rate is capped.'), logEl);
  cap.textContent = String(capacity); rt.textContent = `${rate}/s`;
  liveInterval(root, draw, 150);
  draw();
  return root;
}
