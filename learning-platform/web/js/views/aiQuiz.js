// AI quiz: Chrome's built-in on-device AI (no key, nothing leaves the device), or the learner's own API key (Gemini free
// tier, Groq, OpenRouter, DeepSeek, OpenAI, Ollama or any OpenAI-compatible server); the browser asks the model for multiple-choice questions grounded in a lesson, validates
// them, and runs them like a normal quiz. AI results are practice only: they never touch mastery or the revision queue.
import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { state } from '../app.js';
import { PROVIDERS, AiError } from '../ai/providers.js';
import { loadConfig, saveConfig, savePrefs, keepForTab, unlock, forgetKey, listModels, testConnection, generateQuestions } from '../ai/client.js';
import { MIN_PASSPHRASE } from '../ai/vault.js';
import { chromeApi, chromeAvailability, describeAvailability, downloadModel } from '../ai/chrome.js';
import { KINDS, LIMITS } from '../ai/prompt.js';
import { targetDifficulty } from '../engine/adaptive.js';
import { runQuestions } from '../ui/runner.js';
import { renderSummary } from '../ui/summary.js';
import { toast } from '../ui/components.js';
import { log } from '../core/log.js';
import { topicHref } from './shared.js';

const KIND_LABEL = { concept: 'Conceptual', code: 'Code-based', scenario: 'Scenario', debug: 'Debugging' };
const COOLDOWN_MS = 2500;
const PRIVACY_CLOUD = 'There is no server: your browser talks directly to the provider you pick, using your own API key. Only the text of the chosen lesson and your settings are sent. Your progress, notes and answers are never sent. Free tiers have rate limits, and some providers may use prompts to improve their products, so check their terms. This quiz never changes your mastery or revision schedule.';
const PRIVACY_ON_DEVICE = 'Chrome\'s built-in AI runs the model on this device: no key, no account, and nothing is sent to any server. Your progress, notes and answers stay here, and this quiz never changes your mastery or revision schedule.';

export async function aiQuizView(ctx) {
  ctx.setTitle('AI quiz');
  let cfg = loadConfig();
  if (cfg.fresh && chromeApi()) { cfg.provider = 'chrome'; cfg.model = ''; cfg.baseUrl = ''; } // no key needed, so offer it first when the browser has it
  let chromeState = 'missing'; // 'missing' | 'unavailable' | 'downloadable' | 'downloading' | 'available'
  const opts = { topicId: D.topics[ctx.query.topic] ? ctx.query.topic : null, sectionId: '', count: 5, difficulty: 'auto', kinds: new Set(KINDS) };
  let controller = null;
  let busy = false;

  const status = h('p', { class: 'demo-status', role: 'status', 'aria-live': 'polite' });
  const privacyText = h('p', null, PRIVACY_CLOUD);
  const stage = h('div');
  ctx.onCleanup(() => { if (controller) controller.abort(); });

  // ------------------------------------------------------------------ provider settings
  const preset = () => PROVIDERS[cfg.provider];
  const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
  let keyOrigin = ''; // the provider origin the key in the box was typed for
  const providerNote = h('p', { class: 'muted small' });
  const keyLink = h('a', { target: '_blank', rel: 'noopener noreferrer' });
  const modelList = h('datalist', { id: 'ai-models' });
  const field = (label, control, help) => h('label', { class: 'field' }, h('span', null, label), control, help || null);
  // A typed or saved key is never carried over to a different provider or URL: changing either clears it.
  const clearKeyBecause = (why) => { if (!cfg.key) return; cfg.key = ''; keyIn.value = ''; keyOrigin = ''; toast(`API key cleared: ${why}.`, 'info'); };
  const providerSel = h('select', { onChange: (e) => { cfg.provider = e.target.value; cfg.model = PROVIDERS[cfg.provider].model; cfg.baseUrl = PROVIDERS[cfg.provider].baseUrl; clearKeyBecause('you changed the provider'); cfg.locked = false; paintSettings(); if (isChrome()) refreshChrome(); } }, Object.entries(PROVIDERS).map(([id, p]) => h('option', { value: id, selected: id === cfg.provider }, p.label)));
  const urlIn = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', placeholder: 'https://…', 'aria-label': 'Provider URL', onInput: (e) => { cfg.baseUrl = e.target.value.trim(); if (cfg.key && originOf(cfg.baseUrl) !== keyOrigin) clearKeyBecause('the provider URL changed'); } });
  const modelIn = h('input', { type: 'text', spellcheck: 'false', autocomplete: 'off', list: 'ai-models', placeholder: 'model name', 'aria-label': 'Model', onInput: (e) => { cfg.model = e.target.value.trim(); } });
  const keyIn = h('input', { type: 'password', autocomplete: 'new-password', spellcheck: 'false', 'aria-label': 'API key', 'data-lpignore': 'true', 'data-1p-ignore': 'true', placeholder: 'paste your API key', onInput: (e) => { cfg.key = e.target.value.trim(); keyOrigin = originOf(cfg.baseUrl); } });
  const passIn = h('input', { type: 'password', autocomplete: 'new-password', 'aria-label': 'Passphrase to encrypt the saved key', 'data-lpignore': 'true', 'data-1p-ignore': 'true', placeholder: `passphrase (at least ${MIN_PASSPHRASE} characters)` });
  const rememberIn = h('input', { type: 'checkbox', onChange: (e) => { cfg.remember = e.target.checked; passField.hidden = !cfg.remember; } });
  const unlockIn = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Passphrase to unlock the saved key', 'data-lpignore': 'true', 'data-1p-ignore': 'true', placeholder: 'passphrase', onKeydown: (e) => { if (e.key === 'Enter') doUnlock(); } });
  const urlField = field('Provider URL', urlIn);
  const passField = field('Passphrase', passIn, h('small', { class: 'muted' }, 'The key is stored encrypted with this passphrase. It is never stored; if you forget it, enter the key again.'));
  const unlockRow = h('div', { class: 'callout note', hidden: true }, h('div', { class: 'callout-title' }, 'A key is saved on this device (encrypted)'), h('div', { class: 'row' }, unlockIn, h('button', { class: 'btn small primary', type: 'button', onClick: () => doUnlock() }, 'Unlock')));
  const settingsBox = h('details', { class: 'expand ai-settings' });
  const isChrome = () => cfg.provider === 'chrome';
  const chromeMsg = h('p', null);
  const chromeProgress = h('progress', { max: 100, value: 0, hidden: true, 'aria-label': 'Model download progress' });
  const downloadBtn = h('button', { class: 'btn small primary', type: 'button', onClick: () => doDownload() }, 'Download model');
  const chromeBox = h('div', { class: 'callout note', hidden: true }, h('div', { class: 'callout-title' }, 'On-device model (Chrome)'), chromeMsg, chromeProgress, h('div', { class: 'row' }, downloadBtn));
  async function refreshChrome() {
    chromeState = await chromeAvailability();
    paintSettings();
  }
  async function doDownload() {
    if (busy) return;
    busy = true; chromeProgress.hidden = false; chromeProgress.value = 0; paintSettings();
    status.textContent = 'Downloading the on-device model. This can take a while and uses several GB of disk.'; status.className = 'demo-status';
    try {
      await downloadModel({ onProgress: (pct) => { chromeProgress.value = pct; chromeMsg.textContent = `Downloading… ${pct}%`; } });
      status.textContent = 'The on-device model is ready.'; status.className = 'demo-status ok';
    } catch (e) { fail(e); }
    busy = false; chromeProgress.hidden = true;
    await refreshChrome();
  }

  async function doUnlock() {
    if (!unlockIn.value) return;
    try {
      cfg.key = await unlock(cfg, unlockIn.value);
      keyOrigin = originOf(cfg.baseUrl);
      unlockIn.value = '';
      cfg.locked = false;
      status.textContent = 'Key unlocked for this page. It stays in memory only.'; status.className = 'demo-status ok';
      paintSettings();
    } catch (e) { status.textContent = 'Could not unlock: wrong passphrase, or the saved key is for a different provider.'; status.className = 'demo-status error'; }
  }
  function paintSettings() {
    const p = preset();
    const chrome = isChrome();
    urlField.hidden = chrome || !(cfg.provider === 'custom' || cfg.provider === 'ollama');
    urlIn.value = cfg.baseUrl;
    modelIn.value = cfg.model;
    keyIn.value = cfg.key;
    if (cfg.key && !keyOrigin) keyOrigin = originOf(cfg.baseUrl);
    rememberIn.checked = !!cfg.remember;
    passField.hidden = chrome || !cfg.remember;
    unlockRow.hidden = chrome || !cfg.locked;
    for (const el of [modelField, keyField, rememberField, saveBtn, forgetBtn, loadBtn]) el.hidden = chrome;
    chromeBox.hidden = !chrome;
    testBtn.hidden = chrome && chromeState !== 'available';
    if (chrome) { if (!busy) chromeMsg.textContent = describeAvailability(chromeState); downloadBtn.hidden = !['downloadable', 'downloading'].includes(chromeState); downloadBtn.disabled = busy; }
    privacyText.textContent = chrome ? PRIVACY_ON_DEVICE : PRIVACY_CLOUD;
    keyIn.placeholder = p.keyRequired ? 'paste your API key' : 'API key (optional for this provider)';
    providerNote.textContent = p.free;
    if (p.keyUrl) { keyLink.href = p.keyUrl; keyLink.textContent = p.keyRequired ? `Get a ${p.label.split(' (')[0]} key` : `About ${p.label.split(' (')[0]}`; keyLink.hidden = false; } else keyLink.hidden = true;
    const ready = isReady();
    settingsBox.querySelector('summary').textContent = ready ? (chrome ? 'Provider: Chrome built-in AI · on-device' : `Provider: ${p.label} · ${cfg.model}${cfg.key ? ' · key set' : ''}`) : cfg.locked ? 'Unlock your saved key' : 'Set up a provider';
    if (!ready) settingsBox.open = true;
    generateBtn.disabled = busy || !ready;
  }
  function isReady() {
    const p = preset();
    if (isChrome()) return chromeState === 'available';
    if (cfg.locked) return false; // a saved key must be unlocked before anything is sent
    return !!(cfg.model && cfg.baseUrl && (!p.keyRequired || cfg.key));
  }
  const withBusy = async (label, fn) => {
    if (busy) return;
    busy = true; paintSettings(); status.textContent = label; status.className = 'demo-status';
    try { return await fn(); } finally { busy = false; paintSettings(); }
  };
  const fail = (e) => {
    const msg = e instanceof AiError ? e.message : 'Something went wrong while contacting the provider.';
    if (!(e instanceof AiError)) log.error('ai.unexpected', { reason: String(e && e.name) });
    status.textContent = msg; status.className = 'demo-status error';
  };

  const loadBtn = h('button', { class: 'btn small', type: 'button', onClick: () => withBusy('Loading models…', async () => {
    try {
      const models = await listModels(cfg);
      modelList.replaceChildren(...models.map((m) => h('option', { value: m })));
      if (!cfg.model && models.length) { cfg.model = models[0]; modelIn.value = cfg.model; }
      status.textContent = `${models.length} models available. Pick one in the Model box.`;
    } catch (e) { fail(e); }
  }) }, 'Load models');
  const testBtn = h('button', { class: 'btn small', type: 'button', onClick: () => withBusy('Testing the connection…', async () => {
    try { await testConnection(cfg); status.textContent = 'Connected. The provider accepted your key and model.'; status.className = 'demo-status ok'; savePrefs(cfg); keepForTab(cfg); } catch (e) { fail(e); }
  }) }, 'Test connection');
  const saveBtn = h('button', { class: 'btn small primary', type: 'button', onClick: async () => {
    try {
      const { mode } = await saveConfig(cfg, { passphrase: passIn.value });
      passIn.value = '';
      cfg.locked = false;
      paintSettings();
      toast(mode === 'vault' ? 'Saved on this device, encrypted with your passphrase.' : mode === 'session' ? 'Saved for this browser tab only.' : 'Settings saved.', 'info');
    } catch (e) { toast(e.message, 'warn'); }
  } }, 'Save');
  const forgetBtn = h('button', { class: 'btn small danger', type: 'button', onClick: () => { forgetKey(); cfg.key = ''; cfg.locked = false; cfg.remember = false; keyOrigin = ''; paintSettings(); toast('API key removed from this browser.', 'info'); } }, 'Forget key');

  const modelField = h('div', { class: 'field' }, h('span', null, 'Model'), h('div', { class: 'row' }, modelIn, loadBtn), modelList);
  const keyField = field('API key', keyIn, h('small', { class: 'muted' }, 'Sent only to the provider you chose, in a request header; cleared if you change the provider. ', keyLink));
  const rememberField = h('label', { class: 'check' }, rememberIn, h('span', null, 'Remember the key on this device, encrypted with a passphrase. Off by default: the key is then kept for this tab only and forgotten when you close it.'));
  settingsBox.append(h('summary', null, ''), h('div', { class: 'expand-body ai-form' },
    unlockRow, chromeBox,
    field('Provider', providerSel, providerNote), urlField, modelField, keyField, rememberField, passField,
    h('div', { class: 'row' }, saveBtn, testBtn, forgetBtn)));

  // ------------------------------------------------------------------ quiz setup
  const topicSel = h('select', { 'aria-label': 'Topic', onChange: (e) => { opts.topicId = e.target.value; opts.sectionId = ''; paintSections(); } },
    D.categories.map((c) => h('optgroup', { label: c.title }, D.list.filter((t) => t.category === c.id).map((t) => h('option', { value: t.id }, t.title)))));
  const sectionSel = h('select', { 'aria-label': 'Part of the lesson', onChange: (e) => { opts.sectionId = e.target.value; } });
  function paintSections() {
    const t = D.topics[opts.topicId];
    sectionSel.replaceChildren(h('option', { value: '' }, 'Whole lesson'), ...t.sections.map((s) => h('option', { value: s.id }, s.title)));
    sectionSel.value = opts.sectionId;
  }
  if (!opts.topicId) {
    const st = state();
    const cur = Object.entries(st.topics).filter(([id, t]) => D.topics[id] && t.status === 'in-progress').sort((a, b) => (a[1].lastAt < b[1].lastAt ? 1 : -1))[0];
    opts.topicId = cur ? cur[0] : D.list[0].id;
  }
  topicSel.value = opts.topicId;
  paintSections();

  const seg = (name, items, key) => h('div', { class: 'seg wrap', role: 'radiogroup', 'aria-label': name }, items.map(([v, l]) => h('button', { class: String(opts[key]) === String(v) ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': String(String(opts[key]) === String(v)), onClick: (e) => { opts[key] = v; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); } }, l)));
  const kindChips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Question styles' }, KINDS.map((k) => h('button', { class: 'chip on', type: 'button', 'aria-pressed': 'true', onClick: (e) => {
    if (opts.kinds.has(k)) { if (opts.kinds.size === 1) return toast('Keep at least one style.', 'info'); opts.kinds.delete(k); } else opts.kinds.add(k);
    e.currentTarget.classList.toggle('on', opts.kinds.has(k)); e.currentTarget.setAttribute('aria-pressed', String(opts.kinds.has(k)));
  } }, KIND_LABEL[k])));

  const generateBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => generate() }, 'Generate quiz');
  const cancelBtn = h('button', { class: 'btn', type: 'button', hidden: true, onClick: () => controller && controller.abort() }, 'Cancel');

  async function generate() {
    if (busy || !isReady()) return;
    savePrefs(cfg);
    keepForTab(cfg);
    const requested = isChrome() ? Math.min(opts.count, LIMITS.maxOnDeviceQuestions) : opts.count;
    const topic = D.topics[opts.topicId];
    const difficulty = opts.difficulty === 'auto' ? targetDifficulty(state(), topic) : opts.difficulty === 'mixed' ? 'mixed' : Number(opts.difficulty);
    controller = new AbortController();
    cancelBtn.hidden = false;
    await withBusy(isChrome() ? `Asking the on-device model for ${requested} questions about “${topic.title}”… (this can take a minute)` : `Asking ${preset().label} for ${requested} questions about “${topic.title}”…`, async () => {
      try {
        const { questions, rejected } = await generateQuestions(cfg, topic, { count: opts.count, difficulty, kinds: [...opts.kinds], sectionId: opts.sectionId || undefined }, { signal: controller.signal });
        status.textContent = '';
        start(topic, questions, rejected.length);
      } catch (e) { fail(e); }
    });
    cancelBtn.hidden = true;
    controller = null;
    generateBtn.disabled = true;
    setTimeout(() => { generateBtn.disabled = busy || !isReady(); }, COOLDOWN_MS); // brief cooldown protects free-tier quotas
  }

  function start(topic, questions, rejectedCount) {
    const banner = h('div', { class: 'callout warn' }, h('div', { class: 'callout-title' }, 'AI-generated questions'),
      h('p', null, `Written by ${isChrome() ? 'Chrome\'s built-in AI, running on this device' : `${preset().label} (${cfg.model})`} from the “${topic.title}” lesson${rejectedCount ? `; ${rejectedCount} unusable question${rejectedCount === 1 ? ' was' : 's were'} discarded` : ''}. AI can make mistakes. If an answer looks wrong, the lesson is the source of truth. This quiz does not change your progress or revision queue.`));
    setChildren(stage, banner, runQuestions(questions.map((q) => ({ topicId: topic.id, q })), {
      source: 'ai', record: false,
      onDone: (answers) => setChildren(stage, renderSummary(answers, { recorded: false, actions: [
        h('button', { class: 'btn primary', type: 'button', onClick: () => { setChildren(stage); generate(); } }, 'Generate another set'),
        h('a', { class: 'btn', href: topicHref(topic.id) }, 'Open the lesson'),
        h('button', { class: 'btn', type: 'button', onClick: () => setChildren(stage) }, 'Change settings')] })),
    }));
    stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  paintSettings();
  if (isChrome()) refreshChrome();
  return h('div', { class: 'view' }, h('h1', null, 'AI quiz'),
    h('p', { class: 'lede' }, 'Generate fresh multiple-choice questions from any lesson with an AI model of your choice. Questions are written from the lesson text, checked by the app, and scored instantly.'),
    h('div', { class: 'callout note' }, h('div', { class: 'callout-title' }, 'Privacy and cost'), privacyText),
    settingsBox,
    h('section', { class: 'block' }, h('h2', null, 'Create a quiz'),
      h('div', { class: 'demo-controls' }, field('Topic', topicSel), field('Part of the lesson', sectionSel)),
      h('label', { class: 'field' }, h('span', null, 'Questions'), seg('Number of questions', [[3, '3'], [5, '5'], [8, '8'], [LIMITS.maxQuestions, String(LIMITS.maxQuestions)]], 'count')),
      h('label', { class: 'field' }, h('span', null, 'Difficulty'), seg('Difficulty', [['auto', 'Adaptive'], ['mixed', 'Mixed'], [1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']], 'difficulty')),
      h('div', { class: 'field' }, h('span', null, 'Styles'), kindChips),
      h('div', { class: 'row' }, generateBtn, cancelBtn), status),
    stage);
}
