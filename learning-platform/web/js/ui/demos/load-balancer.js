import { h, setChildren } from '../../core/dom.js';
import { pickServer } from './logic.js';
import { button, field, select, liveInterval } from './kit.js';

export function loadBalancerDemo() {
  const servers = [{ id: 'S1', up: true, active: 0, weight: 1, total: 0 }, { id: 'S2', up: true, active: 0, weight: 2, total: 0 }, { id: 'S3', up: true, active: 0, weight: 3, total: 0 }];
  let algo = 'round-robin';
  let state = {};
  let last = null;
  const pending = []; // {server, ttl}
  const clients = ['10.0.0.1', '10.0.0.2', '10.0.0.3', '10.0.0.4', '10.0.0.5', '10.0.0.6'];
  const board = h('div', { class: 'lb-board' });
  const status = h('p', { class: 'demo-status', 'aria-live': 'polite' }, 'Send requests and watch how each algorithm distributes them.');

  function draw() {
    const maxTotal = Math.max(1, ...servers.map((s) => s.total));
    setChildren(board, ...servers.map((s) => h('div', { class: `lb-server${s.up ? '' : ' down'}${last === s.id ? ' last' : ''}` },
      h('div', { class: 'lb-head' }, h('b', null, s.id), h('span', null, s.up ? `weight ${s.weight}` : 'DOWN')),
      h('div', { class: 'lb-bar' }, h('span', { style: { width: `${(s.total / maxTotal) * 100}%` } })),
      h('div', { class: 'lb-meta' }, `${s.total} handled · ${s.active} active`),
      h('button', { class: 'btn small ghost', type: 'button', onClick: () => { s.up = !s.up; if (!s.up) { s.active = 0; for (let i = pending.length - 1; i >= 0; i--) if (pending[i].server === s) pending.splice(i, 1); } draw(); } }, s.up ? 'Fail it' : 'Recover it'))));
  }
  function send(n = 1) {
    for (let i = 0; i < n; i++) {
      const client = clients[Math.floor(Math.random() * clients.length)];
      const id = pickServer(algo, servers, state, client);
      if (!id) { status.textContent = 'No healthy servers: the load balancer would return 503.'; return draw(); }
      const s = servers.find((x) => x.id === id);
      s.total++; s.active++; last = id;
      pending.push({ server: s, ttl: 8 + Math.floor(Math.random() * 14) });
      status.textContent = `Request from ${client} → ${id}${algo === 'ip-hash' ? ' (hash of client address)' : ''}.`;
    }
    draw();
  }
  function reset() { servers.forEach((s) => { s.total = 0; s.active = 0; s.up = true; }); pending.length = 0; state = {}; last = null; status.textContent = 'Reset.'; draw(); }
  const root = h('div', { class: 'lb-demo' },
    h('div', { class: 'demo-controls' },
      field('Algorithm', select([['round-robin', 'Round robin'], ['weighted', 'Weighted round robin'], ['least-connections', 'Least connections'], ['ip-hash', 'IP hash']], algo, (v) => { algo = v; state = {}; reset(); })),
      button('Send request', () => send(1), 'primary'), button('Send 10', () => send(10)), button('Reset', reset)),
    board, status,
    h('p', { class: 'muted' }, 'Active connections drain after a moment, so "least connections" reacts to slow servers. Fail a server to see traffic redistribute; with IP hash, a client is pinned to the same server while the set of healthy servers is unchanged.'));
  liveInterval(root, () => { let changed = false; for (let i = pending.length - 1; i >= 0; i--) { if (--pending[i].ttl <= 0) { pending[i].server.active = Math.max(0, pending[i].server.active - 1); pending.splice(i, 1); changed = true; } } if (changed) draw(); }, 200);
  draw();
  return root;
}
