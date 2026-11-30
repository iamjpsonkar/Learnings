// On-device (Chrome built-in AI) provider, tested against a mock of the documented LanguageModel API:
// availability()/create() take the same expectedInputs/expectedOutputs; create() takes initialPrompts, monitor, signal;
// session.prompt(text, { signal, responseConstraint }); contextWindow; QuotaExceededError{requested, contextWindow}; destroy().
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtures } from './helpers.mjs';
import { mulberry32 } from '../web/js/core/util.js';
import { chromeAvailability, describeAvailability, downloadModel, openChromeSession, contextBudgetChars, CHROME_IO, chromeApi } from '../web/js/ai/chrome.js';
import { generateQuestions, testConnection } from '../web/js/ai/client.js';
import { buildMcqPrompt, MCQ_SCHEMA, LIMITS, lessonContext } from '../web/js/ai/prompt.js';

const mkQ = (i) => ({ prompt: `On-device generated question number ${i}?`, options: ['Right', 'Wrong A', 'Wrong B', 'Wrong C'], answerIndex: 0, explanation: 'Because the lesson says so.', wrongExplanations: ['', 'a', 'b', 'c'], hint: 'think', difficulty: 1, kind: 'concept' });
const good = (n) => JSON.stringify({ questions: Array.from({ length: n }, (_, i) => mkQ(i + 1)) });

/** Mock LanguageModel. behaviour: { state, contextWindow, replies: [...], progress: [0.25, 1], rejectConstraint, overflowOnce } */
function mockApi(b = {}) {
  const log = { availabilityArgs: [], createArgs: [], prompts: [], destroyed: 0, sessions: 0 };
  let replyIdx = 0;
  let overflowed = false;
  const api = {
    log,
    async availability(opts) { log.availabilityArgs.push(opts); if (b.availabilityThrows) throw new Error('boom'); return b.state || 'available'; },
    async create(opts) {
      log.createArgs.push(opts);
      if (b.createThrows) { const e = new Error('x'); e.name = b.createThrows; throw e; }
      if (opts.monitor) opts.monitor({ addEventListener: (name, fn) => { if (name === 'downloadprogress') for (const loaded of b.progress || []) fn({ loaded }); } });
      log.sessions++;
      return {
        contextWindow: b.contextWindow ?? 6000,
        async prompt(text, o) {
          log.prompts.push({ text, o });
          if (o.signal && o.signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
          if (b.hang) return new Promise((_, rej) => o.signal.addEventListener('abort', () => { const e = new Error('a'); e.name = 'AbortError'; rej(e); }));
          if (b.rejectConstraint && o.responseConstraint) { const e = new Error('no'); e.name = 'NotSupportedError'; throw e; }
          if (b.overflowOnce && !overflowed) { overflowed = true; const e = new Error('too big'); e.name = 'QuotaExceededError'; e.requested = 12000; e.contextWindow = 6000; throw e; }
          const r = (b.replies || [good(3)])[Math.min(replyIdx++, (b.replies || [1]).length - 1)];
          return r;
        },
        destroy() { log.destroyed++; },
      };
    },
  };
  return api;
}

test('availability: passes the documented IO options, maps states, treats errors and unknown values as unavailable', async () => {
  const a = mockApi({ state: 'downloadable' });
  assert.equal(await chromeAvailability(a), 'downloadable');
  assert.deepEqual(a.log.availabilityArgs[0], CHROME_IO);
  assert.equal(await chromeAvailability(null), 'missing');
  assert.equal(await chromeAvailability(mockApi({ availabilityThrows: true })), 'unavailable');
  assert.equal(await chromeAvailability(mockApi({ state: 'weird' })), 'unavailable');
  assert.equal(chromeApi({}), null);
  for (const s of ['missing', 'unavailable', 'downloadable', 'downloading', 'available']) assert.ok(describeAvailability(s).length > 20);
});

test('download: needs a click unless already available, reports progress, destroys the temporary session', async () => {
  const a = mockApi({ state: 'downloadable', progress: [0.25, 0.5, 1] });
  await assert.rejects(downloadModel({ api: a, isActive: () => false }), (e) => e.code === 'activation');
  assert.equal(a.log.createArgs.length, 0, 'no create() without user activation');
  const seen = [];
  await downloadModel({ api: a, isActive: () => true, onProgress: (p) => seen.push(p) });
  assert.deepEqual(seen, [25, 50, 100]);
  assert.deepEqual({ ei: a.log.createArgs[0].expectedInputs, eo: a.log.createArgs[0].expectedOutputs }, { ei: CHROME_IO.expectedInputs, eo: CHROME_IO.expectedOutputs });
  assert.equal(a.log.destroyed, 1);
  await assert.rejects(downloadModel({ api: mockApi({ state: 'unavailable' }), isActive: () => true }), (e) => e.code === 'unavailable');
  await assert.rejects(downloadModel({ api: null }), (e) => e.code === 'unavailable');
  const ok = mockApi({ state: 'available' });
  await downloadModel({ api: ok, isActive: () => false }); // already downloaded: no gesture needed
  assert.equal(ok.log.sessions, 1);
});

test('session: system prompt goes in initialPrompts, JSON schema is the responseConstraint, session is destroyed', async () => {
  const a = mockApi({ replies: ['{"ok":true}'] });
  const s = await openChromeSession({ system: 'SYS', api: a });
  assert.deepEqual(a.log.createArgs[0].initialPrompts, [{ role: 'system', content: 'SYS' }]);
  assert.equal(s.contextWindow, 6000);
  assert.equal(await s.run('hi', { schema: MCQ_SCHEMA }), '{"ok":true}');
  assert.equal(a.log.prompts[0].o.responseConstraint, MCQ_SCHEMA);
  s.destroy();
  assert.equal(a.log.destroyed, 1);
  await assert.rejects(openChromeSession({ system: 's', api: mockApi({ state: 'downloadable' }) }), (e) => e.code === 'activation');
  await assert.rejects(openChromeSession({ system: 's', api: mockApi({ state: 'unavailable' }) }), (e) => e.code === 'unavailable');
});

test('session: retries without responseConstraint if the build rejects it; maps abort, timeout and other errors', async () => {
  const a = mockApi({ rejectConstraint: true, replies: ['fine'] });
  const s = await openChromeSession({ system: 's', api: a });
  assert.equal(await s.run('x', { schema: MCQ_SCHEMA }), 'fine');
  assert.equal(a.log.prompts.length, 2);
  assert.equal(a.log.prompts[1].o.responseConstraint, undefined);
  const ctl = new AbortController();
  const hung = await openChromeSession({ system: 's', api: mockApi({ hang: true }) });
  const p = hung.run('x', { signal: ctl.signal });
  setTimeout(() => ctl.abort(), 10);
  await assert.rejects(p, (e) => e.code === 'aborted');
  await assert.rejects(hung.run('x', { timeoutMs: 20 }), (e) => e.code === 'timeout');
  await assert.rejects(openChromeSession({ system: 's', api: mockApi({ createThrows: 'NotAllowedError' }) }), (e) => e.code === 'activation');
  await assert.rejects(openChromeSession({ system: 's', api: mockApi({ createThrows: 'NotSupportedError' }) }), (e) => e.code === 'badrequest');
  await assert.rejects(openChromeSession({ system: 's', api: mockApi({ createThrows: 'WeirdError' }) }), (e) => e.code === 'server');
});

test('context budget shrinks with the window and the number of questions, within sane bounds', () => {
  assert.ok(contextBudgetChars(4000, 5) < contextBudgetChars(8000, 3));
  assert.equal(contextBudgetChars(1e9, 3), LIMITS.contextChars);
  assert.equal(contextBudgetChars(500, 5), LIMITS.minContextChars);
  assert.equal(contextBudgetChars(undefined, 3), 4000);
});

test('prompt: contextChars is honoured (and clamped) so small models get a smaller lesson', () => {
  const { topic } = fixtures();
  const big = lessonContext(topic);
  const small = buildMcqPrompt(topic, { count: 3, difficulty: 1, kinds: [], contextChars: 2000 });
  assert.ok(small.user.length < big.length);
  assert.ok(small.user.length < 2000 + 800);
  assert.ok(buildMcqPrompt(topic, { count: 3, difficulty: 1, kinds: [], contextChars: 10 }).user.includes('[lesson truncated]'));
});

test('generate on device: sized to the context window, capped at 5, validated, shuffled, nothing sent over the network', async () => {
  const { topic } = fixtures();
  const a = mockApi({ contextWindow: 3000, replies: [good(8)] });
  const origFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('network must not be used on device'); };
  try {
    const r = await generateQuestions({ provider: 'chrome' }, topic, { count: 10, difficulty: 2, kinds: ['concept'] }, { api: a, rng: mulberry32(3) });
    assert.equal(r.questions.length, 5, 'capped at the on-device maximum');
    assert.ok(r.questions.every((q) => q.options[q.answer] === 'Right'));
    const sent = a.log.prompts[0].text;
    assert.ok(sent.length < 3000 * 3, 'prompt fits the small context window');
    assert.match(sent, /<lesson>/);
    assert.equal(a.log.destroyed, 1);
    assert.equal(a.log.createArgs[0].initialPrompts[0].role, 'system');
  } finally { globalThis.fetch = origFetch; }
});

test('generate on device: a context overflow shrinks the lesson text and retries in a fresh session', async () => {
  const { topic } = fixtures();
  const a = mockApi({ overflowOnce: true, replies: [good(3)], contextWindow: 20000 });
  const r = await generateQuestions({ provider: 'chrome' }, topic, { count: 3, difficulty: 1, kinds: [] }, { api: a, rng: mulberry32(1) });
  assert.equal(r.questions.length, 3);
  assert.equal(a.log.sessions, 2);
  assert.equal(a.log.destroyed, 2, 'every session is destroyed');
  assert.ok(a.log.prompts[1].text.length < a.log.prompts[0].text.length, 'second prompt is smaller');
});

test('generate on device: unusable output retries then fails with a helpful message; sessions never leak', async () => {
  const { topic } = fixtures();
  const a = mockApi({ replies: ['I am sorry, I cannot do that.'] });
  await assert.rejects(generateQuestions({ provider: 'chrome' }, topic, { count: 3, difficulty: 1, kinds: [] }, { api: a }), (e) => e.code === 'format' && /single section|another provider/.test(e.message));
  assert.equal(a.log.sessions, a.log.destroyed);
  assert.ok(a.log.sessions <= 3, 'bounded attempts');
  await assert.rejects(generateQuestions({ provider: 'chrome' }, topic, { count: 3, difficulty: 1, kinds: [] }, { api: mockApi({ state: 'downloadable' }) }), (e) => e.code === 'activation');
});

test('test connection works on device and cleans up', async () => {
  const a = mockApi({ replies: ['{"ok":true}'] });
  assert.equal(await testConnection({ provider: 'chrome' }, { api: a }), true);
  assert.equal(a.log.destroyed, 1);
});
