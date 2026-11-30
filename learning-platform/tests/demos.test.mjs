import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSteps, binarySearchTrace, TokenBucket, LRU, pickServer, parseCidr, cidrContains, splitCidr, editDistanceTable, lcsTable, coinTable, reconcileTick, hashString } from '../web/js/ui/demos/logic.js';
import { mulberry32 } from '../web/js/core/util.js';

test('every sorting algorithm produces a sorted result and ends with a done step', () => {
  const rng = mulberry32(7);
  for (const algo of ['bubble', 'selection', 'insertion', 'merge', 'quick', 'heap']) {
    for (let trial = 0; trial < 40; trial++) {
      const input = Array.from({ length: Math.floor(rng() * 14) }, () => Math.floor(rng() * 50));
      let last;
      for (const s of sortSteps(algo, input)) last = s;
      assert.equal(last.op, 'done', algo);
      assert.deepEqual(last.arr, input.slice().sort((a, b) => a - b), `${algo} ${input}`);
    }
  }
  assert.throws(() => [...sortSteps('nope', [1])]);
});

test('binary search trace halves the range and matches a linear scan', () => {
  const arr = [1, 3, 5, 7, 9, 11, 13, 15];
  for (const t of [...arr, 0, 4, 99]) {
    const r = binarySearchTrace(arr, t);
    assert.equal(r.index, arr.indexOf(t));
    assert.ok(r.trace.length <= 4);
  }
  assert.equal(binarySearchTrace([], 1).index, -1);
});

test('token bucket allows a burst up to capacity then refills at the configured rate', () => {
  const b = new TokenBucket(3, 1, 0);
  assert.deepEqual([0, 0, 0, 0].map(() => b.tryTake(0)), [true, true, true, false]);
  assert.equal(b.tryTake(0.5), false);
  assert.equal(b.tryTake(1), true);
  assert.equal(b.tryTake(1), false);
  b.refill(100);
  assert.equal(b.tokens, 3); // never exceeds capacity
});

test('LRU evicts the least recently used key and promotes hits', () => {
  const c = new LRU(2);
  assert.deepEqual(c.access('a'), { hit: false, evicted: null });
  c.access('b');
  assert.equal(c.access('a').hit, true);
  assert.equal(c.access('c').evicted, 'b');
  assert.deepEqual(c.keys, ['c', 'a']);
});

test('load balancer algorithms respect health and their own policy', () => {
  const servers = [{ id: 'A', up: true, active: 3, weight: 1 }, { id: 'B', up: true, active: 1, weight: 3 }, { id: 'C', up: false, active: 0, weight: 1 }];
  const st = {};
  assert.deepEqual(['x', 'x', 'x', 'x'].map(() => pickServer('round-robin', servers, st)), ['A', 'B', 'A', 'B']);
  assert.equal(pickServer('least-connections', servers, {}), 'B');
  const w = {}; const picks = Array.from({ length: 8 }, () => pickServer('weighted', servers, w));
  assert.equal(picks.filter((p) => p === 'B').length, 6);
  assert.equal(pickServer('ip-hash', servers, {}, '1.2.3.4'), pickServer('ip-hash', servers, {}, '1.2.3.4'));
  assert.equal(pickServer('round-robin', servers.map((s) => ({ ...s, up: false })), {}), null);
  assert.equal(hashString('a'), hashString('a'));
});

test('CIDR maths: /24, /16, /32, /31, non-aligned input and invalid input', () => {
  const a = parseCidr('10.0.0.0/24');
  assert.deepEqual([a.mask, a.network, a.broadcast, a.first, a.last, a.total, a.usable], ['255.255.255.0', '10.0.0.0', '10.0.0.255', '10.0.0.1', '10.0.0.254', 256, 254]);
  const b = parseCidr('172.16.5.9/16');
  assert.deepEqual([b.network, b.broadcast, b.total, b.aligned], ['172.16.0.0', '172.16.255.255', 65536, false]);
  assert.equal(parseCidr('192.168.1.7/32').usable, 1);
  assert.equal(parseCidr('192.168.1.6/31').usable, 2);
  assert.equal(parseCidr('0.0.0.0/0').total, 2 ** 32);
  assert.ok(parseCidr('300.1.1.1/8').error);
  assert.ok(parseCidr('10.0.0.0/33').error);
  assert.ok(parseCidr('nonsense').error);
  assert.equal(cidrContains(a, '10.0.0.77'), true);
  assert.equal(cidrContains(a, '10.0.1.1'), false);
  assert.equal(cidrContains(a, 'x'), null);
  assert.deepEqual(splitCidr(a, 26), ['10.0.0.0/26', '10.0.0.64/26', '10.0.0.128/26', '10.0.0.192/26']);
  assert.deepEqual(splitCidr(a, 24), []);
});

test('dp tables match known answers', () => {
  assert.equal(editDistanceTable('kitten', 'sitting').at(-1).at(-1), 3);
  assert.equal(editDistanceTable('', 'abc').at(-1).at(-1), 3);
  assert.equal(lcsTable('ABCBDAB', 'BDCABA').at(-1).at(-1), 4);
  assert.equal(coinTable([1, 2, 5], 11).at(-1), 3);
  assert.equal(coinTable([2], 3).at(-1), Infinity);
});

test('reconcile loop converges to the desired replica count and heals a deleted pod', () => {
  const id = { n: 1 };
  let pods = [];
  for (let i = 0; i < 4; i++) pods = reconcileTick(pods, 3, id).pods;
  assert.equal(pods.length, 3);
  assert.ok(pods.every((p) => p.phase === 'Running'));
  pods = pods.slice(1); // a Pod dies
  const r = reconcileTick(pods, 3, id);
  assert.equal(r.pods.length, 3);
  assert.match(r.actions.join(' '), /created 1/);
  assert.equal(reconcileTick(reconcileTick(r.pods, 3, id).pods, 1, id).pods.length, 1);
});
