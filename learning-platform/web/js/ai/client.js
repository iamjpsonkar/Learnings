// AI client: configuration storage, network calls and orchestration.
// Key handling rules (the learner's API key must never leak):
//   - It is sent only to the provider endpoint it was saved for (the saved record is bound to provider + origin).
//   - Default: kept in sessionStorage for this tab only. Opt-in "remember": stored ENCRYPTED with the learner's passphrase
//     (see vault.js); the decrypted key then lives only in memory until the page is closed or reloaded.
//   - Kept apart from learning progress, so exports and backups never contain it. Never put in a URL, never logged
//     (registered with the logger, which scrubs it), masked in provider error messages, redirects are refused,
//     and requests carry no cookies or referrer.
import { log, registerSecret, forgetSecrets } from '../core/log.js';
import { PROVIDERS, AiError, normalizeConfig, buildRequest, extractText, modelsRequest, parseModels, httpError, looksLikeJsonModeRejection } from './providers.js';
import { buildMcqPrompt, parseQuestions, LIMITS, SYSTEM_PROMPT, MCQ_SCHEMA } from './prompt.js';
import { openChromeSession, contextBudgetChars } from './chrome.js';
import { seal, open } from './vault.js';

const PREFS_KEY = 'learnings.ai.prefs.v1'; // provider, model, base URL (no secret) in localStorage
const SESSION_KEY = 'learnings.ai.key.v1'; // {key, binding} in sessionStorage (this tab only)
const VAULT_KEY = 'learnings.ai.vault.v1'; // encrypted record in localStorage (opt-in)
const REQUEST_TIMEOUT_MS = 60000;

let unlocked = null; // { key, binding } decrypted vault key, memory only

function stores() {
  try { return { session: window.sessionStorage, local: window.localStorage }; } catch { return { session: null, local: null }; }
}
const read = (s, k) => { try { return s ? s.getItem(k) : null; } catch { return null; } };
const write = (s, k, v) => { try { if (s) s.setItem(k, v); return true; } catch { return false; } };
const drop = (s, k) => { try { if (s) s.removeItem(k); } catch { /* ignore */ } };
const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };

const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };
/** A saved key is only ever used with the provider and origin it was saved for. */
export const bindingFor = (cfg) => `${cfg.provider}|${originOf(cfg.baseUrl || (PROVIDERS[cfg.provider] || {}).baseUrl)}`;

export function loadConfig(st = stores()) {
  const prefs = parse(read(st.local, PREFS_KEY)) || {};
  const provider = PROVIDERS[prefs.provider] ? prefs.provider : 'gemini';
  const preset = PROVIDERS[provider];
  const cfg = { provider, model: prefs.model || preset.model, baseUrl: prefs.baseUrl || preset.baseUrl, key: '', remember: false, locked: false, fresh: !read(st.local, PREFS_KEY) };
  const binding = bindingFor(cfg);
  const sess = parse(read(st.session, SESSION_KEY));
  if (unlocked && unlocked.binding === binding) cfg.key = unlocked.key;
  else if (sess && sess.binding === binding && typeof sess.key === 'string') cfg.key = sess.key;
  const vault = parse(read(st.local, VAULT_KEY));
  if (vault) { cfg.remember = true; cfg.locked = !cfg.key && vault.binding === binding; }
  registerSecret(cfg.key);
  return cfg;
}

/**
 * Persist settings. With cfg.remember the key is encrypted with `passphrase`; otherwise it stays in this tab's session.
 * Resolves to { mode: 'none'|'session'|'vault' }; rejects (Error) if encryption was requested but is not possible.
 */
export async function saveConfig(cfg, { passphrase = '', cryptoImpl } = {}, st = stores()) {
  const binding = bindingFor(cfg);
  let record = null;
  if (cfg.key && cfg.remember) record = await seal(cfg.key, passphrase, binding, { cryptoImpl }); // may throw: nothing is changed then
  write(st.local, PREFS_KEY, JSON.stringify({ provider: cfg.provider, model: cfg.model, baseUrl: cfg.baseUrl }));
  drop(st.session, SESSION_KEY);
  drop(st.local, VAULT_KEY);
  unlocked = null;
  let mode = 'none';
  if (cfg.key) {
    registerSecret(cfg.key);
    if (record) { write(st.local, VAULT_KEY, JSON.stringify(record)); unlocked = { key: cfg.key, binding }; mode = 'vault'; } else { write(st.session, SESSION_KEY, JSON.stringify({ key: cfg.key, binding })); mode = 'session'; }
  }
  log.info('ai.config_saved', { provider: cfg.provider, model: cfg.model, mode });
  return { mode };
}

/** Persist only the non-secret choices (provider, model, URL). Never touches the key or vault. */
export function savePrefs(cfg, st = stores()) {
  write(st.local, PREFS_KEY, JSON.stringify({ provider: cfg.provider, model: cfg.model, baseUrl: cfg.baseUrl }));
}

/** After a successful use, keep the key for this tab (session mode only; an encrypted vault needs an explicit Save with a passphrase). */
export function keepForTab(cfg, st = stores()) {
  if (!cfg.key || cfg.remember) return;
  write(st.session, SESSION_KEY, JSON.stringify({ key: cfg.key, binding: bindingFor(cfg) }));
  registerSecret(cfg.key);
}

/** Decrypt the remembered key into memory. Throws Error('wrong passphrase or damaged record'). */
export async function unlock(cfg, passphrase, { cryptoImpl } = {}, st = stores()) {
  const vault = parse(read(st.local, VAULT_KEY));
  if (!vault) throw new Error('There is no saved key to unlock.');
  const binding = bindingFor(cfg);
  const key = await open(vault, passphrase, binding, { cryptoImpl });
  unlocked = { key, binding };
  registerSecret(key);
  log.info('ai.vault_unlocked', { provider: cfg.provider });
  return key;
}

export function forgetKey(st = stores()) {
  drop(st.session, SESSION_KEY);
  drop(st.local, VAULT_KEY);
  unlocked = null;
  forgetSecrets();
  log.info('ai.key_forgotten');
}

/** Remove everything the AI quiz stored (key, vault and provider choice). */
export function forgetAll(st = stores()) {
  forgetKey(st);
  drop(st.local, PREFS_KEY);
}

export const hasKey = (st = stores()) => !!(unlocked || read(st.session, SESSION_KEY) || read(st.local, VAULT_KEY));

/**
 * One HTTP exchange with the provider. Resolves to the parsed JSON body; rejects with AiError.
 * deps: { fetchImpl, timeoutMs, signal }
 */
async function exchange(cfg, { url, init }, { fetchImpl = fetch, timeoutMs = REQUEST_TIMEOUT_MS, signal } = {}) {
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs);
  const onAbort = () => ctl.abort();
  if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  const t0 = Date.now();
  try {
    let res;
    try {
      // redirect:'error' so a provider URL can never bounce the request (and its key header) to another host
      res = await fetchImpl(url, { ...init, signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' });
    } catch (e) {
      if (timedOut) throw new AiError('timeout', `The provider did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
      if (signal && signal.aborted) throw new AiError('aborted', 'Cancelled.');
      log.warn('ai.network_error', { provider: cfg.provider, reason: String(e && e.name) });
      throw new AiError('network', 'Could not reach the provider. Check your connection. For a local server such as Ollama, make sure it is running and allows this site\'s origin (CORS).');
    }
    const bodyText = await res.text();
    log.info('ai.response', { provider: cfg.provider, status: res.status, ms: Date.now() - t0, bytes: bodyText.length });
    if (!res.ok) { const err = httpError(res.status, bodyText, cfg.key); err.bodyText = bodyText; throw err; }
    try { return JSON.parse(bodyText); } catch { throw new AiError('format', 'The provider returned something that was not JSON.'); }
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/** Run a chat completion and return the model's text. Retries once without JSON mode if the server rejects it. */
export async function complete(rawCfg, { system, user, maxTokens, jsonMode = true }, deps = {}) {
  const cfg = normalizeConfig(rawCfg);
  registerSecret(cfg.key);
  const attempt = async (jsonMode) => extractText(cfg, await exchange(cfg, buildRequest(cfg, { system, user, maxTokens, jsonMode }), deps));
  if (!jsonMode) return attempt(false); // free-text replies (tutoring): never ask the server for JSON mode
  try {
    return await attempt(true);
  } catch (e) {
    if (e instanceof AiError && e.status && looksLikeJsonModeRejection(e.status, e.bodyText)) {
      log.info('ai.json_mode_retry', { provider: cfg.provider });
      return attempt(false);
    }
    throw e;
  }
}

export async function listModels(rawCfg, deps = {}) {
  const cfg = normalizeConfig(rawCfg);
  registerSecret(cfg.key);
  const json = await exchange(cfg, modelsRequest(cfg), deps);
  const models = parseModels(cfg, json);
  log.info('ai.models_listed', { provider: cfg.provider, count: models.length });
  return models;
}

export async function testConnection(rawCfg, deps = {}) {
  if (rawCfg.provider === 'chrome') {
    const session = await openChromeSession({ system: 'Reply with the JSON object {"ok":true} and nothing else.', api: deps.api, signal: deps.signal });
    try { return (await session.run('ping', { signal: deps.signal, timeoutMs: 60000 })).length > 0; } finally { session.destroy(); }
  }
  const text = await complete(rawCfg, { system: 'Reply with the JSON object {"ok":true} and nothing else.', user: 'ping', maxTokens: 20 }, deps);
  return text.length > 0;
}

/**
 * Generate multiple-choice questions for a topic. One request, plus at most one retry when too few valid questions came back.
 * opts: { count, difficulty, kinds, sectionId }. Returns { questions, rejected }.
 */
export async function generateQuestions(rawCfg, topic, opts, deps = {}) {
  if (rawCfg.provider === 'chrome') return generateOnDevice(topic, opts, deps);
  const count = Math.max(LIMITS.minQuestions, Math.min(LIMITS.maxQuestions, opts.count || 5));
  const { system, user } = buildMcqPrompt(topic, { ...opts, count });
  const seen = new Set();
  const questions = [];
  const rejected = [];
  const maxTokens = Math.min(6000, 700 * count + 500);
  for (let attempt = 0; attempt < 2 && questions.length < Math.ceil(count * 0.6); attempt++) {
    const want = count - questions.length;
    const text = await complete(rawCfg, { system, user: attempt === 0 ? user : `${user}\n\nYour previous reply contained too few valid questions. Reply with valid JSON only, following the format exactly.`, maxTokens }, deps);
    const r = parseQuestions(text, { count: want, rng: deps.rng, startAt: questions.length + 1, seenPrompts: seen });
    questions.push(...r.questions);
    rejected.push(...r.rejected);
    log.info('ai.generated', { topic: topic.id, attempt: attempt + 1, requested: want, valid: r.questions.length, rejected: r.rejected.length });
  }
  if (!questions.length) throw new AiError('format', `The model did not return usable questions${rejected.length ? ` (${rejected[0]})` : ''}. Try again, or choose a different model.`);
  return { questions, rejected };
}

/**
 * On-device generation (Chrome built-in AI). Differences from cloud providers: nothing is sent anywhere, the model is small
 * (so at most LIMITS.maxOnDeviceQuestions per quiz), and the lesson text is sized to the model's context window. Up to three
 * attempts, each in a fresh session: a context overflow shrinks the lesson text; too few valid questions asks again.
 */
async function generateOnDevice(topic, opts, deps = {}) {
  const count = Math.max(LIMITS.minQuestions, Math.min(LIMITS.maxOnDeviceQuestions, opts.count || 3));
  const seen = new Set();
  const questions = [];
  const rejected = [];
  let shrink = 1;
  for (let attempt = 0; attempt < 3 && questions.length < Math.ceil(count * 0.6); attempt++) {
    const session = await openChromeSession({ system: SYSTEM_PROMPT, api: deps.api, signal: deps.signal });
    try {
      const chars = Math.floor(contextBudgetChars(session.contextWindow, count) * shrink);
      const { user } = buildMcqPrompt(topic, { ...opts, count, contextChars: chars });
      const text = await session.run(user, { schema: MCQ_SCHEMA, signal: deps.signal, timeoutMs: deps.timeoutMs });
      const r = parseQuestions(text, { count: count - questions.length, rng: deps.rng, startAt: questions.length + 1, seenPrompts: seen });
      questions.push(...r.questions);
      rejected.push(...r.rejected);
      log.info('ai.generated_on_device', { topic: topic.id, attempt: attempt + 1, contextWindow: session.contextWindow, chars, valid: r.questions.length, rejected: r.rejected.length });
    } catch (e) {
      if (e instanceof AiError && e.overflow && attempt < 2) {
        shrink *= e.requested && e.contextWindow ? Math.min(0.7, (e.contextWindow / e.requested) * 0.8) : 0.5;
        log.info('ai.on_device_overflow_retry', { shrink: Number(shrink.toFixed(2)) });
        continue;
      }
      throw e;
    } finally {
      session.destroy();
    }
  }
  if (!questions.length) throw new AiError('format', `The on-device model did not produce usable questions${rejected.length ? ` (${rejected[0]})` : ''}. Try a single section of the lesson, fewer questions, or another provider.`);
  return { questions, rejected };
}
