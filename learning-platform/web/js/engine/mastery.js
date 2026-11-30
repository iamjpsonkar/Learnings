// Mastery is computed from evidence, never from reading alone.
//   score (0-100) = reading 20 + quiz 30 + exercises 20 + interview 15 + revision 15
// Quiz and interview components are scaled by coverage (how many distinct questions were attempted), so
// answering one easy question correctly cannot produce a high score.
import { clamp } from '../core/util.js';
import { GRADUATE_STAGE } from './srs.js';

export const itemKey = (topicId, kind, id) => `${topicId}:${kind}:${id}`;

const W = { read: 20, quiz: 30, exercise: 20, interview: 15, revision: 15 };
export const MASTERY_LABELS = ['new', 'learning', 'practising', 'solid', 'mastered'];

export function topicStats(state, topic) {
  const t = state.topics[topic.id] || {};
  const seen = (t.seen || []).filter((id) => topic.sections.some((s) => s.id === id)).length;
  const sectionCount = topic.sections.length;

  let qAtt = 0;
  let qOk = 0;
  let qDistinct = 0;
  for (const q of topic.quiz) {
    const it = state.items[itemKey(topic.id, 'q', q.id)];
    if (it && it.att > 0) { qDistinct++; qAtt += it.att; qOk += it.ok; }
  }
  // Accuracy is judged over distinct questions using each question's own ok/att ratio, so repeats of one question do not dominate.
  let ratioSum = 0;
  for (const q of topic.quiz) {
    const it = state.items[itemKey(topic.id, 'q', q.id)];
    if (it && it.att > 0) ratioSum += it.ok / it.att;
  }
  const quizAcc = qDistinct ? ratioSum / qDistinct : 0;

  const exDone = topic.exercises.filter((x) => state.items[itemKey(topic.id, 'e', x.id)]?.done).length;

  let ivAtt = 0;
  let ivScore = 0;
  for (const q of topic.interview) {
    const it = state.items[itemKey(topic.id, 'i', q.id)];
    if (it && it.att > 0) { ivAtt++; ivScore += it.ok / it.att; }
  }

  const cards = topic.flashcards.length;
  const cardsKnown = topic.flashcards.filter((c) => (state.items[itemKey(topic.id, 'f', `f-${c.id}`)]?.box || 0) >= 2).length;

  const rev = state.revisions[topic.id];
  return {
    sectionsSeen: seen,
    sectionCount,
    quiz: { attempts: qAtt, distinct: qDistinct, total: topic.quiz.length, accuracy: quizAcc },
    exercises: { done: exDone, total: topic.exercises.length },
    interview: { attempted: ivAtt, total: topic.interview.length, score: ivAtt ? ivScore / ivAtt : 0 },
    cards: { known: cardsKnown, total: cards },
    revisionStage: rev ? rev.stage : 0,
    status: t.status || 'new',
  };
}

export function masteryScore(state, topic) {
  const s = topicStats(state, topic);
  const t = state.topics[topic.id] || {};
  const read = t.status === 'completed' ? 1 : s.sectionCount ? s.sectionsSeen / s.sectionCount : 0;
  const quizCoverage = Math.min(1, s.quiz.distinct / Math.min(8, s.quiz.total || 1));
  const quiz = s.quiz.accuracy * quizCoverage;
  const exercise = s.exercises.total ? s.exercises.done / s.exercises.total : 0;
  const ivCoverage = Math.min(1, s.interview.attempted / Math.min(5, s.interview.total || 1));
  const interview = s.interview.score * ivCoverage;
  const revision = Math.min(1, s.revisionStage / GRADUATE_STAGE);
  const score = read * W.read + quiz * W.quiz + exercise * W.exercise + interview * W.interview + revision * W.revision;
  return Math.round(clamp(score, 0, 100));
}

/** Evidence the learner must show before they may self-declare mastery. */
export function canMarkMastered(state, topic) {
  const s = topicStats(state, topic);
  const reasons = [];
  if (s.status !== 'completed') reasons.push('Finish the lesson first.');
  if (s.quiz.distinct < Math.min(5, s.quiz.total)) reasons.push(`Answer at least ${Math.min(5, s.quiz.total)} different quiz questions (you have done ${s.quiz.distinct}).`);
  else if (s.quiz.accuracy < 0.7) reasons.push(`Reach 70% quiz accuracy (currently ${Math.round(s.quiz.accuracy * 100)}%).`);
  return { ok: reasons.length === 0, reasons };
}

/** 'new' | 'learning' | 'practising' | 'solid' | 'mastered' */
export function masteryLevel(state, topic) {
  const t = state.topics[topic.id];
  const s = topicStats(state, topic);
  const touched = t && (t.status !== 'new' || (t.seen || []).length) || s.quiz.attempts || s.exercises.done;
  if (!touched) return 'new';
  const score = masteryScore(state, topic);
  const flag = t && t.flags && t.flags.mastered && canMarkMastered(state, topic).ok;
  const auto = score >= 80 && s.revisionStage >= 3 && s.quiz.accuracy >= 0.75 && s.quiz.distinct >= 5;
  if (flag || auto) return 'mastered';
  if (score >= 60) return 'solid';
  if (score >= 35) return 'practising';
  return 'learning';
}
