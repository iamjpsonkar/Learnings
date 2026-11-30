// Turns learner actions into progress state. Every learning action funnels through here so that activity,
// per-item stats, adaptive-difficulty history and the revision queue stay consistent.
import { ymd, clamp, addDays } from '../core/util.js';
import { enqueue, dismiss } from './srs.js';
import { itemKey, canMarkMastered } from './mastery.js';
import { log } from '../core/log.js';

export const CARD_INTERVALS = [0, 1, 3, 7, 14, 30]; // days until a flashcard is due again, by Leitner box
const RECENT_MAX = 12;

export function touchActivity(state, now = new Date(), n = 1) {
  const d = ymd(now);
  state.activity[d] = (state.activity[d] || 0) + n;
}

export function topicEntry(state, topicId, now = new Date()) {
  let t = state.topics[topicId];
  if (!t) {
    t = state.topics[topicId] = { status: 'new', seen: [], flags: { revision: false, difficult: false, mastered: false, bookmarked: false }, firstAt: now.toISOString(), lastAt: now.toISOString(), recent: [] };
  }
  if (!t.flags) t.flags = { revision: false, difficult: false, mastered: false, bookmarked: false };
  if (!t.seen) t.seen = [];
  if (!t.recent) t.recent = [];
  return t;
}

function itemEntry(state, key, kind) {
  if (!state.items[key]) state.items[key] = { k: kind, att: 0, ok: 0, wrong: 0, last: null, lastAt: null, hint: 0, box: 0, due: null, rating: null, done: false };
  return state.items[key];
}

/** Opening a topic starts it; reaching sections marks progress. */
export function visitTopic(state, topicId, now = new Date()) {
  const t = topicEntry(state, topicId, now);
  t.lastAt = now.toISOString();
  if (t.status === 'new') t.status = 'in-progress';
  return t;
}

export function markSectionSeen(state, topicId, sectionId, now = new Date()) {
  const t = visitTopic(state, topicId, now);
  if (!t.seen.includes(sectionId)) { t.seen.push(sectionId); touchActivity(state, now); }
  return t;
}

export function completeTopic(state, topicId, now = new Date()) {
  const t = visitTopic(state, topicId, now);
  if (t.status !== 'completed') {
    t.status = 'completed';
    t.completedAt = now.toISOString();
    touchActivity(state, now);
    log.info('topic.completed', { topic: topicId });
  }
  return t;
}

export function reopenTopic(state, topicId, now = new Date()) {
  const t = topicEntry(state, topicId, now);
  t.status = t.seen.length ? 'in-progress' : 'new';
  delete t.completedAt;
  return t;
}

/**
 * Record a quiz/practice/revision answer.
 * result: { correct: boolean, hintUsed?: boolean, difficulty?: 1|2|3, source?: 'quiz'|'practice'|'revision' }
 * A correct answer that needed a hint counts as half credit and is remembered as "recent" at 0.5.
 */
export function recordQuiz(state, topicId, qid, result, now = new Date()) {
  const key = itemKey(topicId, 'q', qid);
  const it = itemEntry(state, key, 'quiz');
  const credit = result.correct ? (result.hintUsed ? 0.5 : 1) : 0;
  it.att += 1;
  it.ok += credit;
  if (!result.correct) it.wrong += 1;
  if (result.hintUsed) it.hint += 1;
  it.last = result.correct ? (result.hintUsed ? 'hint' : 'ok') : 'bad';
  it.lastAt = now.toISOString();
  const t = topicEntry(state, topicId, now);
  t.recent.push({ d: result.difficulty || 2, r: credit });
  if (t.recent.length > RECENT_MAX) t.recent.splice(0, t.recent.length - RECENT_MAX);
  touchActivity(state, now);
  if (!result.correct) enqueue(state, topicId, result.source === 'practice' ? 'practice' : result.source === 'exam' ? 'exam' : 'quiz', now);
  log.debug('record.quiz', { topic: topicId, q: qid, correct: !!result.correct, hint: !!result.hintUsed, src: result.source || 'quiz' });
  return it;
}

export function recordExercise(state, topicId, exId, solved, now = new Date()) {
  const key = itemKey(topicId, 'e', exId);
  const it = itemEntry(state, key, 'exercise');
  it.att += 1;
  it.last = solved ? 'ok' : 'bad';
  it.lastAt = now.toISOString();
  it.done = !!solved;
  if (solved) it.ok += 1; else it.wrong += 1;
  touchActivity(state, now);
  if (!solved) enqueue(state, topicId, 'exercise', now);
  log.debug('record.exercise', { topic: topicId, ex: exId, solved: !!solved });
  return it;
}

/** result: 'good' | 'partial' | 'bad'. Partial counts as half credit. */
export function recordInterview(state, topicId, iid, result, now = new Date()) {
  const key = itemKey(topicId, 'i', iid);
  const it = itemEntry(state, key, 'interview');
  it.att += 1;
  it.ok += result === 'good' ? 1 : result === 'partial' ? 0.5 : 0;
  if (result === 'bad') it.wrong += 1;
  it.last = result;
  it.lastAt = now.toISOString();
  touchActivity(state, now);
  if (result === 'bad') enqueue(state, topicId, 'interview', now);
  log.debug('record.interview', { topic: topicId, q: iid, result });
  return it;
}

/** rating: 'easy' | 'medium' | 'hard'. Hard cards stay due today and queue the topic for revision. */
export function recordCard(state, key, topicId, rating, now = new Date()) {
  const it = itemEntry(state, key, 'flashcard');
  it.att += 1;
  it.rating = rating;
  it.lastAt = now.toISOString();
  if (rating === 'easy') it.box = Math.min(CARD_INTERVALS.length - 1, it.box + 1);
  else if (rating === 'hard') it.box = 0;
  else it.box = Math.max(1, it.box);
  it.due = addDays(ymd(now), CARD_INTERVALS[it.box]);
  it.last = rating === 'hard' ? 'bad' : 'ok';
  touchActivity(state, now);
  if (rating === 'hard') enqueue(state, topicId, 'flashcard', now);
  log.debug('record.card', { key, rating, box: it.box, due: it.due });
  return it;
}

/**
 * Set or clear a learner flag on a topic. Returns { ok, reasons? }.
 * 'revision' and 'difficult' queue the topic; clearing 'revision' leaves any already-earned schedule alone
 * unless the topic is also not difficult, in which case it is dismissed from the queue.
 * 'mastered' is gated by evidence (see canMarkMastered).
 */
export function setFlag(state, topic, flag, value, now = new Date()) {
  const t = topicEntry(state, topic.id, now);
  if (!(flag in t.flags)) return { ok: false, reasons: [`Unknown flag ${flag}`] };
  if (flag === 'mastered' && value) {
    const gate = canMarkMastered(state, topic);
    if (!gate.ok) return { ok: false, reasons: gate.reasons };
  }
  t.flags[flag] = !!value;
  touchActivity(state, now);
  if (value && (flag === 'revision' || flag === 'difficult')) enqueue(state, topic.id, flag === 'revision' ? 'marked' : 'difficult', now);
  if (!value && (flag === 'revision' || flag === 'difficult') && !t.flags.revision && !t.flags.difficult) {
    const e = state.revisions[topic.id];
    if (e && e.active && e.reasons.every((r) => r === 'marked' || r === 'difficult')) dismiss(state, topic.id, now);
  }
  if (flag === 'mastered' && value) t.flags.difficult = false;
  log.info('topic.flag', { topic: topic.id, flag, value: !!value });
  return { ok: true };
}

export function saveNote(state, key, text) {
  if (text) state.notes[key] = String(text).slice(0, 20000);
  else delete state.notes[key];
}

export function recordSessionResult(state, summary, now = new Date()) {
  state.results.push({ at: now.toISOString(), ...summary });
  if (state.results.length > 200) state.results.splice(0, state.results.length - 200);
}

export const clampDifficulty = (n) => clamp(Math.round(n), 1, 3);

/** mark: 'mastered' | 'revisit' | null. Learner-set label on an interview item. */
export function setInterviewMark(state, topicId, iid, mark, now = new Date()) {
  const key = itemKey(topicId, 'i', iid);
  const it = itemEntry(state, key, 'interview');
  it.mark = mark;
  touchActivity(state, now);
  if (mark === 'revisit') enqueue(state, topicId, 'interview', now);
  return it;
}

export function saveChecks(state, key, checks) {
  const it = itemEntry(state, key, 'exercise');
  it.checks = checks.slice();
  return it;
}
