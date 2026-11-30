import { h, setChildren } from '../../core/dom.js';
import { parseCidr, cidrContains, splitCidr } from './logic.js';
import { field } from './kit.js';

export function cidrDemo() {
  const out = h('div', { class: 'cidr-out', 'aria-live': 'polite' });
  const cidrIn = h('input', { type: 'text', value: '10.0.0.0/24', spellcheck: 'false', 'aria-label': 'CIDR block', onInput: draw });
  const ipIn = h('input', { type: 'text', value: '10.0.0.77', spellcheck: 'false', 'aria-label': 'IP address to test', onInput: draw });
  const splitIn = h('input', { type: 'number', min: 1, max: 32, value: 26, 'aria-label': 'New prefix length', onInput: draw });
  function draw() {
    const info = parseCidr(cidrIn.value);
    if (info.error) { setChildren(out, h('p', { class: 'error' }, info.error)); return; }
    const rows = [['Network address', info.network], ['Subnet mask', info.mask], ['Broadcast address', info.broadcast], ['First usable host', info.first], ['Last usable host', info.last], ['Total addresses', info.total.toLocaleString()], ['Usable hosts', info.usable.toLocaleString()]];
    const contains = cidrContains(info, ipIn.value);
    const parts = splitCidr(info, Number(splitIn.value));
    setChildren(out, 
      info.aligned ? null : h('p', { class: 'note' }, `Host bits were set; the block is really ${info.network}/${info.prefix}.`),
      h('dl', { class: 'kv' }, rows.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      h('p', null, contains === null ? 'Enter a valid IPv4 address to test membership.' : `${ipIn.value.trim()} is ${contains ? '' : 'not '}inside this block.`),
      h('div', null, h('b', null, `Split into /${splitIn.value}:`), parts.length ? h('ul', { class: 'pill-list' }, parts.map((p) => h('li', null, p))) : h('span', { class: 'muted' }, ' choose a prefix longer than the current one')));
  }
  const root = h('div', { class: 'cidr-demo' }, h('div', { class: 'demo-controls' }, field('CIDR block', cidrIn), field('Test an IP', ipIn), field('Split to /', splitIn)), out,
    h('p', { class: 'muted' }, 'A /N prefix fixes the first N bits as the network; the remaining 32−N bits address hosts. Cloud providers reserve a few addresses per subnet, so check your provider for the usable count.'));
  draw();
  return root;
}
