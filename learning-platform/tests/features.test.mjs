import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtures, root, day } from './helpers.mjs';
import { defaultState, normalizeState } from '../web/js/core/store.js';
import { mulberry32 } from '../web/js/core/util.js';
import { streak, goalProgress, goalDaysMet, heatmapGrid, GOAL_OPTIONS } from '../web/js/engine/activity.js';
import { buildGlossary, glossaryLetters, buildGlossaryIndex, searchGlossary } from '../web/js/engine/glossary.js';
import { buildExam, gradeExam, recordExam, overrideShortAnswer, isAnswered, timeLeftSec, fmtClock, examStats, saveInProgress, loadInProgress, clearInProgress, defaultLimitSec } from '../web/js/engine/exam.js';
import { recordQuiz } from '../web/js/engine/recorder.js';
import { buildPracticeSession } from '../web/js/engine/sessions.js';
import { itemKey } from '../web/js/engine/mastery.js';
import { revisionBuckets } from '../web/js/engine/srs.js';

const fakeStorage = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) }; };

// ------------------------------------------------------------------ activity and goals
test('streak counts consecutive active days, tolerates a not-yet-active today, and stops at a gap', () => {
  const a = { '2026-01-10': 3, '2026-01-09': 1, '2026-01-08': 2, '2026-01-06': 5 };
  assert.equal(streak(a, '2026-01-10'), 3);
  assert.equal(streak(a, '2026-01-11'), 3, 'nothing yet today: yesterday still counts');
  assert.equal(streak(a, '2026-01-12'), 0, 'a missed day breaks it');
  assert.equal(streak({}, '2026-01-10'), 0);
});

test('daily goal progress, met state, off state, and goal days in the last week', () => {
  assert.deepEqual(goalProgress({ '2026-02-01': 4 }, '2026-02-01', 10), { goal: 10, done: 4, pct: 40, met: false });
  assert.equal(goalProgress({ '2026-02-01': 25 }, '2026-02-01', 10).pct, 100);
  assert.equal(goalProgress({ '2026-02-01': 25 }, '2026-02-01', 10).met, true);
  assert.equal(goalProgress({ '2026-02-01': 9 }, '2026-02-01', 0).goal, 0);
  assert.equal(goalDaysMet({ '2026-02-01': 10, '2026-01-31': 12, '2026-01-30': 3, '2026-01-20': 99 }, '2026-02-01', 10, 7), 2);
  assert.equal(goalDaysMet({}, '2026-02-01', 0), 0);
  assert.ok(GOAL_OPTIONS.includes(0) && GOAL_OPTIONS.every((n) => Number.isInteger(n)));
});

test('heat-map grid: 13 weeks of 7 days, future days are null, levels scale with the busiest day', () => {
  const grid = heatmapGrid({ '2026-03-04': 10, '2026-03-03': 2 }, '2026-03-04', 12);
  assert.equal(grid.length, 13);
  assert.ok(grid.every((c) => c.length === 7));
  const cells = grid.flat();
  assert.equal(cells.find((c) => c.date === '2026-03-04').level, 4);
  assert.ok(cells.find((c) => c.date === '2026-03-03').level >= 1);
  assert.ok(cells.some((c) => c.n === null), 'days after today are blank');
  assert.equal(cells.find((c) => c.date === '2026-03-02').level, 0);
});

// ------------------------------------------------------------------ glossary
test('glossary merges a term across topics, sorts A-Z, and groups non-letters under #', () => {
  const topics = [
    { id: 'a', title: 'A', recap: { definitions: [{ term: 'Stable sort', meaning: 'Keeps equal keys in order.' }, { term: '3-way partition', meaning: 'Splits into <, =, >.' }] } },
    { id: 'b', title: 'B', recap: { definitions: [{ term: 'stable  SORT', meaning: 'Another wording.' }, { term: 'Cache', meaning: 'Fast storage.' }] } },
    { id: 'c', title: 'C' },
  ];
  const g = buildGlossary(topics);
  assert.deepEqual(g.map((e) => e.term), ['3-way partition', 'Cache', 'Stable sort']);
  assert.equal(g.find((e) => e.key === 'stable sort').meanings.length, 2);
  assert.deepEqual(glossaryLetters(g), ['C', 'S', '#']);
  assert.equal(g[0].letter, '#');
});

test('glossary search is AND, ranks term matches first, and supports prefixes', () => {
  const g = buildGlossary([{ id: 'a', title: 'A', recap: { definitions: [{ term: 'Idempotency', meaning: 'Repeating a request has the same effect.' }, { term: 'Cache', meaning: 'Stores results to avoid repeating work.' }] } }]);
  const idx = buildGlossaryIndex(g);
  assert.equal(searchGlossary(idx, 'idem')[0].term, 'Idempotency');
  assert.deepEqual(searchGlossary(idx, 'repeating').map((e) => e.term).sort(), ['Cache', 'Idempotency'], 'both meanings contain the word');
  assert.deepEqual(searchGlossary(idx, 'cache repeating').map((e) => e.term), ['Cache']);
  assert.equal(searchGlossary(idx, 'zzz').length, 0);
  assert.equal(searchGlossary(idx, '').length, 0);
});

test('glossary over every real topic: hundreds of unique terms, none empty, every entry links to real topics', () => {
  const dir = path.join(root, 'content/topics');
  const topics = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).map((t) => ({ id: t.id, title: t.id, recap: t.recap }));
  const g = buildGlossary(topics);
  assert.ok(g.length > 150, `only ${g.length} terms`);
  assert.equal(new Set(g.map((e) => e.key)).size, g.length);
  assert.ok(g.every((e) => e.term.trim() && e.meanings.length && e.meanings.every((m) => m.meaning.trim() && topics.some((t) => t.id === m.topicId))));
  assert.ok(searchGlossary(buildGlossaryIndex(g), 'stable').some((e) => /stable/i.test(e.term)));
});

// ------------------------------------------------------------------ exam mode
test('an exam is a fair sample: missed questions are NOT over-picked (unlike practice)', () => {
  const { topic, topicsById, state } = fixtures();
  for (const q of topic.quiz.slice(0, 2)) for (let i = 0; i < 3; i++) recordQuiz(state, topic.id, q.id, { correct: false });
  const missed = new Set(topic.quiz.slice(0, 2).map((q) => q.id));
  let examHits = 0; let practiceHits = 0;
  const N = 200;
  for (let seed = 0; seed < N; seed++) {
    const ex = buildExam(state, topicsById, { scope: 'topics', topicIds: [topic.id], count: 3 }, mulberry32(seed));
    examHits += ex.items.filter((x) => missed.has(x.q.id)).length;
    const pr = buildPracticeSession(state, topicsById, { scope: 'topics', topicIds: [topic.id], count: 3, difficulty: 'any' }, mulberry32(seed));
    practiceHits += pr.questions.filter((x) => missed.has(x.q.id)).length;
  }
  const expected = (N * 3 * missed.size) / topic.quiz.length; // chance level
  assert.ok(Math.abs(examHits - expected) < expected * 0.25, `exam picked missed ${examHits}, chance ~${Math.round(expected)}`);
  assert.ok(practiceHits > examHits * 1.4, 'practice favours missed questions much more');
});

test('buildExam returns the requested number, a default time limit, and honours an explicit limit', () => {
  const { topic, topicsById, state } = fixtures();
  const e = buildExam(state, topicsById, { scope: 'topics', topicIds: [topic.id], count: 6, types: ['mcq', 'tf'] }, mulberry32(1));
  assert.equal(e.items.length, 6);
  assert.ok(e.items.every((x) => ['mcq', 'tf'].includes(x.q.type)));
  assert.equal(e.limitSec, defaultLimitSec(6));
  assert.equal(buildExam(state, topicsById, { scope: 'topics', topicIds: [topic.id], count: 4, limitSec: 120 }, mulberry32(1)).limitSec, 120);
});

test('grading handles every type; unanswered counts as wrong; per-topic totals add up', () => {
  const { topic } = fixtures();
  const pick = (t) => topic.quiz.find((q) => q.type === t);
  const items = ['mcq', 'multi', 'tf', 'short'].map((t) => ({ topicId: topic.id, q: pick(t) }));
  const right = [pick('mcq').answer, pick('multi').answer, pick('tf').answer, 'lo + (hi - lo) // 2'];
  const all = gradeExam(items, right);
  assert.equal(all.correct, 4);
  assert.equal(all.percent, 100);
  const mixed = gradeExam(items, [pick('mcq').answer, [], null, 'wrong']);
  assert.deepEqual([mixed.correct, mixed.unanswered, mixed.percent], [1, 2, 25]);
  assert.equal(mixed.perTopic[topic.id].total, 4);
  assert.equal(isAnswered(pick('tf'), false), true, 'false is an answer');
  assert.equal(isAnswered(pick('short'), '   '), false);
  assert.equal(gradeExam([], []).percent, 0);
});

test('recording an exam stores history once, records only answered questions, and queues missed topics for revision', () => {
  const { topic, state } = fixtures();
  const items = topic.quiz.slice(0, 3).map((q) => ({ topicId: topic.id, q }));
  const graded = gradeExam(items, [items[0].q.type === 'tf' ? !items[0].q.answer : 0, undefined, undefined]);
  const entry = recordExam(state, graded, { durationSec: 41.6, limitSec: 270, timedOut: true }, day('2026-04-01'));
  assert.equal(state.exams.length, 1);
  assert.deepEqual([entry.total, entry.unanswered, entry.durationSec, entry.timedOut], [3, 2, 42, true]);
  assert.equal(Object.keys(state.items).filter((k) => k.includes(':q:')).length, 1, 'only the answered question is recorded');
  assert.equal(state.results.at(-1).mode, 'exam');
  if (!graded.perQuestion[0].correct) assert.ok(state.revisions[topic.id].reasons.includes('exam'));
  const b = revisionBuckets(state, day('2026-04-05'));
  assert.ok(b.overdue.length + b.today.length >= (graded.perQuestion[0].correct ? 0 : 1));
});

test('exam history is capped, and overriding a short answer lifts the stored score without exceeding the total', () => {
  const { topic, state } = fixtures();
  const items = [{ topicId: topic.id, q: topic.quiz.find((q) => q.type === 'short') }];
  for (let i = 0; i < 105; i++) recordExam(state, gradeExam(items, ['nope']), { durationSec: 5, limitSec: 90 }, day('2026-04-01'));
  assert.equal(state.exams.length, 100);
  const at = state.exams.at(-1).id;
  assert.equal(new Set(state.exams.map((e) => e.id)).size, 100, 'every entry has a unique id even with identical timestamps');
  assert.equal(state.exams.at(-1).correct, 0);
  assert.equal(overrideShortAnswer(state, at, topic.id, items[0].q.id), true);
  assert.deepEqual([state.exams.at(-1).correct, state.exams.at(-1).percent], [1, 100]);
  overrideShortAnswer(state, at, topic.id, items[0].q.id);
  assert.equal(state.exams.at(-1).correct, 1, 'cannot exceed the number of questions');
  assert.equal(overrideShortAnswer(state, 'missing', topic.id, 'x'), false);
  assert.ok(state.items[itemKey(topic.id, 'q', items[0].q.id)].ok <= state.items[itemKey(topic.id, 'q', items[0].q.id)].att);
});

test('countdown maths, clock formatting and exam statistics', () => {
  assert.equal(timeLeftSec(1000, 60, 1000), 60);
  assert.equal(timeLeftSec(1000, 60, 31000), 30);
  assert.equal(timeLeftSec(1000, 60, 999999), 0);
  assert.equal(fmtClock(605), '10:05');
  assert.equal(fmtClock(0), '0:00');
  assert.deepEqual(examStats([]), { count: 0, best: 0, average: 0, last: null });
  const s = examStats([{ percent: 50 }, { percent: 90 }, { percent: 70 }]);
  assert.deepEqual([s.count, s.best, s.average, s.last.percent], [3, 90, 70, 70]);
});

test('an in-progress exam survives a reload, but not past its deadline, corruption or a missing storage', () => {
  const st = fakeStorage();
  const snap = { keys: [{ topicId: 't', qid: 'q1' }], responses: [2], flagged: [0], startedAt: 1000000, limitSec: 600 };
  saveInProgress(st, snap);
  assert.deepEqual(loadInProgress(st, 1000000 + 100000), snap);
  assert.equal(loadInProgress(st, 1000000 + 601000), null, 'expired');
  st.setItem('learnings.exam.inprogress.v1', '{not json');
  assert.equal(loadInProgress(st, 1000000), null);
  st.setItem('learnings.exam.inprogress.v1', JSON.stringify({ keys: [], startedAt: 1, limitSec: 1 }));
  assert.equal(loadInProgress(st, 2), null);
  clearInProgress(st);
  assert.equal(st.getItem('learnings.exam.inprogress.v1'), null);
  assert.doesNotThrow(() => saveInProgress({ setItem() { throw new Error('quota'); } }, snap));
  assert.equal(loadInProgress({ getItem() { throw new Error('blocked'); } }, 1), null);
});

test('store: exams and the daily goal have defaults, survive normalisation, and old saves still load', () => {
  const s = defaultState();
  assert.deepEqual(s.exams, []);
  assert.equal(s.prefs.dailyGoal, 0);
  const old = normalizeState({ v: 1, prefs: { mode: 'explore' }, topics: {}, items: {} });
  assert.deepEqual(old.exams, []);
  assert.equal(old.prefs.dailyGoal, 0);
  const many = normalizeState({ v: 1, exams: Array.from({ length: 150 }, (_, i) => ({ at: String(i) })), topics: {}, items: {} });
  assert.equal(many.exams.length, 100);
  assert.equal(many.exams[0].at, '50');
});
