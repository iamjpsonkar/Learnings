// Small shared helpers. Everything date-related takes an explicit `now` so the engine is deterministic in tests.

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD. */
export function ymd(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr, n) {
  const d = parseYmd(dateStr);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** Whole days from a to b (b - a), both YYYY-MM-DD, DST-safe. */
export function daysBetween(a, b) {
  const da = parseYmd(a);
  const db = parseYmd(b);
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86400000);
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Deterministic PRNG (mulberry32) so tests and "seeded" sessions are reproducible. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Weighted sampling without replacement. items: [{item, weight}] */
export function weightedSample(entries, count, rng = Math.random) {
  const pool = entries.filter((e) => e.weight > 0).map((e) => ({ ...e }));
  const out = [];
  while (out.length < count && pool.length) {
    const total = pool.reduce((s, e) => s + e.weight, 0);
    let r = rng() * total;
    let idx = 0;
    for (; idx < pool.length - 1; idx++) {
      r -= pool[idx].weight;
      if (r <= 0) break;
    }
    out.push(pool.splice(idx, 1)[0].item);
  }
  return out;
}

export const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);

export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function relativeDay(dateStr, today) {
  const d = daysBetween(today, dateStr);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  return d > 0 ? `in ${d} days` : `${-d} days overdue`;
}

export const LEVEL_NUM = { beginner: 1, intermediate: 2, advanced: 3 };
export const LEVEL_NAME = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' };
