import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtures, day } from './helpers.mjs';
import { masteryScore, masteryLevel, canMarkMastered, topicStats } from '../web/js/engine/mastery.js';
import { completeTopic, recordQuiz, setFlag, markSectionSeen, recordExercise } from '../web/js/engine/recorder.js';
import { enqueue, completeRevision } from '../web/js/engine/srs.js';

test('reading a topic once never reaches mastered', () => {
  const { topic, state } = fixtures();
  for (const s of topic.sections) markSectionSeen(state, topic.id, s.id, day('2026-01-01'));
  completeTopic(state, topic.id, day('2026-01-01'));
  assert.notEqual(masteryLevel(state, topic), 'mastered');
  assert.ok(masteryScore(state, topic) <= 20);
});

test('mastered flag is refused without evidence, with reasons', () => {
  const { topic, state } = fixtures();
  completeTopic(state, topic.id);
  const r = setFlag(state, topic, 'mastered', true);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.length >= 1);
  assert.equal(state.topics[topic.id].flags.mastered, false);
});

test('mastered flag is accepted after completing the lesson and scoring well on enough questions', () => {
  const { topic, state } = fixtures();
  completeTopic(state, topic.id);
  for (const q of topic.quiz.slice(0, 6)) recordQuiz(state, topic.id, q.id, { correct: true, difficulty: q.difficulty }, day('2026-01-01'));
  assert.equal(canMarkMastered(state, topic).ok, true);
  assert.equal(setFlag(state, topic, 'mastered', true).ok, true);
  assert.equal(masteryLevel(state, topic), 'mastered');
});

test('a failed revision demotes a self-declared mastery', () => {
  const { topic, state } = fixtures();
  completeTopic(state, topic.id);
  for (const q of topic.quiz.slice(0, 6)) recordQuiz(state, topic.id, q.id, { correct: true }, day('2026-01-01'));
  setFlag(state, topic, 'mastered', true);
  enqueue(state, topic.id, 'marked', day('2026-01-01'));
  completeRevision(state, topic.id, 'again', day('2026-01-02'));
  assert.notEqual(masteryLevel(state, topic), 'mastered');
});

test('score rises with evidence and hint use counts as half credit', () => {
  const { topic, state } = fixtures();
  const q = topic.quiz[0];
  recordQuiz(state, topic.id, q.id, { correct: true, hintUsed: true });
  const st = topicStats(state, topic);
  assert.equal(st.quiz.accuracy, 0.5);
  const before = masteryScore(state, topic);
  recordExercise(state, topic.id, topic.exercises[0].id, true);
  assert.ok(masteryScore(state, topic) > before);
});
