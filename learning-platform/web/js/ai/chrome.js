// Chrome's built-in AI (the Prompt API, Gemini Nano) as a no-key, on-device provider.
// Nothing is sent over the network: the model runs inside the browser. Based on the official docs
// (developer.chrome.com/docs/ai/prompt-api): the global is `LanguageModel`; availability() and create() must receive the same
// expectedInputs/expectedOutputs; downloading the model needs a user gesture; the context window is small and prompts that
// do not fit fail with QuotaExceededError; it is unavailable in Web Workers and cross-origin iframes (we run top-level).
// The API object is injectable so every branch can be unit-tested without a real model.
import { AiError } from './providers.js';
import { log } from '../core/log.js';
import { LIMITS } from './prompt.js';

// Our lessons are English, so request English in and out (the docs list en, ja, es, de, fr as supported).
export const CHROME_IO = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
export const CHROME_TIMEOUT_MS = 180000; // a small local model on modest hardware can be slow

export const chromeApi = (g = globalThis) => (g && g.LanguageModel) || null;

/** 'missing' | 'unavailable' | 'downloadable' | 'downloading' | 'available' */
export async function chromeAvailability(api = chromeApi()) {
  if (!api) return 'missing';
  try {
    const a = await api.availability(CHROME_IO);
    return ['unavailable', 'downloadable', 'downloading', 'available'].includes(a) ? a : 'unavailable';
  } catch (e) {
    log.warn('ai.chrome_availability_failed', { reason: String(e && e.name) });
    return 'unavailable';
  }
}

export function describeAvailability(state) {
  switch (state) {
    case 'missing': return 'This browser has no built-in AI. It needs a recent desktop Chrome. Pick another provider, or use Ollama.';
    case 'unavailable': return 'Chrome says the on-device model is not available here. It needs about 22 GB free disk and a capable GPU or 16 GB RAM (see chrome://on-device-internals). Pick another provider.';
    case 'downloadable': return 'The on-device model has not been downloaded yet. Use "Download model" (one time; it is large).';
    case 'downloading': return 'The on-device model is still downloading. Use "Download model" to follow the progress.';
    case 'available': return 'The on-device model is ready. Nothing you generate leaves this device.';
    default: return '';
  }
}

const userActive = () => { try { return !!(navigator.userActivation && navigator.userActivation.isActive); } catch { return false; } };

function mapError(e, signal) {
  if (e instanceof AiError) return e;
  const name = e && e.name;
  if (signal && signal.aborted) return new AiError('aborted', 'Cancelled.');
  if (name === 'AbortError') return new AiError('aborted', 'Cancelled.');
  if (name === 'QuotaExceededError') { const err = new AiError('quota', 'The lesson text does not fit the on-device model\'s context window. Choose a single section of the lesson.'); err.requested = e.requested; err.contextWindow = e.contextWindow; err.overflow = true; return err; }
  if (name === 'NotSupportedError') return new AiError('badrequest', 'The on-device model could not handle this request (unsupported language or format).');
  if (name === 'NotAllowedError') return new AiError('activation', 'Chrome needs a click to start the model. Press "Download model" or "Generate quiz" again.');
  return new AiError('server', `The on-device model failed (${name || 'error'}). Try again, or pick another provider.`);
}

/**
 * Download/prepare the model. Must run from a click (user activation is required when the model is not yet available).
 * deps: { api, onProgress(percent), signal, isActive }
 */
export async function downloadModel({ api = chromeApi(), onProgress = () => {}, signal, isActive = userActive } = {}) {
  const state = await chromeAvailability(api);
  if (state === 'missing' || state === 'unavailable') throw new AiError('unavailable', describeAvailability(state));
  if (state !== 'available' && !isActive()) throw new AiError('activation', 'Press the "Download model" button to start (Chrome needs a click to begin the download).');
  let session;
  try {
    session = await api.create({ ...CHROME_IO, signal, monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress(Math.max(0, Math.min(100, Math.round((Number(e.loaded) || 0) * 100))))); } });
    log.info('ai.chrome_model_ready');
  } catch (e) {
    throw mapError(e, signal);
  } finally {
    if (session && typeof session.destroy === 'function') session.destroy();
  }
}

/**
 * Rough characters of lesson text that fit the model's context window after reserving room for instructions, the JSON
 * schema and the answer. ~3 characters per token is deliberately conservative.
 */
export function contextBudgetChars(contextWindow, count) {
  if (!Number.isFinite(contextWindow) || contextWindow <= 0) return 4000;
  const tokens = contextWindow - 900 - 330 * count;
  return Math.max(LIMITS.minContextChars, Math.min(LIMITS.contextChars, Math.floor(tokens * 3)));
}

/**
 * Open a session, returning { contextWindow, run(text, { schema, signal, timeoutMs }), destroy() }.
 * The model must already be downloaded (state 'available').
 */
export async function openChromeSession({ system, api = chromeApi(), signal } = {}) {
  const state = await chromeAvailability(api);
  if (state !== 'available') throw new AiError(state === 'missing' || state === 'unavailable' ? 'unavailable' : 'activation', state === 'downloadable' || state === 'downloading' ? 'Download the on-device model first (the "Download model" button).' : describeAvailability(state));
  let session;
  try {
    session = await api.create({ ...CHROME_IO, initialPrompts: [{ role: 'system', content: system }], signal });
  } catch (e) { throw mapError(e, signal); }
  return {
    contextWindow: Number(session.contextWindow) || 0,
    async run(text, { schema, signal: outer, timeoutMs = CHROME_TIMEOUT_MS } = {}) {
      const ctl = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
      const onAbort = () => ctl.abort();
      if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', onAbort, { once: true }); }
      const t0 = Date.now();
      try {
        let out;
        try {
          out = await session.prompt(text, { signal: ctl.signal, ...(schema ? { responseConstraint: schema } : {}) });
        } catch (e) {
          // an older build may reject responseConstraint; retry once without it (the parser validates the output anyway)
          if (schema && e && (e.name === 'TypeError' || e.name === 'NotSupportedError') && !ctl.signal.aborted) out = await session.prompt(text, { signal: ctl.signal });
          else throw e;
        }
        log.info('ai.chrome_response', { ms: Date.now() - t0, chars: String(out).length });
        return String(out);
      } catch (e) {
        if (timedOut) throw new AiError('timeout', `The on-device model did not finish within ${Math.round(timeoutMs / 1000)} seconds.`);
        throw mapError(e, outer);
      } finally {
        clearTimeout(timer);
        if (outer) outer.removeEventListener('abort', onAbort);
      }
    },
    destroy() { try { session.destroy(); } catch { /* already gone */ } },
  };
}
