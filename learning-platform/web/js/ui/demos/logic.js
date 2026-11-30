// Pure algorithm logic behind the interactive demos (no DOM). Unit-tested in tests/demos.test.mjs.

// ---------------------------------------------------------------- sorting: generators of snapshots
// Each yielded step: { arr, hi: [indices being compared/moved], sorted: Set-like array of finalised indices, op: 'compare'|'swap'|'write'|'done' }
export function* sortSteps(algo, input) {
  const a = input.slice();
  const n = a.length;
  const snap = (hi, op, sorted = []) => ({ arr: a.slice(), hi, op, sorted: sorted.slice() });
  if (algo === 'bubble') {
    const done = [];
    for (let i = 0; i < n; i++) {
      let swapped = false;
      for (let j = 0; j < n - 1 - i; j++) {
        yield snap([j, j + 1], 'compare', done);
        if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swapped = true; yield snap([j, j + 1], 'swap', done); }
      }
      done.push(n - 1 - i);
      if (!swapped) { for (let k = 0; k < n - 1 - i; k++) done.push(k); break; }
    }
  } else if (algo === 'selection') {
    const done = [];
    for (let i = 0; i < n; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) { yield snap([m, j], 'compare', done); if (a[j] < a[m]) m = j; }
      if (m !== i) { [a[i], a[m]] = [a[m], a[i]]; yield snap([i, m], 'swap', done); }
      done.push(i);
    }
  } else if (algo === 'insertion') {
    for (let i = 1; i < n; i++) {
      let j = i;
      while (j > 0) {
        yield snap([j - 1, j], 'compare', []);
        if (a[j - 1] > a[j]) { [a[j - 1], a[j]] = [a[j], a[j - 1]]; yield snap([j - 1, j], 'swap', []); j--; } else break;
      }
    }
  } else if (algo === 'merge') {
    function* ms(lo, hi) {
      if (lo >= hi) return;
      const mid = (lo + hi) >> 1;
      yield* ms(lo, mid);
      yield* ms(mid + 1, hi);
      const left = a.slice(lo, mid + 1);
      const right = a.slice(mid + 1, hi + 1);
      let i = 0; let j = 0; let k = lo;
      while (i < left.length && j < right.length) {
        yield snap([lo + i, mid + 1 + j], 'compare', []);
        a[k++] = left[i] <= right[j] ? left[i++] : right[j++]; // <= keeps the sort stable
        yield snap([k - 1], 'write', []);
      }
      while (i < left.length) { a[k++] = left[i++]; yield snap([k - 1], 'write', []); }
      while (j < right.length) { a[k++] = right[j++]; yield snap([k - 1], 'write', []); }
    }
    yield* ms(0, n - 1);
  } else if (algo === 'quick') {
    function* qs(lo, hi) {
      if (lo >= hi) return;
      const pivot = a[hi];
      let i = lo;
      for (let j = lo; j < hi; j++) {
        yield snap([j, hi], 'compare', []);
        if (a[j] < pivot) { if (i !== j) { [a[i], a[j]] = [a[j], a[i]]; yield snap([i, j], 'swap', []); } i++; }
      }
      if (i !== hi) { [a[i], a[hi]] = [a[hi], a[i]]; yield snap([i, hi], 'swap', []); }
      yield* qs(lo, i - 1);
      yield* qs(i + 1, hi);
    }
    yield* qs(0, n - 1);
  } else if (algo === 'heap') {
    function* sift(size, root) {
      let largest = root;
      const l = 2 * root + 1; const r = 2 * root + 2;
      if (l < size) { yield snap([largest, l], 'compare', []); if (a[l] > a[largest]) largest = l; }
      if (r < size) { yield snap([largest, r], 'compare', []); if (a[r] > a[largest]) largest = r; }
      if (largest !== root) { [a[root], a[largest]] = [a[largest], a[root]]; yield snap([root, largest], 'swap', []); yield* sift(size, largest); }
    }
    for (let i = (n >> 1) - 1; i >= 0; i--) yield* sift(n, i);
    for (let end = n - 1; end > 0; end--) { [a[0], a[end]] = [a[end], a[0]]; yield snap([0, end], 'swap', []); yield* sift(end, 0); }
  } else {
    throw new Error(`unknown algorithm ${algo}`);
  }
  yield { arr: a.slice(), hi: [], op: 'done', sorted: a.map((_, i) => i) };
}

// ---------------------------------------------------------------- binary search
/** Returns the trace of probes: [{lo, hi, mid, value, action:'found'|'left'|'right'}], result index or -1. */
export function binarySearchTrace(arr, target) {
  const trace = [];
  let lo = 0; let hi = arr.length - 1;
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    const value = arr[mid];
    if (value === target) { trace.push({ lo, hi, mid, value, action: 'found' }); return { trace, index: mid }; }
    if (value < target) { trace.push({ lo, hi, mid, value, action: 'right' }); lo = mid + 1; } else { trace.push({ lo, hi, mid, value, action: 'left' }); hi = mid - 1; }
  }
  return { trace, index: -1 };
}

// ---------------------------------------------------------------- token bucket (injectable clock, seconds)
export class TokenBucket {
  constructor(capacity, refillPerSec, now = 0) {
    this.capacity = capacity; this.rate = refillPerSec; this.tokens = capacity; this.last = now;
  }
  refill(now) {
    const dt = Math.max(0, now - this.last);
    this.tokens = Math.min(this.capacity, this.tokens + dt * this.rate);
    this.last = now;
  }
  tryTake(now, cost = 1) {
    this.refill(now);
    if (this.tokens >= cost) { this.tokens -= cost; return true; }
    return false;
  }
}

// ---------------------------------------------------------------- LRU cache
export class LRU {
  constructor(capacity) { this.capacity = capacity; this.keys = []; } // keys[0] = most recent
  access(key) {
    const i = this.keys.indexOf(key);
    if (i >= 0) { this.keys.splice(i, 1); this.keys.unshift(key); return { hit: true, evicted: null }; }
    this.keys.unshift(key);
    let evicted = null;
    if (this.keys.length > this.capacity) evicted = this.keys.pop();
    return { hit: false, evicted };
  }
}

// ---------------------------------------------------------------- load balancing
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** servers: [{id, up, active, weight}]; state: {rr} mutable. Returns server id or null when none are up. */
export function pickServer(algo, servers, state, clientId) {
  const up = servers.filter((s) => s.up);
  if (!up.length) return null;
  if (algo === 'round-robin') { state.rr = (state.rr || 0); const s = up[state.rr % up.length]; state.rr++; return s.id; }
  if (algo === 'weighted') {
    const wheel = up.flatMap((s) => Array(Math.max(1, s.weight)).fill(s.id));
    const id = wheel[(state.rr || 0) % wheel.length]; state.rr = (state.rr || 0) + 1; return id;
  }
  if (algo === 'least-connections') return up.reduce((best, s) => (s.active < best.active ? s : best), up[0]).id;
  if (algo === 'ip-hash') return up[hashString(clientId) % up.length].id;
  throw new Error(`unknown algorithm ${algo}`);
}

// ---------------------------------------------------------------- CIDR
const ipToInt = (ip) => ip.split('.').reduce((n, o) => ((n << 8) | Number(o)) >>> 0, 0);
const intToIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
function validIp(ip) {
  const p = ip.split('.');
  return p.length === 4 && p.every((o) => /^\d{1,3}$/.test(o) && Number(o) <= 255);
}
export function parseCidr(text) {
  const m = String(text).trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
  if (!m || !validIp(m[1])) return { error: 'Enter an IPv4 CIDR such as 10.0.0.0/24.' };
  const prefix = Number(m[2]);
  if (prefix > 32) return { error: 'The prefix length must be between 0 and 32.' };
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const ip = ipToInt(m[1]);
  const network = (ip & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const total = 2 ** (32 - prefix);
  const usable = prefix >= 31 ? total : total - 2;
  return {
    prefix, mask: intToIp(mask), network: intToIp(network), broadcast: intToIp(broadcast), total, usable,
    first: prefix >= 31 ? intToIp(network) : intToIp(network + 1),
    last: prefix >= 31 ? intToIp(broadcast) : intToIp(broadcast - 1),
    aligned: ip === network,
    networkInt: network, broadcastInt: broadcast,
  };
}
export function cidrContains(info, ipText) {
  if (!validIp(ipText.trim())) return null;
  const n = ipToInt(ipText.trim());
  return n >= info.networkInt && n <= info.broadcastInt;
}
export function splitCidr(info, newPrefix, limit = 16) {
  if (newPrefix <= info.prefix || newPrefix > 32) return [];
  const size = 2 ** (32 - newPrefix);
  const count = 2 ** (newPrefix - info.prefix);
  return Array.from({ length: Math.min(count, limit) }, (_, i) => `${intToIp(info.networkInt + i * size)}/${newPrefix}`).concat(count > limit ? [`… ${count - limit} more`] : []);
}

// ---------------------------------------------------------------- dynamic programming tables
export function editDistanceTable(a, b) {
  const t = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : null)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) t[i][j] = a[i - 1] === b[j - 1] ? t[i - 1][j - 1] : 1 + Math.min(t[i - 1][j - 1], t[i - 1][j], t[i][j - 1]);
  }
  return t;
}
export function lcsTable(a, b) {
  const t = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) t[i][j] = a[i - 1] === b[j - 1] ? t[i - 1][j - 1] + 1 : Math.max(t[i - 1][j], t[i][j - 1]);
  return t;
}
/** Minimum number of coins to make `amount`; Infinity when impossible. t[0] = 0. */
export function coinTable(coins, amount) {
  const t = Array(amount + 1).fill(Infinity);
  t[0] = 0;
  for (let x = 1; x <= amount; x++) for (const c of coins) if (c <= x && t[x - c] + 1 < t[x]) t[x] = t[x - c] + 1;
  return t;
}

// ---------------------------------------------------------------- Kubernetes-style reconciliation
/** One controller tick. pods: [{id, phase:'Pending'|'Running'}]. Returns {pods, actions:[string]}. */
export function reconcileTick(pods, desired, nextId) {
  const actions = [];
  let next = pods.map((p) => (p.phase === 'Pending' ? { ...p, phase: 'Running' } : p));
  if (pods.some((p) => p.phase === 'Pending')) actions.push('Kubelet started pending Pod(s): Pending → Running.');
  const live = next.length;
  if (live < desired) {
    const add = desired - live;
    for (let i = 0; i < add; i++) next = [...next, { id: `pod-${nextId.n++}`, phase: 'Pending' }];
    actions.push(`Observed ${live} Pod(s), desired ${desired}: created ${add}.`);
  } else if (live > desired) {
    const remove = live - desired;
    next = next.slice(0, desired);
    actions.push(`Observed ${live} Pod(s), desired ${desired}: deleted ${remove}.`);
  } else if (!actions.length) actions.push(`Observed ${live} Pod(s), desired ${desired}: nothing to do.`);
  return { pods: next, actions };
}
