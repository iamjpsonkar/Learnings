// Structured, leveled logger. Events are (name, context-object) pairs so they are searchable in DevTools.
// Debug output is off by default; enable with `?debug=1` in the URL or localStorage key `learnings.debug` = "1".
// A ring buffer keeps the most recent entries for the Settings > Diagnostics panel. Never log learner free-text.

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const RING_SIZE = 200;
const ring = [];

function debugEnabled() {
  try {
    if (typeof location !== 'undefined' && /[?&]debug=1\b/.test(location.search + location.hash)) return true;
    if (typeof localStorage !== 'undefined' && localStorage.getItem('learnings.debug') === '1') return true;
  } catch { /* storage may be blocked */ }
  return false;
}

let minLevel = typeof window === 'undefined' ? LEVELS.error + 1 : debugEnabled() ? LEVELS.debug : LEVELS.warn;

export function setLogLevel(name) {
  minLevel = LEVELS[name] ?? minLevel;
}

function emit(level, event, ctx) {
  const entry = { t: new Date().toISOString(), level, event, ...(ctx ? { ctx } : {}) };
  ring.push(entry);
  if (ring.length > RING_SIZE) ring.shift();
  if (LEVELS[level] >= minLevel) {
    const fn = level === 'debug' ? 'log' : level;
    // eslint-disable-next-line no-console
    console[fn](`[learn] ${event}`, ctx || '');
  }
}

export const log = {
  debug: (event, ctx) => emit('debug', event, ctx),
  info: (event, ctx) => emit('info', event, ctx),
  warn: (event, ctx) => emit('warn', event, ctx),
  error: (event, ctx) => emit('error', event, ctx),
  recent: () => ring.slice(),
};
