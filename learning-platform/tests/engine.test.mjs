import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtures, catalog, day } from './helpers.mjs';
import { defaultState } from '../web/js/core/store.js';
import { mulberry32 } from '../web/js/core/util.js';
import { recordQuiz, recordExercise, recordInterview, recordCard, setFlag, completeTopic, visitTopic } from '../web/js/engine/recorder.js';
import { recommend, targetDifficulty, weakTopics, unmetPrereqs, knowledgeGaps, suggestExercises } from '../web/js/engine/adaptive.js';
import { gradeQuestion, buildPracticeSession, summarizeAnswers, scoreInterviewAnswer, buildInterviewSession, buildDeck, topicCards, buildRevisionSession, finalRevisionGrade } from '../web/js/engine/sessions.js';
import { revisionBuckets } from '../web/js/engine/srs.js';

const rng = () => mulberry32(42);

test('a wrong quiz answer queues the topic; a correct one does not', () => {
  const { topic, state } = fixtures();
  recordQuiz(state, topic.id, topic.quiz[0].id, { correct: true }, day('2026-01-01'));
  assert.equal(state.revisions[topic.id], undefined);
  recordQuiz(state, topic.id, topic.quiz[1].id, { correct: false }, day('2026-01-01'));
  assert.equal(state.revisions[topic.id].active, true);
  assert.ok(state.revisions[topic.id].reasons.includes('quiz'));
});

test('failed exercise and missed interview question queue the topic with their reasons', () => {
  const { topic, state } = fixtures();
  recordExercise(state, topic.id, topic.exercises[0].id, false, day('2026-01-01'));
  recordInterview(state, topic.id, topic.interview[0].id, 'bad', day('2026-01-01'));
  assert.deepEqual(state.revisions[topic.id].reasons.sort(), ['exercise', 'interview']);
});

test('marking revision/difficult queues; unmarking both dismisses a mark-only entry', () => {
  const { topic, state } = fixtures();
  assert.equal(setFlag(state, topic, 'revision', true, day('2026-01-01')).ok, true);
  assert.equal(state.revisions[topic.id].active, true);
  setFlag(state, topic, 'revision', false, day('2026-01-01'));
  assert.equal(state.revisions[topic.id].active, false);
  assert.equal(setFlag(state, topic, 'nonsense', true).ok, false);
});

test('flashcard ratings drive the Leitner box and hard cards queue the topic', () => {
  const { topic, state } = fixtures();
  const k = `${topic.id}:f:f-f1`;
  recordCard(state, k, topic.id, 'easy', day('2026-01-01'));
  assert.equal(state.items[k].box, 1);
  assert.equal(state.items[k].due, '2026-01-02');
  recordCard(state, k, topic.id, 'easy', day('2026-01-02'));
  assert.equal(state.items[k].due, '2026-01-05');
  recordCard(state, k, topic.id, 'hard', day('2026-01-05'));
  assert.equal(state.items[k].box, 0);
  assert.equal(state.items[k].due, '2026-01-05');
  assert.equal(state.revisions[topic.id].active, true);
});

test('difficulty adapts up on strong results and down on weak ones, within 1..3', () => {
  const { topic, meta, state } = fixtures();
  const m = meta[topic.id];
  const base = targetDifficulty(state, m);
  for (let i = 0; i < 6; i++) recordQuiz(state, topic.id, `x${i}`, { correct: true, difficulty: base });
  assert.ok(targetDifficulty(state, m) >= base);
  assert.ok(targetDifficulty(state, m) <= 3);
  const s2 = defaultState();
  for (let i = 0; i < 6; i++) recordQuiz(s2, topic.id, `y${i}`, { correct: false, difficulty: 2 });
  assert.ok(targetDifficulty(s2, m) < 2);
});

test('weak topics need evidence; one miss is not enough', () => {
  const { topic, topicsById, state } = fixtures();
  recordQuiz(state, topic.id, topic.quiz[0].id, { correct: false });
  assert.equal(weakTopics(state, topicsById).length, 0);
  for (const q of topic.quiz.slice(1, 5)) recordQuiz(state, topic.id, q.id, { correct: false });
  assert.equal(weakTopics(state, topicsById)[0].topicId, topic.id);
});

test('recommendations put overdue revisions first and suggest an unmet prerequisite for weak topics', () => {
  const meta = Object.fromEntries(catalog.topics.map((t) => [t.id, { ...t, sections: [{ id: 's' }], quiz: [], interview: [], exercises: [], flashcards: [], mistakes: [] }]));
  const state = defaultState();
  state.prefs.mode = 'explore';
  const t = 'k8s-workloads-services';
  state.topics[t] = { status: 'in-progress', seen: [], flags: { difficult: true }, recent: [], lastAt: '2026-01-01T00:00:00Z' };
  state.revisions['linux-for-cloud'] = { active: true, stage: 0, due: '2026-01-01', reasons: ['marked'], history: [] };
  const recs = recommend(state, catalog, meta, day('2026-01-05'));
  assert.equal(recs[0].action, 'revise');
  assert.equal(recs[0].topicId, 'linux-for-cloud');
  assert.ok(recs.some((r) => r.action === 'prereq' && r.topicId === 'k8s-architecture'));
  assert.deepEqual(unmetPrereqs(state, meta[t]), ['k8s-architecture']);
  assert.ok(knowledgeGaps(state, meta, day('2026-01-05')).some((g) => g.topicId === t));
});

test('guided mode recommends the next topic on the chosen path', () => {
  const meta = Object.fromEntries(catalog.topics.map((t) => [t.id, { ...t, sections: [{ id: 's' }], quiz: [], interview: [], exercises: [], flashcards: [], mistakes: [] }]));
  const state = defaultState();
  state.prefs.pathId = 'coding-interview';
  const recs = recommend(state, catalog, meta, day('2026-01-05'));
  assert.equal(recs[0].topicId, 'python-for-interviews');
});

test('grading covers every question type', () => {
  const { topic } = fixtures();
  const by = (t) => topic.quiz.find((q) => q.type === t);
  const mcq = by('mcq');
  assert.equal(gradeQuestion(mcq, mcq.answer).correct, true);
  assert.equal(gradeQuestion(mcq, (mcq.answer + 1) % mcq.options.length).correct, false);
  const tf = by('tf');
  assert.equal(gradeQuestion(tf, tf.answer).correct, true);
  assert.equal(gradeQuestion(tf, !tf.answer).correct, false);
  const multi = by('multi');
  assert.equal(gradeQuestion(multi, [...multi.answer].reverse()).correct, true);
  assert.equal(gradeQuestion(multi, [multi.answer[0]]).correct, false);
  const short = by('short');
  assert.equal(gradeQuestion(short, '  lo + (hi - lo) // 2 ').correct, true);
  assert.equal(gradeQuestion(short, '').correct, false);
});

test('practice sessions honour scope, type filters, count and never repeat a question', () => {
  const { topic, topicsById, state } = fixtures();
  const s = buildPracticeSession(state, topicsById, { scope: 'topics', topicIds: [topic.id], count: 6, types: ['mcq', 'tf'], difficulty: 'any' }, mulberry32(1));
  assert.equal(s.questions.length, 6);
  assert.ok(s.questions.every((x) => ['mcq', 'tf'].includes(x.q.type)));
  assert.equal(new Set(s.questions.map((x) => x.key)).size, 6);
  const weak = buildPracticeSession(state, topicsById, { scope: 'weak', count: 5 }, mulberry32(1));
  assert.equal(weak.questions.length, 0);
});

test('practice favours previously missed questions', () => {
  const { topic, topicsById, state } = fixtures();
  const missed = topic.quiz[2];
  for (let i = 0; i < 2; i++) recordQuiz(state, topic.id, missed.id, { correct: false });
  let hits = 0;
  for (let seed = 0; seed < 60; seed++) {
    const s = buildPracticeSession(state, topicsById, { scope: 'topics', topicIds: [topic.id], count: 3, difficulty: 'any' }, mulberry32(seed));
    if (s.questions.some((x) => x.q.id === missed.id)) hits++;
  }
  assert.ok(hits >= 28, `missed question picked in ${hits}/60 sessions (chance alone is ~18)`);
});

test('summaries compute weighted score and group results', () => {
  const { topic } = fixtures();
  const a = [{ topicId: topic.id, q: topic.quiz[0], correct: true }, { topicId: topic.id, q: topic.quiz[1], correct: true, hintUsed: true }, { topicId: topic.id, q: topic.quiz[2], correct: false }];
  const s = summarizeAnswers(a);
  assert.equal(s.score, 1.5);
  assert.equal(s.percent, 50);
  assert.equal(s.missed.length, 1);
});

test('interview scoring thresholds and missed-only sessions', () => {
  assert.equal(scoreInterviewAnswer(3, 4), 'good');
  assert.equal(scoreInterviewAnswer(2, 4), 'partial');
  assert.equal(scoreInterviewAnswer(1, 4), 'bad');
  const { topic, topicsById, state } = fixtures();
  assert.equal(buildInterviewSession(state, topicsById, { scope: 'missed', count: 5 }).questions.length, 0);
  recordInterview(state, topic.id, topic.interview[1].id, 'partial');
  const s = buildInterviewSession(state, topicsById, { scope: 'missed', count: 5 });
  assert.deepEqual(s.questions.map((x) => x.q.id), [topic.interview[1].id]);
  assert.ok(buildInterviewSession(state, topicsById, { scope: 'level', level: 3, count: 10 }).questions.every((x) => x.q.level === 3));
});

test('flashcard decks derive cards from mistakes and interview questions and put due cards first', () => {
  const { topic, topicsById, state } = fixtures();
  const cards = topicCards(topic);
  assert.equal(cards.length, topic.flashcards.length + topic.mistakes.length + topic.interview.length);
  assert.ok(cards.some((c) => c.kind === 'mistake') && cards.some((c) => c.kind === 'interview'));
  recordCard(state, cards[0].key, topic.id, 'easy', day('2026-01-01'));
  const deck = buildDeck(state, topicsById, { scope: 'topics', topicIds: [topic.id], limit: 50 }, mulberry32(3), day('2026-01-01'));
  assert.equal(deck.cards.at(-1).key, cards[0].key); // not due yet, so it sorts last
  const hard = buildDeck(state, topicsById, { scope: 'difficult' }, mulberry32(3), day('2026-01-01'));
  assert.equal(hard.cards.length, 0);
});

test('revision sessions include recap, missed questions first, and respect length preference', () => {
  const { topic, meta, state } = fixtures();
  recordQuiz(state, topic.id, topic.quiz[3].id, { correct: false });
  state.prefs.revisionLength = 'quick';
  const q = buildRevisionSession(state, topic, meta[topic.id], mulberry32(5), day('2026-01-01'));
  assert.equal(q.steps[0].type, 'recap');
  const types = q.steps.map((s) => s.type);
  assert.ok(types.indexOf('wrong') < types.indexOf('quiz'));
  assert.equal(q.steps.find((s) => s.type === 'wrong').questions[0].id, topic.quiz[3].id);
  assert.ok(q.steps.find((s) => s.type === 'quiz').questions.length <= 3);
  state.prefs.revisionLength = 'deep';
  const d = buildRevisionSession(state, topic, meta[topic.id], mulberry32(5), day('2026-01-01'));
  assert.ok(d.steps.find((s) => s.type === 'quiz').questions.length > 3);
});

test('a weak in-session quiz overrides an optimistic self-grade', () => {
  assert.equal(finalRevisionGrade('good', 0.4), 'again');
  assert.equal(finalRevisionGrade('good', 0.6), 'hard');
  assert.equal(finalRevisionGrade('good', 0.9), 'good');
  assert.equal(finalRevisionGrade('good', null), 'good');
  assert.equal(finalRevisionGrade('hard', 0.9), 'hard');
});

test('suggested exercises are unsolved and near the target difficulty', () => {
  const { topic, meta, state } = fixtures();
  recordExercise(state, topic.id, topic.exercises[0].id, true);
  const s = suggestExercises(state, topic, meta[topic.id], 2);
  assert.ok(s.every((x) => x.id !== topic.exercises[0].id));
  completeTopic(state, topic.id); visitTopic(state, topic.id);
  assert.equal(revisionBuckets(state, day('2026-01-01')).today.length, 0);
});
