// Client-side adaptivity: what to do next, where the gaps are, and how hard practice should be.
// No AI and no network: ordinary rules over the learner's recorded evidence, each returning a human-readable reason.
import { clamp, LEVEL_NUM, ymd, daysBetween } from '../core/util.js';
import { revisionBuckets } from './srs.js';
import { topicStats, masteryLevel, masteryScore, itemKey } from './mastery.js';

const status = (state, id) => (state.topics[id] && state.topics[id].status) || 'new';
export const isCompleted = (state, id) => status(state, id) === 'completed';

/** Prerequisites of a topic that are not completed yet. */
export function unmetPrereqs(state, meta) {
  return (meta.prerequisites || []).filter((p) => !isCompleted(state, p));
}

/** Weighted recent accuracy for a topic (0..1) or null when there is no history. */
export function recentAccuracy(state, topicId, n = 6) {
  const r = (state.topics[topicId] && state.topics[topicId].recent) || [];
  if (!r.length) return null;
  const last = r.slice(-n);
  return last.reduce((s, x) => s + x.r, 0) / last.length;
}

/**
 * Difficulty (1-3) practice should aim for in a topic.
 * Starts from the topic's own level (or the learner's level preference), then moves up when the last answers were
 * strong (>= 85%) and down when they were weak (<= 50%).
 */
export function targetDifficulty(state, meta) {
  const pref = state.prefs.level;
  const base = pref && pref !== 'all' ? LEVEL_NUM[pref] : LEVEL_NUM[meta.level] || 2;
  const acc = recentAccuracy(state, meta.id);
  if (acc === null) return clamp(base, 1, 3);
  const recent = state.topics[meta.id].recent;
  const last = recent.slice(-6);
  const avgD = last.reduce((s, x) => s + x.d, 0) / last.length;
  let target = Math.round((avgD + base) / 2);
  if (acc >= 0.85 && last.length >= 4) target += 1;
  else if (acc <= 0.5 && last.length >= 3) target -= 1;
  return clamp(target, 1, 3);
}

/** Topics where the learner has enough evidence of weakness. Sorted worst first. */
export function weakTopics(state, topicsById, minAttempts = 3) {
  const out = [];
  for (const topic of Object.values(topicsById)) {
    const s = topicStats(state, topic);
    const flagged = state.topics[topic.id] && state.topics[topic.id].flags && state.topics[topic.id].flags.difficult;
    const acc = recentAccuracy(state, topic.id, 8);
    const attempts = s.quiz.attempts + s.interview.attempted;
    const wrongItems = Object.entries(state.items).filter(([k, it]) => k.startsWith(`${topic.id}:`) && it.last === 'bad').length;
    const weak = (acc !== null && attempts >= minAttempts && acc < 0.6) || flagged || wrongItems >= 3;
    if (weak) out.push({ topicId: topic.id, accuracy: acc, attempts, wrongItems, flagged: !!flagged, score: (acc === null ? 0.5 : acc) - wrongItems * 0.02 - (flagged ? 0.2 : 0) });
  }
  out.sort((a, b) => a.score - b.score);
  return out;
}

/** Knowledge gaps: weak topics, started-without-prerequisites, and stalled topics. */
export function knowledgeGaps(state, topicsById, now = new Date()) {
  const gaps = [];
  const today = ymd(now);
  for (const w of weakTopics(state, topicsById)) {
    const meta = topicsById[w.topicId];
    const missing = unmetPrereqs(state, meta);
    gaps.push({ topicId: w.topicId, kind: 'weak', detail: w.flagged && w.accuracy === null ? 'You marked this as difficult.' : `Recent accuracy ${w.accuracy === null ? 'n/a' : Math.round(w.accuracy * 100) + '%'} across ${w.attempts} attempts.`, prereqs: missing });
  }
  for (const [id, t] of Object.entries(state.topics)) {
    const meta = topicsById[id];
    if (!meta || t.status === 'new') continue;
    const missing = unmetPrereqs(state, meta);
    if (missing.length && !gaps.some((g) => g.topicId === id && g.kind === 'weak')) gaps.push({ topicId: id, kind: 'missing-prereq', detail: 'You started this before finishing its prerequisites.', prereqs: missing });
    if (t.status === 'in-progress' && t.lastAt && daysBetween(t.lastAt.slice(0, 10), today) >= 7) gaps.push({ topicId: id, kind: 'stalled', detail: `Not opened for ${daysBetween(t.lastAt.slice(0, 10), today)} days.`, prereqs: [] });
  }
  return gaps;
}

/** The first topic in a path that is not completed, with prerequisite awareness. */
export function nextInPath(state, path, topicsById) {
  for (const id of path.topics) {
    if (!isCompleted(state, id)) {
      const meta = topicsById[id];
      const missing = meta ? unmetPrereqs(state, meta).filter((p) => !path.topics.includes(p) || path.topics.indexOf(p) > path.topics.indexOf(id)) : [];
      return { topicId: id, missingPrereqs: missing };
    }
  }
  return null;
}

/**
 * Ranked "what should I do next" list. Priority:
 *   1. overdue / due revisions   2. weak topics (with prerequisite to fix first if needed)
 *   3. in-progress topics        4. next step on the chosen path (guided) or goal categories (explore)
 */
export function recommend(state, catalog, topicsById, now = new Date(), limit = 6) {
  const recs = [];
  const seen = new Set();
  const add = (r) => {
    const k = `${r.action}:${r.topicId}`;
    if (!seen.has(k) && topicsById[r.topicId]) { seen.add(k); recs.push(r); }
  };
  const buckets = revisionBuckets(state, now);
  for (const r of buckets.overdue) add({ action: 'revise', topicId: r.topicId, priority: 100 - r.days, reason: `Revision overdue by ${-r.days} day${r.days === -1 ? '' : 's'}.` });
  for (const r of buckets.today) add({ action: 'revise', topicId: r.topicId, priority: 90, reason: 'Revision due today.' });

  for (const w of weakTopics(state, topicsById)) {
    const meta = topicsById[w.topicId];
    const missing = unmetPrereqs(state, meta);
    if (missing.length) add({ action: 'prereq', topicId: missing[0], priority: 80, reason: `Needed before "${meta.title}", which you are finding hard.` });
    add({ action: 'practice', topicId: w.topicId, priority: 75, reason: w.accuracy === null ? 'You marked this as difficult.' : `Accuracy is ${Math.round(w.accuracy * 100)}%; targeted practice will help.` });
  }

  const inProgress = Object.entries(state.topics).filter(([, t]) => t.status === 'in-progress').sort((a, b) => (a[1].lastAt < b[1].lastAt ? 1 : -1));
  for (const [id, t] of inProgress) {
    const total = topicsById[id] ? topicsById[id].sections.length : 0;
    add({ action: 'continue', topicId: id, priority: 60, reason: `You are ${total ? Math.round(((t.seen || []).length / total) * 100) : 0}% through the lesson.` });
  }

  const path = state.prefs.mode === 'guided' && state.prefs.pathId ? catalog.paths.find((p) => p.id === state.prefs.pathId) : null;
  if (path) {
    const nxt = nextInPath(state, path, topicsById);
    if (nxt) {
      if (nxt.missingPrereqs.length) add({ action: 'prereq', topicId: nxt.missingPrereqs[0], priority: 55, reason: `Prerequisite for "${topicsById[nxt.topicId].title}" on your path.` });
      add({ action: 'start', topicId: nxt.topicId, priority: 50, reason: `Next on your path: ${path.title}.` });
    }
  } else {
    const goals = new Set(state.prefs.goals || []);
    const candidates = Object.values(topicsById)
      .filter((t) => status(state, t.id) === 'new' && unmetPrereqs(state, t).length === 0)
      .sort((a, b) => (goals.has(b.category) ? 1 : 0) - (goals.has(a.category) ? 1 : 0) || LEVEL_NUM[a.level] - LEVEL_NUM[b.level]);
    for (const t of candidates.slice(0, 3)) add({ action: 'start', topicId: t.id, priority: 40, reason: goals.has(t.category) ? 'Matches your learning goals and you have the prerequisites.' : 'You have the prerequisites for this.' });
  }
  recs.sort((a, b) => b.priority - a.priority);
  return recs.slice(0, limit);
}

/** Exercises worth doing next in a topic: unsolved ones at or below the learner's target difficulty first. */
export function suggestExercises(state, topic, meta, limit = 2) {
  const target = targetDifficulty(state, meta || topic);
  return topic.exercises
    .filter((x) => !(state.items[itemKey(topic.id, 'e', x.id)] || {}).done)
    .sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target) || a.difficulty - b.difficulty)
    .slice(0, limit);
}

export function overallProgress(state, topicsById) {
  const all = Object.values(topicsById);
  const counts = { new: 0, learning: 0, practising: 0, solid: 0, mastered: 0 };
  let completed = 0;
  let inProgress = 0;
  for (const t of all) {
    counts[masteryLevel(state, t)]++;
    const s = status(state, t.id);
    if (s === 'completed') completed++;
    else if (s === 'in-progress') inProgress++;
  }
  const avg = all.length ? Math.round(all.reduce((s, t) => s + masteryScore(state, t), 0) / all.length) : 0;
  return { total: all.length, completed, inProgress, mastery: counts, averageScore: avg };
}
