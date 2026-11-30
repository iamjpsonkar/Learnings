import { h, setChildren } from '../../core/dom.js';
import { editDistanceTable, lcsTable, coinTable } from './logic.js';
import { button, field, select } from './kit.js';

export function dpGridDemo() {
  let kind = 'edit';
  let a = 'kitten'; let b = 'sitting';
  let coins = '1,2,5'; let amount = 11;
  let filled = 0;
  const grid = h('div', { class: 'dp-wrap' });
  const explain = h('p', { class: 'demo-status', 'aria-live': 'polite' });
  const aIn = h('input', { type: 'text', value: a, maxlength: 8, 'aria-label': 'First string', onInput: (e) => { a = e.target.value.slice(0, 8); restart(); } });
  const bIn = h('input', { type: 'text', value: b, maxlength: 8, 'aria-label': 'Second string', onInput: (e) => { b = e.target.value.slice(0, 8); restart(); } });
  const coinIn = h('input', { type: 'text', value: coins, 'aria-label': 'Coin values, comma separated', onInput: (e) => { coins = e.target.value; restart(); } });
  const amtIn = h('input', { type: 'number', min: 1, max: 30, value: amount, 'aria-label': 'Amount', onInput: (e) => { amount = Math.max(1, Math.min(30, Number(e.target.value) || 1)); restart(); } });
  const strControls = h('div', { class: 'row' }, field('String A', aIn), field('String B', bIn));
  const coinControls = h('div', { class: 'row' }, field('Coins', coinIn), field('Amount', amtIn));

  function cells() {
    if (kind === 'coin') {
      const cs = coins.split(',').map((x) => Number(x.trim())).filter((x) => x > 0 && Number.isInteger(x));
      return { type: 'coin', cs, t: coinTable(cs.length ? cs : [1], amount) };
    }
    return { type: kind, t: (kind === 'edit' ? editDistanceTable : lcsTable)(a, b) };
  }
  function restart() { filled = 0; draw(); }
  function order(c) { // cells in the order the algorithm fills them
    if (c.type === 'coin') return c.t.map((_, i) => [0, i]);
    const out = [];
    for (let i = 0; i < c.t.length; i++) for (let j = 0; j < c.t[0].length; j++) out.push([i, j]);
    return out;
  }
  function describe(c, [i, j]) {
    if (c.type === 'coin') {
      if (j === 0) return 'Zero coins make amount 0.';
      const opts = c.cs.filter((x) => x <= j).map((x) => `dp[${j - x}] + 1 = ${c.t[j - x] === Infinity ? '∞' : c.t[j - x] + 1} (coin ${x})`);
      return `dp[${j}] = min over coins: ${opts.join(', ') || 'no coin fits'} → ${c.t[j] === Infinity ? '∞ (impossible)' : c.t[j]}.`;
    }
    if (i === 0 || j === 0) return `Base case: comparing with an empty prefix costs ${c.t[i][j]}.`;
    const same = a[i - 1] === b[j - 1];
    if (c.type === 'edit') return same ? `'${a[i - 1]}' = '${b[j - 1]}', so copy the diagonal: ${c.t[i - 1][j - 1]}.` : `'${a[i - 1]}' ≠ '${b[j - 1]}': 1 + min(diagonal ${c.t[i - 1][j - 1]} replace, up ${c.t[i - 1][j]} delete, left ${c.t[i][j - 1]} insert) = ${c.t[i][j]}.`;
    return same ? `'${a[i - 1]}' = '${b[j - 1]}': diagonal + 1 = ${c.t[i][j]}.` : `'${a[i - 1]}' ≠ '${b[j - 1]}': max(up ${c.t[i - 1][j]}, left ${c.t[i][j - 1]}) = ${c.t[i][j]}.`;
  }
  function draw() {
    strControls.hidden = kind === 'coin';
    coinControls.hidden = kind !== 'coin';
    const c = cells();
    const seq = order(c);
    const done = new Map(seq.slice(0, filled).map(([i, j], k) => [`${i},${j}`, k]));
    const current = filled > 0 ? seq[filled - 1] : null;
    const show = (v) => (v === Infinity ? '∞' : String(v));
    let table;
    if (c.type === 'coin') {
      table = h('table', { class: 'dp' }, h('tr', null, c.t.map((_, x) => h('th', null, String(x)))), h('tr', null, c.t.map((v, x) => h('td', { class: `${done.has(`0,${x}`) ? 'on' : ''}${current && current[1] === x ? ' cur' : ''}` }, done.has(`0,${x}`) ? show(v) : ''))));
    } else {
      table = h('table', { class: 'dp' }, h('tr', null, h('th', null, ''), h('th', null, 'ε'), [...b].map((ch) => h('th', null, ch))),
        c.t.map((row, i) => h('tr', null, h('th', null, i === 0 ? 'ε' : a[i - 1]), row.map((v, j) => h('td', { class: `${done.has(`${i},${j}`) ? 'on' : ''}${current && current[0] === i && current[1] === j ? ' cur' : ''}` }, done.has(`${i},${j}`) ? show(v) : '')))));
    }
    setChildren(grid, h('div', { class: 'table-wrap' }, table));
    if (!current) explain.textContent = 'Press Next cell to fill the table one subproblem at a time.';
    else explain.textContent = describe(c, current) + (filled === seq.length ? ` Answer: ${show(c.type === 'coin' ? c.t[amount] : c.t.at(-1).at(-1))}.` : '');
    root.dataset.total = String(seq.length);
  }
  const root = h('div', { class: 'dp-demo' },
    h('div', { class: 'demo-controls' }, field('Problem', select([['edit', 'Edit distance'], ['lcs', 'Longest common subsequence'], ['coin', 'Coin change (fewest coins)']], kind, (v) => { kind = v; restart(); })),
      button('Next cell', () => { const n = order(cells()).length; if (filled < n) { filled++; draw(); } }, 'primary'), button('Fill all', () => { filled = order(cells()).length; draw(); }), button('Reset', restart)),
    strControls, coinControls, grid, explain,
    h('p', { class: 'muted' }, 'Each cell reuses answers to smaller subproblems that are already in the table; that reuse is what turns exponential recursion into polynomial time.'));
  draw();
  return root;
}
