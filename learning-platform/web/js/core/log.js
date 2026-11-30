// Structured, leveled logger. Events are (name, context-object) pairs so they are searchable in DevTools.
// Debug output is off by default; enable with `?debug=1` in the URL or localStorage key `learnings.debug` = "1".
// A ring buffer keeps the most recent entries for the Settings > Diagnostics panel. Never log learner free-text.

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const RING_SIZE = 200;
const ring = [];
const secrets = new Set();

/** Register a secret (API key) so it is scrubbed from any log entry. Short strings are ignored to avoid mangling logs. */
export function registerSecret(value) {
  if (typeof value === 'string' && value.length >= 6) secrets.add(value);
}
export function forgetSecrets() { secrets.clear(); }

function scrub(text) {
  let out = text;
  for (const s of secrets) if (out.includes(s)) out = out.split(s).join('***');
  return out;
}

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
  let safeCtx = ctx;
  if (secrets.size) { try { safeCtx = JSON.parse(scrub(JSON.stringify(ctx === undefined ? null : ctx))); } catch { safeCtx = '[unloggable]'; } if (ctx === undefined) safeCtx = undefined; }
  const entry = { t: new Date().toISOString(), level, event: secrets.size ? scrub(String(event)) : event, ...(safeCtx ? { ctx: safeCtx } : {}) };
  ring.push(entry);
  if (ring.length > RING_SIZE) ring.shift();
  if (LEVELS[level] >= minLevel) {
    const fn = level === 'debug' ? 'log' : level;
    // eslint-disable-next-line no-console
    console[fn](`[learn] ${entry.event}`, safeCtx || '');
  }
}

export const log = {
  debug: (event, ctx) => emit('debug', event, ctx),
  info: (event, ctx) => emit('info', event, ctx),
  warn: (event, ctx) => emit('warn', event, ctx),
  error: (event, ctx) => emit('error', event, ctx),
  recent: () => ring.slice(),
};
