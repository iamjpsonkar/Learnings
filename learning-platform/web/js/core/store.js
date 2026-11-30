// Versioned localStorage-backed progress store. No backend, no network.
// Failure model: if storage is unavailable or full, the app keeps working from memory and `store.persistent` is false
// so the UI can warn. Corrupt saved data is preserved under a backup key and replaced by defaults (never silently lost).
import { log } from './log.js';

export const STORAGE_KEY = 'learnings.progress.v1';
export const STATE_VERSION = 1;

export function defaultPrefs() {
  return {
    mode: 'guided', // 'guided' follows the chosen path; 'explore' is free navigation
    pathId: null,
    level: 'all', // 'all' | 'beginner' | 'intermediate' | 'advanced'
    revisionLength: 'standard', // 'quick' | 'standard' | 'deep'
    practiceLength: 10,
    goals: [], // category ids the learner cares about
    theme: 'auto', // 'auto' | 'light' | 'dark'
    interviewTimer: false,
    dailyGoal: 0, // learning actions per day (0 = off); see engine/activity.js
    offline: true, // cache the app on this device so it works offline (service worker); Settings can turn it off
  };
}

export function defaultState() {
  return {
    v: STATE_VERSION,
    prefs: defaultPrefs(),
    topics: {}, // id -> { status, seen[], flags{revision,difficult,mastered,bookmarked}, firstAt, lastAt, completedAt, recent[] }
    items: {}, // `${topic}:${q|e|i|f}:${id}` -> { att, ok, wrong, last, lastAt, hint, box, due, rating, done }
    revisions: {}, // topic -> { active, stage, due, reasons[], since, history[], postponed }
    results: [], // session summaries (capped)
    exams: [], // finished exam-mode attempts (capped), see engine/exam.js
    activity: {}, // YYYY-MM-DD -> number of learning actions
    notes: {}, // exercise scratchpads
  };
}

function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

/** Coerce arbitrary parsed JSON into a valid state, keeping whatever is recognisable. */
export function normalizeState(raw) {
  const base = defaultState();
  if (!isObj(raw)) return base;
  const s = base;
  if (isObj(raw.prefs)) s.prefs = { ...base.prefs, ...raw.prefs };
  for (const k of ['topics', 'items', 'revisions', 'activity', 'notes']) if (isObj(raw[k])) s[k] = raw[k];
  if (Array.isArray(raw.results)) s.results = raw.results.slice(-200);
  if (Array.isArray(raw.exams)) s.exams = raw.exams.slice(-100);
  s.v = STATE_VERSION;
  return s;
}

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) };
}

export function createStore(storage, key = STORAGE_KEY) {
  let persistent = true;
  let backend = storage;
  try {
    if (!backend) throw new Error('no storage');
    backend.setItem(`${key}.probe`, '1');
    backend.removeItem(`${key}.probe`);
  } catch (e) {
    persistent = false;
    backend = memoryStorage();
    log.warn('store.storage_unavailable', { reason: String(e && e.message) });
  }

  let state;
  const listeners = new Set();

  function load() {
    let text = null;
    try { text = backend.getItem(key); } catch (e) { log.error('store.read_failed', { reason: String(e && e.message) }); }
    if (!text) { state = defaultState(); log.info('store.fresh_state'); return; }
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.v > STATE_VERSION) log.warn('store.newer_version', { found: parsed.v, supported: STATE_VERSION });
      state = normalizeState(parsed);
      log.info('store.loaded', { topics: Object.keys(state.topics).length, items: Object.keys(state.items).length });
    } catch (e) {
      log.error('store.corrupt', { reason: String(e && e.message), bytes: text.length });
      try { backend.setItem(`${key}.corrupt-backup`, text); } catch { /* best effort */ }
      state = defaultState();
    }
  }

  function save() {
    try {
      backend.setItem(key, JSON.stringify(state));
    } catch (e) {
      persistent = false;
      log.error('store.write_failed', { reason: String(e && e.message) });
    }
  }

  load();

  const api = {
    get persistent() { return persistent; },
    get: () => state,
    /** Run a mutator against the live state, persist, and notify subscribers. */
    update(mutator) {
      const out = mutator(state);
      save();
      for (const fn of listeners) {
        try { fn(state); } catch (e) { log.error('store.listener_failed', { reason: String(e && e.message) }); }
      }
      return out;
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    reset() {
      state = defaultState();
      try { backend.removeItem(key); } catch { /* ignore */ }
      save();
      log.warn('store.reset');
      for (const fn of listeners) fn(state);
    },
    exportJson() { return JSON.stringify(state, null, 2); },
    /** Returns {ok, error?}. Replaces the whole state only if the file parses and looks like ours. */
    importJson(text) {
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { return { ok: false, error: 'File is not valid JSON.' }; }
      if (!isObj(parsed) || typeof parsed.v !== 'number' || !isObj(parsed.topics) || !isObj(parsed.items)) return { ok: false, error: 'This does not look like a progress export.' };
      state = normalizeState(parsed);
      save();
      log.info('store.imported', { topics: Object.keys(state.topics).length });
      for (const fn of listeners) fn(state);
      return { ok: true };
    },
  };
  return api;
}
