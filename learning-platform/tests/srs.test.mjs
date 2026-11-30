import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../web/js/core/store.js';
import { enqueue, completeRevision, postpone, revisionBuckets, INTERVALS, isDue, dismiss } from '../web/js/engine/srs.js';
import { day } from './helpers.mjs';

const T = 'topic-a';

test('new queue entry is first due one day later', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  assert.equal(s.revisions[T].due, '2026-01-02');
  assert.equal(s.revisions[T].stage, 0);
});

test('good revisions follow 1, 3, 7, 14, 30 day spacing then graduate', () => {
  const s = defaultState();
  let d = '2026-01-01';
  enqueue(s, T, 'marked', day(d));
  const seen = [];
  for (let i = 0; i < 5; i++) {
    d = s.revisions[T].due;
    completeRevision(s, T, 'good', day(d));
    seen.push(s.revisions[T].due);
  }
  assert.deepEqual(INTERVALS, [1, 3, 7, 14, 30]);
  assert.equal(seen[0], '2026-01-05'); // revision on Jan 2, next +3
  assert.equal(seen[1], '2026-01-12'); // +7
  assert.equal(seen[2], '2026-01-26'); // +14
  assert.equal(seen[3], '2026-02-25'); // +30
  assert.equal(seen[4], null); // graduated
  assert.equal(s.revisions[T].active, false);
  assert.equal(s.revisions[T].stage, 5);
});

test('practising early with a good result does not advance the schedule', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  const r = completeRevision(s, T, 'good', day('2026-01-01', 15));
  assert.equal(r.advanced, false);
  assert.equal(s.revisions[T].stage, 0);
  assert.equal(s.revisions[T].due, '2026-01-02');
  assert.equal(s.revisions[T].history.at(-1).r, 'early-good');
});

test('again drops two stages and resets to tomorrow; hard keeps the stage', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  for (let i = 0; i < 3; i++) completeRevision(s, T, 'good', day(s.revisions[T].due));
  assert.equal(s.revisions[T].stage, 3);
  const due = s.revisions[T].due;
  completeRevision(s, T, 'hard', day(due));
  assert.equal(s.revisions[T].stage, 3);
  completeRevision(s, T, 'again', day(s.revisions[T].due));
  assert.equal(s.revisions[T].stage, 1);
});

test('again clears a mastered flag', () => {
  const s = defaultState();
  s.topics[T] = { status: 'completed', seen: [], flags: { mastered: true } };
  enqueue(s, T, 'marked', day('2026-01-01'));
  completeRevision(s, T, 'again', day('2026-01-02'));
  assert.equal(s.topics[T].flags.mastered, false);
});

test('failure on an active topic pulls due to tomorrow and regresses at most once per day', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  for (let i = 0; i < 2; i++) completeRevision(s, T, 'good', day(s.revisions[T].due));
  const stage = s.revisions[T].stage;
  const now = day('2026-01-05');
  enqueue(s, T, 'quiz', now);
  enqueue(s, T, 'quiz', now);
  enqueue(s, T, 'practice', now);
  assert.equal(s.revisions[T].stage, stage - 1);
  assert.equal(s.revisions[T].due, '2026-01-06');
  assert.ok(s.revisions[T].reasons.includes('quiz'));
});

test('marking never regresses progress', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  completeRevision(s, T, 'good', day('2026-01-02'));
  enqueue(s, T, 'difficult', day('2026-01-03'));
  assert.equal(s.revisions[T].stage, 1);
});

test('a graduated topic that fails again relapses to stage 2', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  for (let i = 0; i < 5; i++) completeRevision(s, T, 'good', day(s.revisions[T].due));
  enqueue(s, T, 'quiz', day('2026-06-01'));
  assert.equal(s.revisions[T].active, true);
  assert.equal(s.revisions[T].stage, 2);
});

test('postpone moves the due date, is recorded, and keeps the stage', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  postpone(s, T, 2, day('2026-01-02'));
  assert.equal(s.revisions[T].due, '2026-01-04');
  assert.equal(s.revisions[T].postponed, 1);
  assert.equal(s.revisions[T].stage, 0);
});

test('buckets split overdue, today and upcoming', () => {
  const s = defaultState();
  enqueue(s, 'a', 'marked', day('2026-01-01'));
  enqueue(s, 'b', 'marked', day('2026-01-09'));
  enqueue(s, 'c', 'marked', day('2026-01-10'));
  const b = revisionBuckets(s, day('2026-01-10'));
  assert.deepEqual(b.overdue.map((r) => r.topicId), ['a']);
  assert.deepEqual(b.today.map((r) => r.topicId), ['b']);
  assert.deepEqual(b.upcoming.map((r) => r.topicId), ['c']);
  assert.equal(isDue(s.revisions.b, day('2026-01-10')), true);
});

test('dismiss removes from the queue; bad grade is rejected', () => {
  const s = defaultState();
  enqueue(s, T, 'marked', day('2026-01-01'));
  assert.equal(dismiss(s, T, day('2026-01-01')), true);
  assert.equal(revisionBuckets(s, day('2026-01-05')).overdue.length, 0);
  assert.throws(() => completeRevision(s, T, 'perfect', day('2026-01-01')));
});

test('manual revision of an unqueued topic queues it only when it went badly', () => {
  const s = defaultState();
  completeRevision(s, T, 'good', day('2026-01-01'));
  assert.equal(s.revisions[T].active, false);
  completeRevision(s, T, 'again', day('2026-01-02'));
  assert.equal(s.revisions[T].active, true);
});
