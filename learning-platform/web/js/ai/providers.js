// Provider adapters for the AI quiz. Two wire formats cover everything:
//   'gemini' : Google's generateContent REST API (key sent in the x-goog-api-key header, never in the URL)
//   'openai' : the OpenAI-style /chat/completions API, also spoken by DeepSeek, Groq, OpenRouter, Ollama and many others
// Everything here is pure (no fetch, no storage) so it can be unit-tested without a network or a key.
// Browser access (CORS) was verified with unauthenticated preflight requests from the Pages origin for
// Gemini, DeepSeek, Groq, OpenRouter and OpenAI. Local servers such as Ollama must be configured to allow this site's origin.

export const PROVIDERS = {
  chrome: { label: 'Chrome built-in AI (no key, on-device)', kind: 'chrome', baseUrl: '', model: '', keyUrl: 'https://developer.chrome.com/docs/ai/prompt-api', keyRequired: false,
    free: 'Free, needs no key, and nothing leaves your device. Needs a recent desktop Chrome (the docs list 148+), about 22 GB of free disk, and a capable GPU or 16 GB of RAM; the model downloads once. It is a small model: up to 5 questions per quiz, simpler questions, and more get rejected.' },
  gemini: { label: 'Google Gemini', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-flash-latest', keyUrl: 'https://aistudio.google.com/apikey', keyRequired: true,
    free: 'Has a free tier (limits are per project; AI Studio shows yours). "gemini-flash-latest" is Google\'s alias for the newest Flash model.' },
  groq: { label: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: '', keyUrl: 'https://console.groq.com/keys', keyRequired: true,
    free: 'Free tier without a card, rate-limited. Use "Load models" to pick a current model.' },
  openrouter: { label: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '', keyUrl: 'https://openrouter.ai/keys', keyRequired: true,
    free: 'Routes to many providers; some models are offered free (check the model list and OpenRouter\'s terms).' },
  deepseek: { label: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys', keyRequired: true,
    free: 'Pay-as-you-go. A free starter credit could not be confirmed from an official page, so do not count on one.' },
  openai: { label: 'OpenAI (ChatGPT models)', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyUrl: 'https://platform.openai.com/api-keys', keyRequired: true,
    free: 'The API is billed separately from a ChatGPT subscription or the free ChatGPT app, and has no free tier that was confirmed here.' },
  ollama: { label: 'Ollama (runs on your computer)', kind: 'openai', baseUrl: 'http://localhost:11434/v1', model: '', keyUrl: 'https://ollama.com/download', keyRequired: false,
    free: 'Free and private: nothing leaves your machine. Start Ollama with OLLAMA_ORIGINS set to allow this site, then use "Load models".' },
  custom: { label: 'Other (OpenAI-compatible URL)', kind: 'openai', baseUrl: '', model: '', keyUrl: '', keyRequired: false,
    free: 'Any server that speaks the OpenAI chat-completions API.' },
};

export class AiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'AiError';
    this.code = code; // config | unavailable | activation | network | timeout | auth | notfound | quota | badrequest | server | blocked | format | aborted
    this.status = status;
  }
}

const trimSlash = (u) => String(u || '').replace(/\/+$/, '');
const stripModelPrefix = (m) => String(m || '').replace(/^models\//, '');

export function normalizeConfig(cfg) {
  const preset = PROVIDERS[cfg.provider] || PROVIDERS.custom;
  return {
    provider: PROVIDERS[cfg.provider] ? cfg.provider : 'custom',
    kind: preset.kind,
    baseUrl: trimSlash(cfg.baseUrl || preset.baseUrl),
    model: preset.kind === 'chrome' ? 'built-in' : stripModelPrefix(cfg.model || preset.model),
    key: String(cfg.key || '').trim(),
    keyRequired: preset.keyRequired,
  };
}

/** Throws AiError('config') when the configuration cannot work, with a message that says what to fix. */
export function assertUsable(cfg) {
  if (cfg.kind === 'chrome') return; // runs inside the browser: no URL, model name or key
  if (!cfg.baseUrl) throw new AiError('config', 'Enter the provider URL.');
  if (!/^https?:\/\//i.test(cfg.baseUrl)) throw new AiError('config', 'The provider URL must start with https:// (or http://localhost for a local server).');
  if (/^http:\/\//i.test(cfg.baseUrl) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(cfg.baseUrl)) throw new AiError('config', 'Plain http:// is only allowed for localhost. Use https:// so your key is not sent unencrypted.');
  if (!cfg.model) throw new AiError('config', 'Choose a model (use "Load models" after entering your key).');
  if (cfg.keyRequired && !cfg.key) throw new AiError('config', 'Enter your API key.');
}

/** Build the fetch() arguments for a chat completion that should return JSON text. */
export function buildRequest(cfg, { system, user, maxTokens = 3000, temperature = 0.4, jsonMode = true }) {
  if (cfg.kind === 'chrome') throw new AiError('config', 'The on-device model is not called over HTTP.');
  assertUsable(cfg);
  if (cfg.kind === 'gemini') {
    return {
      url: `${trimSlash(cfg.baseUrl)}/models/${encodeURIComponent(cfg.model)}:generateContent`,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature, maxOutputTokens: maxTokens, ...(jsonMode ? { responseMimeType: 'application/json' } : {}) },
        }),
      },
    };
  }
  const headers = { 'content-type': 'application/json' };
  if (cfg.key) headers.authorization = `Bearer ${cfg.key}`;
  return {
    url: `${trimSlash(cfg.baseUrl)}/chat/completions`,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        temperature,
        max_tokens: maxTokens,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    },
  };
}

/** Pull the model's text out of a provider response. Throws AiError('blocked'|'format') when there is none. */
export function extractText(cfg, json) {
  if (cfg.kind === 'gemini') {
    const block = json && json.promptFeedback && json.promptFeedback.blockReason;
    if (block) throw new AiError('blocked', `Gemini declined this request (${block}). Try a different topic or section.`);
    const cand = json && json.candidates && json.candidates[0];
    const text = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts.map((p) => p.text || '').join('') : '';
    if (!text) throw new AiError('format', cand && cand.finishReason ? `The model returned no text (${cand.finishReason}).` : 'The model returned no text.');
    return text;
  }
  const choice = json && json.choices && json.choices[0];
  const text = choice && choice.message && typeof choice.message.content === 'string' ? choice.message.content : '';
  if (!text) throw new AiError('format', 'The model returned no text.');
  return text;
}

export function modelsRequest(cfg) {
  if (cfg.kind === 'chrome') throw new AiError('config', 'The on-device model has no model list.');
  assertUsable({ ...cfg, model: cfg.model || 'x' });
  if (cfg.kind === 'gemini') return { url: `${trimSlash(cfg.baseUrl)}/models?pageSize=200`, init: { method: 'GET', headers: { 'x-goog-api-key': cfg.key } } };
  const headers = {};
  if (cfg.key) headers.authorization = `Bearer ${cfg.key}`;
  return { url: `${trimSlash(cfg.baseUrl)}/models`, init: { method: 'GET', headers } };
}

const NON_CHAT = /embed|whisper|tts|speech|moderation|guard|image|imagen|veo|vision-preview|rerank|transcribe|audio|aqa/i;
export function parseModels(cfg, json) {
  let ids = [];
  if (cfg.kind === 'gemini') {
    ids = (json.models || []).filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')).map((m) => stripModelPrefix(m.name));
  } else {
    ids = (json.data || json.models || []).map((m) => m.id || m.name || m.model).filter(Boolean);
  }
  return [...new Set(ids.filter((id) => typeof id === 'string' && !NON_CHAT.test(id)))].sort();
}

/** Turn an HTTP failure into a friendly AiError. Any occurrence of the API key in the provider's message is masked. */
export function httpError(status, bodyText, key = '') {
  let detail = '';
  try {
    const j = JSON.parse(bodyText);
    detail = (j.error && (j.error.message || j.error.status)) || j.message || '';
    if (typeof detail !== 'string') detail = JSON.stringify(detail);
  } catch { detail = String(bodyText || ''); }
  detail = detail.replace(/\s+/g, ' ').trim().slice(0, 220);
  if (key && key.length > 6) detail = detail.split(key).join('***');
  const tail = detail ? ` Provider said: ${detail}` : '';
  if (status === 401 || status === 403) return new AiError('auth', `The provider rejected the key, or it is not allowed to use this model.${tail}`, status);
  if (status === 404) return new AiError('notfound', `Model or endpoint not found. Check the model name (use "Load models").${tail}`, status);
  if (status === 429) return new AiError('quota', `Rate limit or free-tier quota reached. Wait a minute and try again, or pick another model.${tail}`, status);
  if (status === 400 || status === 422) return new AiError('badrequest', `The provider could not process the request.${tail}`, status);
  if (status >= 500) return new AiError('server', `The provider had a problem (HTTP ${status}). Try again shortly.${tail}`, status);
  return new AiError('badrequest', `Unexpected response (HTTP ${status}).${tail}`, status);
}

export const looksLikeJsonModeRejection = (status, bodyText) => (status === 400 || status === 422) && /response_format|json_object|json mode|responseMimeType/i.test(String(bodyText));
