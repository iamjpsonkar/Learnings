// Timed exam mode: a fair sample of questions, answered without feedback under a countdown, graded together at the end.
// Pure logic (injectable clock and rng); the UI lives in views/exam.js. Exams DO feed the revision queue (they are a test),
// but only for questions that were actually answered, so running out of time does not mark untouched material as failed.
import { buildPracticeSession, gradeQuestion } from './sessions.js';
import { recordQuiz, recordSessionResult, touchActivity } from './recorder.js';
import { itemKey } from './mastery.js';

export const EXAM_SIZES = [10, 20, 30, 40];
export const SECONDS_PER_QUESTION = 90;
const STORAGE_KEY = 'learnings.exam.inprogress.v1';

export const defaultLimitSec = (count) => count * SECONDS_PER_QUESTION;

export function buildExam(state, topicsById, cfg, rng = Math.random, now = new Date()) {
  const session = buildPracticeSession(state, topicsById, { ...cfg, exam: true, difficulty: cfg.difficulty ?? 'any' }, rng, now);
  return { items: session.questions, limitSec: cfg.limitSec || defaultLimitSec(session.questions.length), topics: session.topics };
}

/** A response is "answered" if the learner chose or typed something. */
export function isAnswered(q, response) {
  if (response === null || response === undefined) return false;
  if (q.type === 'multi') return Array.isArray(response) && response.length > 0;
  if (q.type === 'short') return String(response).trim().length > 0;
  return true;
}

/**
 * items: [{topicId, q}], responses: array aligned with items (null = unanswered).
 * Returns per-question results plus totals. Unanswered questions count as wrong in the score.
 */
export function gradeExam(items, responses) {
  const perQuestion = items.map((it, i) => {
    const response = responses[i] === undefined ? null : responses[i];
    const answered = isAnswered(it.q, response);
    return { topicId: it.topicId, q: it.q, response: answered ? response : null, answered, correct: answered ? gradeQuestion(it.q, response).correct : false };
  });
  const perTopic = {};
  for (const r of perQuestion) {
    const t = (perTopic[r.topicId] = perTopic[r.topicId] || { total: 0, correct: 0 });
    t.total++;
    if (r.correct) t.correct++;
  }
  const correct = perQuestion.filter((r) => r.correct).length;
  const unanswered = perQuestion.filter((r) => !r.answered).length;
  return { perQuestion, perTopic, total: items.length, correct, unanswered, percent: items.length ? Math.round((correct / items.length) * 100) : 0 };
}

/** Persist the result once, at submit: exam history entry, per-question stats and revision signals for answered questions. */
export function recordExam(state, graded, { durationSec, limitSec, timedOut }, now = new Date()) {
  for (const r of graded.perQuestion) {
    if (r.answered) recordQuiz(state, r.topicId, r.q.id, { correct: r.correct, hintUsed: false, difficulty: r.q.difficulty, source: 'exam' }, now);
  }
  const entry = { id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, at: now.toISOString(), total: graded.total, correct: graded.correct, unanswered: graded.unanswered, percent: graded.percent, durationSec: Math.round(durationSec), limitSec, timedOut: !!timedOut, perTopic: graded.perTopic };
  state.exams.push(entry);
  if (state.exams.length > 100) state.exams.splice(0, state.exams.length - 100);
  recordSessionResult(state, { mode: 'exam', total: graded.total, correct: graded.correct, topics: Object.keys(graded.perTopic) }, now);
  touchActivity(state, now, 1);
  return entry;
}

/** Learner disagrees with the keyword grading of a short answer: count it as correct and update the stored entry (found by its id). */
export function overrideShortAnswer(state, entryId, topicId, qid, nowCorrect = true) {
  const e = state.exams.find((x) => x.id === entryId);
  if (!e) return false;
  const it = state.items[itemKey(topicId, 'q', qid)];
  if (nowCorrect) {
    e.correct = Math.min(e.total, e.correct + 1);
    if (e.perTopic[topicId]) e.perTopic[topicId].correct = Math.min(e.perTopic[topicId].total, e.perTopic[topicId].correct + 1);
    if (it) { it.ok = Math.min(it.att, it.ok + 1); it.wrong = Math.max(0, it.wrong - 1); it.last = 'ok'; }
  }
  e.percent = Math.round((e.correct / e.total) * 100);
  return true;
}

export const timeLeftSec = (startedAtMs, limitSec, nowMs) => Math.max(0, Math.ceil(limitSec - (nowMs - startedAtMs) / 1000));
export const fmtClock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function examStats(exams) {
  if (!exams.length) return { count: 0, best: 0, average: 0, last: null };
  const pcts = exams.map((e) => e.percent);
  return { count: exams.length, best: Math.max(...pcts), average: Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length), last: exams[exams.length - 1] };
}

// ---- in-progress exam survives a reload (sessionStorage: this tab only). Holds only question ids, answers and times. ----
export function saveInProgress(storage, snap) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(snap)); } catch { /* quota or blocked: the exam still works, it just cannot resume */ }
}
export function clearInProgress(storage) {
  try { storage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}
/** Returns the snapshot, or null if absent, corrupt, or already out of time. */
export function loadInProgress(storage, nowMs) {
  try {
    const snap = JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
    if (!snap || !Array.isArray(snap.keys) || !snap.keys.length || !Number.isFinite(snap.startedAt) || !Number.isFinite(snap.limitSec)) return null;
    if (timeLeftSec(snap.startedAt, snap.limitSec, nowMs) <= 0) return null;
    return snap;
  } catch { return null; }
}
