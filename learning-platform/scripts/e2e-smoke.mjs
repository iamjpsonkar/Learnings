#!/usr/bin/env node
// End-to-end smoke test against a served build, using puppeteer-core + a locally installed Chrome.
// puppeteer-core is intentionally NOT a project dependency (the platform has none); install it anywhere and point at it:
//   PUPPETEER_CORE=/path/to/node_modules/puppeteer-core CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
//   BASE_URL=http://localhost:4173/Learnings/ node scripts/e2e-smoke.mjs
// Serve first:  node scripts/serve.mjs --base /Learnings/ --port 4173
import { createRequire } from 'node:module';
import http from 'node:http';

const BASE = process.env.BASE_URL || 'http://localhost:4173/Learnings/';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER_CORE || 'puppeteer-core');


// ---------- fake OpenAI-compatible provider (so the AI quiz can be tested end to end with no real key or network)
const fake = { requests: [], mode: 'ok', delayMs: 0 };
const FAKE_PORT = 4599;
const fakeQuestions = JSON.stringify({ questions: [1, 2, 3].map((i) => ({ prompt: `Generated question ${i} about containers?`, options: ['Right answer', 'Wrong one', 'Wrong two', 'Wrong three'], answerIndex: 0, explanation: 'Because the lesson says so.', wrongExplanations: ['', 'No.', 'No.', 'No.'], hint: 'Think about the lesson.', difficulty: 1, kind: 'concept' })) });
const fakeServer = http.createServer((req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    fake.requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
    const send = (code, obj) => res.writeHead(code, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(obj));
    setTimeout(() => {
      if (req.url.endsWith('/models')) return send(200, { data: [{ id: 'fake-model' }, { id: 'text-embedding-x' }] });
      if (fake.mode === '429') return send(429, { error: { message: 'quota exceeded for e2e' } });
      return send(200, { choices: [{ message: { content: fakeQuestions } }] });
    }, fake.delayMs);
  });
});
await new Promise((r) => fakeServer.listen(FAKE_PORT, r));

const problems = [];
const passed = [];
const log = (m) => console.log(m);
const check = (name, ok, detail = '') => { (ok ? passed : problems).push(ok ? name : `${name} ${detail}`); if (!ok) console.error(`FAIL ${name} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const consoleIssues = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !(/ 429|ERR_ABORTED/.test(m.text()) && fake.expectFailures)) consoleIssues.push(`[console.${m.type()}] ${m.text()} @ ${page.url().split('#')[1] || '/'}`); });
const pageRequests = [];
page.on('request', (r) => pageRequests.push(r.url()));
page.on('pageerror', (e) => consoleIssues.push(`[pageerror] ${e.message} @ ${page.url().split('#')[1] || '/'}`));
page.on('requestfailed', (r) => { if (fake.expectFailures && r.url().includes(`:${FAKE_PORT}`)) return; consoleIssues.push(`[requestfailed] ${r.url()} ${r.failure() && r.failure().errorText}`); });
page.on('response', (r) => { if (r.status() >= 400 && !(fake.expectFailures && r.url().includes(`:${FAKE_PORT}`))) consoleIssues.push(`[http ${r.status()}] ${r.url()}`); });

async function go(hash) {
  await page.goto(`${BASE}#${hash}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('main h1', { timeout: 8000 });
}
async function nav(hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await sleep(60);
  await page.waitForSelector('main h1', { timeout: 8000 });
  await sleep(120);
}
const $count = (sel) => page.$$eval(sel, (els) => els.length);
const text = (sel) => page.$eval(sel, (e) => e.textContent.trim());
const click = async (sel) => { await page.waitForSelector(sel, { timeout: 5000 }); await page.click(sel); };
const clickText = async (sel, txt) => {
  const ok = await page.evaluate((s, t) => { const el = [...document.querySelectorAll(s)].find((e) => e.textContent.trim().includes(t)); if (el) { el.click(); return true; } return false; }, sel, txt);
  if (!ok) throw new Error(`no ${sel} containing "${txt}"`);
  await sleep(80);
};


// Answers every question in the current .runner (any type) and presses Continue/Next until it finishes.
async function answerWholeRunner() {
  for (let n = 0; n < 30; n++) {
    if (!(await page.$('.runner .question'))) return;
    if (await page.$('.runner .short-input')) {
      await page.type('.runner .short-input', 'zzz');
      await clickText('.runner .btn', 'Check answer');
      await clickText('.runner .btn', 'No, I missed it');
    } else {
      await clickText('.runner .option', '');
      await clickText('.runner .btn', 'Check answer');
    }
    await sleep(60);
    const advanced = await page.evaluate(() => { const b = [...document.querySelectorAll('.runner .btn.primary')].pop(); if (b && /Next question|Continue|See results/.test(b.textContent)) { b.click(); return true; } return false; });
    if (!advanced) return;
    await sleep(80);
  }
}

try {
  // ---------- boot + home
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.waitForSelector('main h1');
  check('home renders', (await text('main h1')).length > 5);
  const buildInfo = await page.evaluate(async () => (await (await fetch('data/build-info.json', { cache: 'no-cache' })).json()));
  const assets = pageRequests.filter((u) => /\/(js|css)\/[^?]+\.(js|css)(\?|$)/.test(u) || /\/data\/content\.json/.test(u));
  const unstamped = assets.filter((u) => !u.includes(`?v=${buildInfo.id}`) && !u.includes(`&v=${buildInfo.id}`));
  check('every script, stylesheet and data request carries the build id (no stale-cache mixing)', assets.length > 30 && unstamped.length === 0, `unstamped: ${unstamped.slice(0, 5).join(', ')}`);
  check('home has learning paths', (await $count('.path-list > li')) >= 6);
  const topicIds = await page.evaluate(async () => (await (await fetch('data/content.json')).json()).catalog.topics.map((t) => t.id));
  log(`topics in bundle: ${topicIds.length}`);

  // ---------- topic directory + search/filter
  await nav('/topics');
  const rows = await $count('.topic-row');
  check('topics directory lists every topic', rows === topicIds.length, `rows=${rows} expected=${topicIds.length}`);
  await page.type('.filters input[type=search]', 'docker');
  await sleep(400);
  const filtered = await $count('.topic-row');
  check('topic search filters', filtered > 0 && filtered < rows, `filtered=${filtered}`);
  await page.select('.filters select', 'beginner');
  await sleep(150);

  // ---------- every topic and every tab renders
  for (const id of topicIds) {
    for (const tab of ['learn', 'quiz', 'exercises', 'interview', 'cards', 'sources']) {
      await nav(`/topic/${id}?tab=${tab}`);
      const body = await page.$eval('.topic-body', (e) => e.textContent.trim().length);
      if (body < 40) check(`topic ${id}/${tab} has content`, false, `len=${body}`);
    }
    const sections = await (async () => { await nav(`/topic/${id}`); return $count('.lesson-sec'); })();
    if (sections < 8) check(`topic ${id} sections`, false, `${sections}`);
  }
  check('all topics and tabs render', true);

  // ---------- lesson interactivity on the exemplar topic
  await nav('/topic/dsa-sorting-searching');
  check('diagram renders', (await $count('.diagram-svg .node')) >= 6);
  await page.evaluate(() => document.querySelector('.stepper .btn.primary').click());
  check('stepper advances', (await text('.step-count')).includes('Step 2'));
  await page.evaluate(() => document.querySelector('.diagram-svg .node').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  check('diagram node shows detail', (await text('.diagram-detail')).length > 3);
  await page.evaluate(() => { [...document.querySelectorAll('.sorting-demo .btn')].find((b) => b.textContent === 'Step').click(); });
  check('sorting demo steps', (await text('.sorting-demo .demo-status')).length > 3);
  await page.evaluate(() => { [...document.querySelectorAll('.bs-demo .btn')].find((b) => b.textContent === 'Run to end').click(); });
  check('binary search demo runs', /found|not in/i.test(await text('.bs-demo .demo-status')));
  await page.evaluate(() => document.querySelector('.reveal .btn:not(.ghost)').click());
  check('reveal shows answer', await page.$eval('.reveal-body', (e) => !e.hidden));
  check('copy buttons present', (await $count('.codeblock .btn')) >= 1);

  // ---------- quiz: wrong answer -> feedback -> revision queue
  await nav('/topic/dsa-sorting-searching?tab=quiz');
  await clickText('.btn', 'Start quiz');
  // first question is a true/false whose answer is true: choose False (wrong)
  await clickText('.option', 'False');
  await clickText('.btn', 'Check answer');
  check('Check answer button disappears after answering', await page.evaluate(() => { const b = [...document.querySelectorAll('.runner .btn')].find((x) => x.textContent === 'Check answer'); return !b || b.offsetParent === null; }));
  check('quiz gives feedback on a wrong answer', (await text('.feedback .verdict')) === 'Not quite');
  check('wrong option is marked', (await $count('.option.incorrect')) === 1 && (await $count('.option.correct')) === 1);
  await nav('/revision');
  check('wrong answer queued the topic for revision', (await $count('.rev-row')) >= 1);
  check('revision schedule is shown', (await text('.schedule')).includes('+30'));
  await page.evaluate(() => { const b = document.getElementById('rev-badge'); return b; });

  // ---------- revision session
  await clickText('.btn', 'Start session');
  await page.waitForSelector('.revision-session h2.step-h');
  check('revision session opens with recap', (await text('.step-h')) === 'Quick recap');
  let guard = 0;
  while (guard++ < 40) {
    const title = await text('.step-h').catch(() => null);
    if (!title) break;
    if (title === 'Questions you missed before' || title === 'Check yourself') {
      await answerWholeRunner();
    } else if (title === 'Flashcards') {
      for (let i = 0; i < 12; i++) {
        const has = await page.$('.flipcard');
        if (!has) break;
        await page.click('.flipcard'); await sleep(40);
        await page.evaluate(() => document.querySelector('.rate .btn.medium').click()); await sleep(40);
      }
    } else if (title === 'Interview question') {
      await clickText('.btn', 'Reveal model answer'); await clickText('.btn', 'Score my answer'); await clickText('.btn', 'Continue').catch(() => clickText('.btn', 'Next question'));
    } else {
      await page.evaluate(() => { const b = [...document.querySelectorAll('.revision-session .btn.primary')].pop(); b && b.click(); });
    }
    await sleep(80);
    if (await page.$('.revision-session .summary')) break;
  }
  check('revision session reaches self-grade', (await page.$('.revision-session .summary')) !== null);
  await clickText('.btn', 'Remembered well');
  check('revision recorded', (await text('.summary h2')) === 'Revision recorded');

  // ---------- exercises
  await nav('/topic/dsa-sorting-searching?tab=exercises');
  const solLocked = await page.evaluate(() => { const b = [...document.querySelectorAll('.exercise')][0].querySelector('.solution'); return b.hidden; });
  check('solution starts hidden', solLocked);
  await page.evaluate(() => [...document.querySelectorAll('.exercise')][0].querySelector('.hints ~ .row .btn, .row .btn.small').click());
  await page.type('.exercise .scratch', 'After pass 1 the list is [2, 5, 4, 1] and so on for each pass of insertion sort.');
  await sleep(600);
  await page.evaluate(() => { const ex = document.querySelectorAll('.exercise')[0]; [...ex.querySelectorAll('.btn')].find((b) => b.textContent === 'Show solution').click(); });
  check('solution reveals after an attempt', await page.evaluate(() => !document.querySelectorAll('.exercise')[0].querySelector('.solution').hidden));
  await page.evaluate(() => document.querySelectorAll('.exercise')[0].querySelectorAll('.checklist input').forEach((i) => i.click()));
  await page.evaluate(() => [...document.querySelectorAll('.exercise')[0].querySelectorAll('.btn')].find((b) => b.textContent === 'Mark as solved').click());
  check('exercise can be marked solved', (await page.evaluate(() => document.querySelectorAll('.exercise')[0].querySelector('.ex-head .badge:last-child').textContent)) === 'Solved');

  // ---------- interview card + flashcards + flags
  await nav('/topic/dsa-sorting-searching?tab=interview');
  await page.evaluate(() => [...document.querySelectorAll('.iv-card')][0].querySelector('.btn.primary').click());
  check('interview reveals answer and key points', (await $count('.iv-card .checklist input')) >= 3);
  await nav('/topic/dsa-sorting-searching');
  await clickText('.flag-btn', 'Mark difficult');
  check('difficult flag toggles', await page.$eval('.flag-btn.on', (e) => e.textContent.includes('Difficult')));
  await clickText('.flag-btn', 'Mark mastered');
  check('mastered is refused without evidence', (await $count('.toast.warn')) >= 1);

  // ---------- practice mode
  await nav('/practice');
  await clickText('.seg button', 'Everything');
  await clickText('.btn', 'Start practice');
  await page.waitForSelector('.runner .question');
  if (await page.$('.runner .short-input')) { await page.type('.runner .short-input', 'zzz'); await clickText('.runner .btn', 'Check answer'); await clickText('.runner .btn', 'No, I missed it'); } else { await clickText('.runner .option', ''); await clickText('.runner .btn', 'Check answer'); }
  check('practice question answered', (await $count('.feedback .verdict')) === 1);

  // ---------- interview simulator
  await nav('/interview');
  await clickText('.btn', 'Start interview');
  await page.waitForSelector('.iv-card');
  await clickText('.btn', 'Reveal model answer');
  check('interview simulator shows model answer', (await $count('.iv-reveal .checklist input')) >= 3);

  // ---------- flashcards view
  await nav('/flashcards');
  await clickText('.btn', 'Start deck');
  await page.waitForSelector('.flipcard');
  await page.click('.flipcard');
  check('flashcard flips', await page.$eval('.flipcard', (e) => e.classList.contains('flipped')));
  await page.keyboard.press('2');
  await sleep(80);
  check('flashcard rated with keyboard', (await text('.deck-progress')).includes('Card 2'));


  // ---------- AI quiz (against the fake provider)
  await nav('/ai-quiz');
  check('AI quiz page asks for provider setup first', (await text('main h1')) === 'AI quiz' && (await page.$eval('.ai-settings', (e) => e.open)));
  check('provider URL field is hidden for a preset provider', await page.$eval('input[aria-label="Provider URL"]', (e) => e.offsetParent === null));
  check('Generate is disabled until configured', await page.$eval('button.primary:not(.small)', (b) => b.disabled));
  await page.select('.ai-form select', 'custom');
  await page.type('input[aria-label="Provider URL"]', `http://localhost:${FAKE_PORT}/v1`);
  await page.type('input[aria-label="Model"]', 'fake-model');
  await page.type('input[aria-label="API key"]', 'e2e-secret-key');
  await clickText('.ai-form .btn', 'Load models');
  await page.waitForFunction(() => /1 models available/.test(document.querySelector('.demo-status').textContent), { timeout: 5000 });
  check('Load models lists chat models only', (await $count('#ai-models option')) === 1);
  await clickText('.ai-form .btn', 'Test connection');
  await page.waitForFunction(() => /Connected/.test(document.querySelector('.demo-status').textContent), { timeout: 5000 });
  check('Test connection succeeds', true);
  await page.select('select[aria-label="Topic"]', 'docker-fundamentals');
  await clickText('.seg button', '3');
  await clickText('.btn', 'Generate quiz');
  await page.waitForSelector('.runner .question', { timeout: 8000 });
  check('Cancel button is hidden when idle', await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find((x) => x.textContent === 'Cancel'); return !b || b.offsetParent === null; }));
  check('AI quiz shows the AI-generated warning', (await text('.callout.warn .callout-title')) === 'AI-generated questions');
  const gen = fake.requests.filter((r) => r.url.endsWith('/chat/completions')).pop();
  const sent = JSON.parse(gen.body);
  check('request carries the key as a bearer token and the chosen model', gen.auth === 'Bearer e2e-secret-key' && sent.model === 'fake-model');
  check('request contains the lesson text as delimited data', /<lesson>[\s\S]*Docker[\s\S]*<\/lesson>/.test(sent.messages[1].content));
  check('request contains no learner data or key in the body', !/learnings\.progress|e2e-secret-key/.test(gen.body));
  await answerWholeRunner();
  await page.waitForSelector('.summary', { timeout: 5000 });
  check('AI quiz summary says it does not change progress', /does not change your progress/.test(await text('.summary')));
  const afterAi = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('learnings.progress.v1')); return { aiItems: Object.keys(s.items).filter((k) => k.includes(':q:ai-')).length, hasKey: JSON.stringify(s).includes('e2e-secret-key'), prefsHaveKey: (localStorage.getItem('learnings.ai.prefs.v1') || '').includes('e2e-secret-key'), localKey: localStorage.getItem('learnings.ai.key.v1'), sessionKey: (() => { try { return JSON.parse(sessionStorage.getItem('learnings.ai.key.v1')).key; } catch { return null; } })() }; });
  check('AI answers are not recorded in progress', afterAi.aiItems === 0);
  check('key is kept in sessionStorage only by default', afterAi.sessionKey === 'e2e-secret-key' && afterAi.localKey === null && !afterAi.prefsHaveKey && !afterAi.hasKey);
  // rate-limit error is shown clearly
  fake.expectFailures = true; fake.mode = '429';
  await page.waitForFunction(() => { const b = [...document.querySelectorAll('.btn')].find((x) => x.textContent === 'Generate another set'); return !!b; });
  await clickText('.btn', 'Generate another set');
  await page.waitForFunction(() => /Rate limit/i.test(document.querySelector('.demo-status').textContent), { timeout: 8000 });
  check('429 shows a rate-limit message', true);
  // cancel while waiting
  fake.mode = 'ok'; fake.delayMs = 4000;
  await page.waitForFunction(() => !document.querySelector('button.primary:not(.small)').disabled, { timeout: 8000 });
  await clickText('.btn', 'Generate quiz');
  await sleep(300);
  await clickText('.btn', 'Cancel');
  await page.waitForFunction(() => /Cancelled/.test(document.querySelector('.demo-status').textContent), { timeout: 5000 });
  check('Cancel aborts a slow request', true);
  fake.delayMs = 0; fake.expectFailures = false;
  // provider change must clear a typed key (it must never be sent to a different endpoint)
  await nav('/ai-quiz');
  await page.select('.ai-form select', 'custom');
  await page.type('input[aria-label="API key"]', 'typed-for-custom-1234');
  await page.select('.ai-form select', 'groq');
  check('changing provider clears the typed key', (await page.$eval('input[aria-label="API key"]', (e) => e.value)) === '');
  await page.select('.ai-form select', 'custom');
  await page.$eval('input[aria-label="Provider URL"]', (e) => { e.value = ''; });
  await page.type('input[aria-label="Provider URL"]', `http://localhost:${FAKE_PORT}/v1`);
  await page.type('input[aria-label="API key"]', 'e2e-secret-key');
  await page.$eval('input[aria-label="Provider URL"]', (e) => { e.value = 'http://localhost:4600/v1'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  check('changing the provider URL to another origin clears the typed key', (await page.$eval('input[aria-label="API key"]', (e) => e.value)) === '');
  await page.$eval('input[aria-label="Provider URL"]', (e) => { e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.type('input[aria-label="Provider URL"]', `http://localhost:${FAKE_PORT}/v1`);
  await page.type('input[aria-label="Model"]', 'fake-model');
  await page.type('input[aria-label="API key"]', 'e2e-secret-key');
  // remember on device -> passphrase required, key stored encrypted only
  await page.evaluate(() => { document.querySelector('.ai-form input[type=checkbox]').click(); });
  await clickText('.ai-form .btn', 'Save');
  check('saving with Remember but no passphrase is refused', (await $count('.toast.warn')) >= 1 && (await page.evaluate(() => localStorage.getItem('learnings.ai.vault.v1'))) === null);
  await page.type('input[aria-label="Passphrase to encrypt the saved key"]', 'correct horse battery staple');
  await clickText('.ai-form .btn', 'Save');
  await sleep(1500); // PBKDF2 key derivation
  const stored = await page.evaluate(() => ({ all: JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }), vault: localStorage.getItem('learnings.ai.vault.v1') }));
  check('encrypted vault is stored', !!stored.vault && JSON.parse(stored.vault).ct.length > 20);
  check('the plaintext key appears nowhere in localStorage or sessionStorage', !stored.all.includes('e2e-secret-key'));
  // reload = new page load: locked until unlocked
  await page.reload({ waitUntil: 'networkidle0' });
  await nav('/ai-quiz');
  check('after reload the saved key is locked', (await page.$eval('.ai-form .callout', (e) => e.offsetParent !== null)) && (await page.$eval('button.primary:not(.small)', (b) => b.disabled)));
  await page.type('input[aria-label="Passphrase to unlock the saved key"]', 'definitely the wrong one');
  await clickText('.ai-form .btn', 'Unlock');
  await page.waitForFunction(() => /Could not unlock/.test(document.querySelector('.demo-status').textContent), { timeout: 8000 });
  check('wrong passphrase does not unlock', await page.$eval('button.primary:not(.small)', (b) => b.disabled));
  await page.$eval('input[aria-label="Passphrase to unlock the saved key"]', (e) => { e.value = ''; });
  await page.type('input[aria-label="Passphrase to unlock the saved key"]', 'correct horse battery staple');
  await clickText('.ai-form .btn', 'Unlock');
  await page.waitForFunction(() => /unlocked/i.test(document.querySelector('.demo-status').textContent), { timeout: 8000 });
  check('right passphrase unlocks the key for this page only', !(await page.$eval('button.primary:not(.small)', (b) => b.disabled)) && !(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).then((t) => t.includes('e2e-secret-key'))));
  // diagnostics never contain the key
  await nav('/settings');
  await clickText('.btn', 'Show diagnostics');
  check('diagnostics panel does not contain the key', !(await text('pre.code')).includes('e2e-secret-key'));
  // forget everywhere
  await nav('/ai-quiz');
  await clickText('.ai-form .btn', 'Forget key');
  check('Forget key clears the vault and session', await page.evaluate(() => localStorage.getItem('learnings.ai.vault.v1') === null && sessionStorage.getItem('learnings.ai.key.v1') === null));


  // ---------- on-device AI (Chrome built-in) against a mock of the documented LanguageModel API
  const page2 = await browser.newPage();
  await page2.setViewport({ width: 1280, height: 900 });
  page2.on('console', (m) => { if (['error', 'warning'].includes(m.type())) consoleIssues.push(`[page2 console.${m.type()}] ${m.text()}`); });
  page2.on('pageerror', (e) => consoleIssues.push(`[page2 pageerror] ${e.message}`));
  const p2requests = [];
  page2.on('request', (r) => p2requests.push(r.url()));
  await page2.evaluateOnNewDocument(() => {
    const st = { state: 'downloadable', calls: [] };
    window.__lm = st;
    const qs = JSON.stringify({ questions: [1, 2, 3].map((i) => ({ prompt: `On-device question ${i} about containers?`, options: ['Right', 'Wrong one', 'Wrong two', 'Wrong three'], answerIndex: 0, explanation: 'Because the lesson says so.', wrongExplanations: ['', 'No', 'No', 'No'], hint: 'think', difficulty: 1, kind: 'concept' })) });
    window.LanguageModel = {
      async availability(o) { st.calls.push({ availability: JSON.stringify(o) }); return st.state; },
      async create(o) {
        st.calls.push({ create: Object.keys(o).sort().join(','), system: !!(o.initialPrompts && o.initialPrompts[0] && o.initialPrompts[0].role === 'system'), active: navigator.userActivation.isActive });
        if (o.monitor && st.state !== 'available') {
          o.monitor({ addEventListener: (n, f) => { if (n === 'downloadprogress') [0.3, 0.7, 1].forEach((x, i) => setTimeout(() => f({ loaded: x }), 40 * i)); } });
          await new Promise((r) => setTimeout(r, 250));
          st.state = 'available';
        }
        return { contextWindow: 6000, async prompt(t, po) { st.calls.push({ promptChars: t.length, constraint: !!po.responseConstraint }); return qs; }, destroy() { st.calls.push({ destroy: true }); } };
      },
    };
  });
  const c2 = async (sel, txt) => { const ok = await page2.evaluate((s2, t) => { const el = [...document.querySelectorAll(s2)].find((e) => e.textContent.trim().includes(t)); if (el) { el.click(); return true; } return false; }, sel, txt); if (!ok) throw new Error(`page2: no ${sel} containing "${txt}"`); await sleep(80); };
  await page2.goto(`${BASE}#/ai-quiz`, { waitUntil: 'networkidle0' });
  await page2.waitForSelector('.ai-form');
  await page2.select('.ai-form select', 'chrome');
  await sleep(200);
  const vis = (sel) => page2.$eval(sel, (e) => e.offsetParent !== null);
  check('on-device: the model needs downloading first', /not been downloaded/.test(await page2.$eval('.ai-form .callout:not([hidden]) p', (e) => e.textContent)) && (await page2.$eval('button.primary:not(.small)', (b) => b.disabled)));
  check('on-device: no key, model, URL or passphrase fields are shown', !(await vis('input[aria-label="API key"]')) && !(await vis('input[aria-label="Model"]')) && !(await vis('input[aria-label="Provider URL"]')));
  check('on-device: the privacy text says nothing leaves the device', /nothing is sent to any server/.test(await page2.$eval('.callout.note p', (e) => e.textContent)));
  await c2('.btn', 'Download model');
  await page2.waitForFunction(() => /on-device model is ready/i.test(document.querySelector('.demo-status').textContent), { timeout: 8000 });
  check('on-device: download completes and Generate becomes available', !(await page2.$eval('button.primary:not(.small)', (b) => b.disabled)));
  await page2.select('select[aria-label="Topic"]', 'docker-fundamentals');
  await c2('.seg button', '3');
  await c2('.btn', 'Generate quiz');
  await page2.waitForSelector('.runner .question', { timeout: 8000 });
  check('on-device: banner says it ran on this device', /running on this device/.test(await page2.$eval('.callout.warn p', (e) => e.textContent)));
  for (let i = 0; i < 3; i++) {
    await c2('.runner .option', '');
    await c2('.runner .btn', 'Check answer');
    await page2.evaluate(() => { const b = [...document.querySelectorAll('.runner .btn.primary')].pop(); b && b.click(); });
    await sleep(100);
  }
  await page2.waitForSelector('.summary', { timeout: 5000 });
  const calls = await page2.evaluate(() => window.__lm.calls);
  check('on-device: availability and create used the same IO options and a system prompt', calls.some((c) => c.availability && /expectedInputs/.test(c.availability)) && calls.some((c) => c.system === true));
  check('on-device: the download was started from a user click', calls.find((c) => c.create && c.active !== undefined) && calls.filter((c) => c.create).some((c) => c.active === true));
  check('on-device: JSON schema constraint was requested and prompt fits the small window', calls.some((c) => c.promptChars && c.constraint && c.promptChars < 6000 * 3));
  check('on-device: every session was destroyed', calls.filter((c) => c.destroy).length >= 2);
  check('on-device: no network request left the site (only the app origin)', p2requests.every((u) => u.startsWith(BASE.split('#')[0].replace(/\/$/, '')) || u.startsWith('data:')), p2requests.filter((u) => !u.startsWith(BASE.split('#')[0].replace(/\/$/, ''))).join(','));
  await page2.close();

  // ---------- learning map
  await nav('/map');
  const nodes = await $count('.mnode');
  check('map shows every topic', nodes === topicIds.length, `nodes=${nodes}`);
  await page.evaluate(() => document.querySelector('.mnode').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  check('map node opens detail panel', (await $count('.map-panel .btn')) >= 2);
  await clickText('.btn', 'List view');
  check('map list view available', await page.$eval('.map-list', (e) => !e.hidden));

  // ---------- dashboard, settings
  await nav('/dashboard');
  check('dashboard shows next actions', (await $count('.rec-list li')) >= 1);
  check('dashboard shows weak/mastery sections', (await $count('.stack-bar')) === 1);
  await nav('/settings');
  const settingsBtns = await page.$$eval('.btn', (bs) => bs.map((b) => b.textContent.trim()));
  check('settings has export/import/reset and forget-key', ['Export progress', 'Import progress', 'Reset all progress', 'Forget my API key'].every((t) => settingsBtns.includes(t)));

  // ---------- notes library + a note with images + search
  await nav('/notes');
  check('library lists areas', (await $count('details.area')) >= 15);
  await nav('/notes/KUBERNETES/README.md');
  await sleep(500);
  check('note renders headings and code', (await $count('.note h2')) > 5 && (await $count('.note pre.code')) > 3);
  await page.$$eval('.note img', (imgs) => imgs.forEach((i) => { i.loading = 'eager'; }));
  await sleep(1500); // lazy images only load near the viewport; force them so we can verify every one
  const broken = await page.$$eval('.note img', (imgs) => imgs.filter((i) => !i.complete || i.naturalWidth === 0).length);
  check('note images load', broken === 0, `broken=${broken}`);
  await nav('/notes/Cloud-Learnings/README.md');
  const internal = await page.$$eval('.note a[href^="#/notes/"]', (a) => a.length);
  check('notes cross-link inside the site', internal > 3, `internal=${internal}`);
  await nav('/search?q=kubernetes%20pods');
  await page.waitForFunction(() => document.querySelectorAll('.result-list li').length > 3, { timeout: 8000 });
  check('search returns topic and note results', (await $count('.result-list li')) > 3);

  // ---------- header search + theme
  await page.focus('#search-input');
  await page.type('#search-input', 'rate limiter');
  await sleep(400);
  check('header search shows suggestions', (await $count('#search-pop a')) >= 2);
  await page.keyboard.press('Escape');
  await page.click('#theme-btn');
  const t1 = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  check('theme toggles', t1 === 'dark' || t1 === 'light');
  await page.reload({ waitUntil: 'networkidle0' });
  check('theme persists across reload', (await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === t1);

  // ---------- progress persistence + reset
  const saved = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('learnings.progress.v1')).items).length);
  check('progress persisted to localStorage', saved > 3, `items=${saved}`);
  await nav('/settings');
  await clickText('.btn.danger', 'Reset all progress');
  await page.waitForSelector('dialog[open]');
  await page.evaluate(() => [...document.querySelectorAll('dialog[open] .btn')].find((b) => b.textContent === 'Reset everything').click());
  await sleep(300);
  check('reset also removed AI settings', await page.evaluate(() => ['learnings.ai.vault.v1', 'learnings.ai.prefs.v1'].every((k) => localStorage.getItem(k) === null) && sessionStorage.getItem('learnings.ai.key.v1') === null));
  check('reset clears progress', (await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('learnings.progress.v1')); return Object.keys(s.items).length + Object.keys(s.topics).length; })) === 0);

  // ---------- 404 and keyboard
  await nav('/does-not-exist');
  check('unknown route shows not-found page', (await text('main h1')) === 'Page not found');

  // ---------- full width/height and responsiveness across device sizes
  const sizes = [[360, 740, true], [768, 1024, true], [1024, 768, false], [1440, 900, false], [1920, 1080, false]];
  const routes = ['/', '/topics', '/topic/docker-fundamentals', '/topic/dsa-sorting-searching?tab=quiz', '/map', '/dashboard', '/practice', '/revision', '/interview', '/flashcards', '/notes/KUBERNETES/README.md', '/settings'];
  for (const [w, hgt, mobile] of sizes) {
    await page.setViewport({ width: w, height: hgt, isMobile: mobile, hasTouch: mobile });
    for (const r of routes) {
      await nav(r);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${w}px ${r} has no horizontal overflow`, over <= 2, `overflow=${over}px`);
    }
    await nav('/topics');
    const m = await page.evaluate(() => { const v = document.querySelector('.view').getBoundingClientRect(); return { view: Math.round(v.width), win: window.innerWidth }; });
    check(`${w}px content uses the full width`, m.view >= m.win - 2, `view=${m.view} window=${m.win}`);
  }
  await page.setViewport({ width: 1920, height: 1080 });
  await nav('/map');
  const mapFill = await page.evaluate(() => { const b = document.querySelector('.map-box').getBoundingClientRect(); return { bottom: Math.round(b.bottom), win: window.innerHeight, width: Math.round(b.width) }; });
  check('map fills the viewport height on a large screen', mapFill.bottom >= mapFill.win * 0.7 && mapFill.width > 1200, JSON.stringify(mapFill));
  await nav('/topic/docker-fundamentals');
  const lesson = await page.evaluate(() => Math.round(document.querySelector('.lesson').getBoundingClientRect().width));
  check('lesson body is wide on a large screen', lesson > 1300, `lesson=${lesson}`);
  await nav('/dashboard');
  const pageFillsHeight = await page.evaluate(() => document.documentElement.scrollHeight >= window.innerHeight && document.querySelector('.site-footer').getBoundingClientRect().bottom >= window.innerHeight - 2);
  check('footer sits at the bottom of the viewport', pageFillsHeight);
} catch (e) {
  problems.push(`script error: ${e.message}`);
  console.error(e);
}

await browser.close();
fakeServer.close();
const unique = [...new Set(consoleIssues)];
check('no console errors, warnings or failed requests', unique.length === 0, `\n  ${unique.slice(0, 20).join('\n  ')}`);
console.log(`\n${passed.length} checks passed, ${problems.length} problem(s)`);
process.exit(problems.length ? 1 : 0);
