// Spaced-revision scheduler for topics. Pure functions over the progress state (they mutate the state they are given,
// so callers wrap them in store.update()). `now` is always injectable for deterministic tests.
//
// Model
//   stage  = number of successful spaced revisions completed (0..5).
//   INTERVALS[stage] = days until the next revision once `stage` revisions are done.
//   A topic enters the queue at stage 0 and is first due 1 day later; after revision #1 the next is 3 days away,
//   then 7, 14 and 30. Completing revision #5 "graduates" the topic (it leaves the queue).
//
//   good  -> stage + 1 (only when the revision was actually due; early practice never advances the schedule)
//   hard  -> same stage, retry after half the current interval (min 1 day)
//   again -> back two stages (min 0), retry tomorrow, and any "mastered" flag is cleared
import { addDays, daysBetween, ymd } from '../core/util.js';
import { log } from '../core/log.js';

export const INTERVALS = [1, 3, 7, 14, 30];
export const GRADUATE_STAGE = INTERVALS.length; // 5
export const FAILURE_REASONS = new Set(['quiz', 'exercise', 'interview', 'practice', 'exam', 'flashcard']);

function stamp(now) {
  return now.toISOString();
}

function entryFor(state, topicId) {
  if (!state.revisions[topicId]) {
    state.revisions[topicId] = { active: false, stage: 0, due: null, reasons: [], since: null, history: [], postponed: 0 };
  }
  return state.revisions[topicId];
}

function pushHistory(entry, rec) {
  entry.history.push(rec);
  if (entry.history.length > 60) entry.history.splice(0, entry.history.length - 60);
}

/**
 * Add a topic to the revision queue (idempotent) and remember why.
 * Failure reasons (wrong answers etc.) pull an already-queued topic back one stage at most once per day;
 * explicit learner marks ('marked', 'difficult', 'manual') never regress progress.
 */
export function enqueue(state, topicId, reason, now = new Date()) {
  const today = ymd(now);
  const e = entryFor(state, topicId);
  const failure = FAILURE_REASONS.has(reason);
  if (!e.active) {
    const relapse = e.stage >= GRADUATE_STAGE;
    e.active = true;
    e.stage = relapse ? 2 : 0;
    e.due = addDays(today, 1);
    e.since = today;
    e.reasons = [reason];
    e.postponed = 0;
    pushHistory(e, { at: stamp(now), r: relapse ? 'relapse' : 'enqueued', reason, from: relapse ? GRADUATE_STAGE : 0, to: e.stage, due: e.due });
    log.info('srs.enqueued', { topic: topicId, reason, stage: e.stage, due: e.due });
    return e;
  }
  if (!e.reasons.includes(reason)) e.reasons.push(reason);
  if (failure) {
    if (e.stage > 0 && e.lastRegressOn !== today) {
      pushHistory(e, { at: stamp(now), r: 'regress', reason, from: e.stage, to: e.stage - 1, due: e.due });
      e.stage -= 1;
      e.lastRegressOn = today;
    }
    const tomorrow = addDays(today, 1);
    if (daysBetween(tomorrow, e.due) > 0) e.due = tomorrow;
    log.debug('srs.failure_signal', { topic: topicId, reason, stage: e.stage, due: e.due });
  }
  return e;
}

/** Remove a topic from the queue without recording a revision (learner decides it no longer needs it). */
export function dismiss(state, topicId, now = new Date()) {
  const e = state.revisions[topicId];
  if (!e || !e.active) return false;
  e.active = false;
  e.due = null;
  pushHistory(e, { at: stamp(now), r: 'dismissed', from: e.stage, to: e.stage });
  log.info('srs.dismissed', { topic: topicId });
  return true;
}

export function isDue(entry, now = new Date()) {
  return !!(entry && entry.active && entry.due && daysBetween(ymd(now), entry.due) <= 0);
}

/**
 * Record the outcome of a revision session. If the topic was due, the schedule moves; if it was practised early,
 * only history is recorded (so cramming cannot fast-forward the spacing).
 * @param grade 'again' | 'hard' | 'good'
 */
export function completeRevision(state, topicId, grade, now = new Date()) {
  if (!['again', 'hard', 'good'].includes(grade)) throw new Error(`bad grade: ${grade}`);
  const today = ymd(now);
  const e = entryFor(state, topicId);
  const due = isDue(e, now);
  const from = e.stage;

  if (!e.active) {
    // Revised a topic that is not queued: log it, and queue it if the learner struggled.
    pushHistory(e, { at: stamp(now), r: `manual-${grade}`, from, to: from });
    if (grade !== 'good') enqueue(state, topicId, 'manual', now);
    if (grade === 'again') clearMastered(state, topicId);
    return { advanced: false, entry: e };
  }

  if (!due && grade === 'good') {
    pushHistory(e, { at: stamp(now), r: 'early-good', from, to: from, due: e.due });
    log.debug('srs.early_revision', { topic: topicId, due: e.due });
    return { advanced: false, entry: e };
  }

  if (grade === 'good') {
    const to = from + 1;
    e.stage = to;
    if (to >= GRADUATE_STAGE) {
      e.active = false;
      e.due = null;
      e.graduatedAt = today;
      pushHistory(e, { at: stamp(now), r: 'graduated', from, to });
    } else {
      e.due = addDays(today, INTERVALS[to]);
      pushHistory(e, { at: stamp(now), r: 'good', from, to, due: e.due });
    }
  } else if (grade === 'hard') {
    const wait = Math.max(1, Math.ceil(INTERVALS[Math.min(from, INTERVALS.length - 1)] / 2));
    e.due = addDays(today, wait);
    pushHistory(e, { at: stamp(now), r: 'hard', from, to: from, due: e.due });
  } else {
    e.stage = Math.max(0, from - 2);
    e.due = addDays(today, 1);
    pushHistory(e, { at: stamp(now), r: 'again', from, to: e.stage, due: e.due });
    clearMastered(state, topicId);
  }
  log.info('srs.revision_completed', { topic: topicId, grade, from, to: e.stage, due: e.due, active: e.active });
  return { advanced: e.stage !== from, entry: e };
}

function clearMastered(state, topicId) {
  const t = state.topics[topicId];
  if (t && t.flags && t.flags.mastered) {
    t.flags.mastered = false;
    log.info('srs.mastered_cleared', { topic: topicId });
  }
}

/** Push the due date back (default 1 day). The postponement is recorded; it never changes the stage. */
export function postpone(state, topicId, days = 1, now = new Date()) {
  const e = state.revisions[topicId];
  if (!e || !e.active) return false;
  const today = ymd(now);
  const base = daysBetween(today, e.due) > 0 ? e.due : today;
  e.due = addDays(base, Math.max(1, days));
  e.postponed = (e.postponed || 0) + 1;
  pushHistory(e, { at: stamp(now), r: 'postponed', from: e.stage, to: e.stage, due: e.due });
  log.info('srs.postponed', { topic: topicId, days, due: e.due, count: e.postponed });
  return true;
}

/**
 * Bucket the active queue relative to today.
 * Returns each list sorted by urgency: most overdue first, then soonest.
 */
export function revisionBuckets(state, now = new Date()) {
  const today = ymd(now);
  const out = { overdue: [], today: [], upcoming: [] };
  for (const [topicId, e] of Object.entries(state.revisions)) {
    if (!e.active || !e.due) continue;
    const delta = daysBetween(today, e.due);
    const row = { topicId, due: e.due, days: delta, stage: e.stage, reasons: e.reasons.slice(), postponed: e.postponed || 0 };
    (delta < 0 ? out.overdue : delta === 0 ? out.today : out.upcoming).push(row);
  }
  out.overdue.sort((a, b) => a.days - b.days);
  out.upcoming.sort((a, b) => a.days - b.days);
  out.today.sort((a, b) => a.stage - b.stage);
  return out;
}

export function dueNowIds(state, now = new Date()) {
  const b = revisionBuckets(state, now);
  return [...b.overdue, ...b.today].map((r) => r.topicId);
}

/** Revision history across topics, newest first (for the history view). */
export function historyLog(state, limit = 50) {
  const rows = [];
  for (const [topicId, e] of Object.entries(state.revisions)) for (const h of e.history || []) rows.push({ topicId, ...h });
  rows.sort((a, b) => (a.at < b.at ? 1 : -1));
  return rows.slice(0, limit);
}
