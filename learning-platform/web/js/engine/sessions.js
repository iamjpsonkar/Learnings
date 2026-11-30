// Builders and graders for the four session types: practice, interview simulator, flashcards, revision.
// All pure: they read state and content and return plain data; randomness comes from an injectable rng.
import { shuffle, weightedSample, ymd, daysBetween, LEVEL_NUM } from '../core/util.js';
import { itemKey } from './mastery.js';
import { targetDifficulty, weakTopics } from './adaptive.js';
import { dueNowIds } from './srs.js';

export const normalizeAnswer = (s) => String(s).toLowerCase().replace(/\s+/g, '').replace(/[“”"'`]/g, '');

/** Grade a quiz question. response: mcq index | multi index[] | tf boolean | short string. */
export function gradeQuestion(q, response) {
  switch (q.type) {
    case 'mcq':
      return { correct: response === q.answer };
    case 'tf':
      return { correct: response === q.answer };
    case 'multi': {
      const got = Array.isArray(response) ? [...new Set(response)].sort((a, b) => a - b) : [];
      const want = [...q.answer].sort((a, b) => a - b);
      const exact = got.length === want.length && got.every((v, i) => v === want[i]);
      return { correct: exact, missed: want.filter((x) => !got.includes(x)), extra: got.filter((x) => !want.includes(x)) };
    }
    case 'short': {
      const given = normalizeAnswer(response || '');
      if (!given) return { correct: false };
      return { correct: q.accept.some((a) => given.includes(normalizeAnswer(a))) };
    }
    default:
      return { correct: false };
  }
}

const PRACTICE_LENGTHS = { quick: 5, standard: 10, long: 20 };

/**
 * Build a practice session.
 * cfg: { scope: 'topics'|'weak'|'due'|'random'|'all', topicIds?, count, types?, kinds?, difficulty: 'auto'|1|2|3|'any' }
 * Selection favours questions never seen, previously missed, and close to the learner's target difficulty.
 */
export function buildPracticeSession(state, topicsById, cfg, rng = Math.random, now = new Date()) {
  const all = Object.values(topicsById);
  let scope;
  switch (cfg.scope) {
    case 'topics': scope = (cfg.topicIds || []).map((id) => topicsById[id]).filter(Boolean); break;
    case 'weak': scope = weakTopics(state, topicsById, 2).map((w) => topicsById[w.topicId]); break;
    case 'due': scope = dueNowIds(state, now).map((id) => topicsById[id]).filter(Boolean); break;
    case 'random': scope = shuffle(all, rng).slice(0, 4); break;
    default: scope = all;
  }
  const entries = [];
  for (const topic of scope) {
    const target = !cfg.exam && (cfg.difficulty === 'auto' || cfg.difficulty === undefined) ? targetDifficulty(state, topic) : null;
    for (const q of topic.quiz) {
      if (cfg.types && cfg.types.length && !cfg.types.includes(q.type)) continue;
      if (cfg.kinds && cfg.kinds.length && !cfg.kinds.includes(q.kind)) continue;
      if (typeof cfg.difficulty === 'number' && q.difficulty !== cfg.difficulty) continue;
      const it = state.items[itemKey(topic.id, 'q', q.id)];
      let w = 1;
      if (!cfg.exam) { // an exam is a fair sample of the material: no weighting toward weak or unseen questions
        if (!it || !it.att) w += 1.5;
        if (it && it.last === 'bad') w += 6; // missed questions come back sooner
        if (it && it.last === 'ok' && it.att >= 2) w *= 0.5;
      }
      if (target !== null) w *= q.difficulty === target ? 2 : Math.abs(q.difficulty - target) === 1 ? 1 : 0.35;
      entries.push({ item: { topicId: topic.id, q, key: itemKey(topic.id, 'q', q.id) }, weight: w });
    }
  }
  const count = Math.min(cfg.count || PRACTICE_LENGTHS.standard, entries.length);
  let picked = weightedSample(entries, count, rng);
  // Interleave topics so a long run on one subject is not served back-to-back.
  picked = interleave(picked);
  return { cfg, questions: picked, available: entries.length, topics: [...new Set(picked.map((p) => p.topicId))] };
}

function interleave(items) {
  const byTopic = new Map();
  for (const it of items) (byTopic.get(it.topicId) || byTopic.set(it.topicId, []).get(it.topicId)).push(it);
  const queues = [...byTopic.values()];
  const out = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift());
  return out;
}

/** Summarise answered questions: [{topicId, q, correct, hintUsed}] -> totals and breakdowns. */
export function summarizeAnswers(answers) {
  const total = answers.length;
  const credit = (a) => (a.correct ? (a.hintUsed ? 0.5 : 1) : 0);
  const score = answers.reduce((s, a) => s + credit(a), 0);
  const group = (fn) => {
    const m = {};
    for (const a of answers) {
      const k = fn(a);
      m[k] = m[k] || { total: 0, score: 0 };
      m[k].total++;
      m[k].score += credit(a);
    }
    return m;
  };
  return {
    total,
    score,
    correct: answers.filter((a) => a.correct).length,
    hinted: answers.filter((a) => a.hintUsed).length,
    percent: total ? Math.round((score / total) * 100) : 0,
    byTopic: group((a) => a.topicId),
    byKind: group((a) => a.q.kind),
    byDifficulty: group((a) => a.q.difficulty),
    missed: answers.filter((a) => !a.correct),
  };
}

// ---------------------------------------------------------------- interview simulator

/** 'good' when >= 75% of key points were covered, 'partial' when >= 40%, otherwise 'bad'. */
export function scoreInterviewAnswer(covered, total) {
  if (!total) return 'bad';
  const r = covered / total;
  return r >= 0.75 ? 'good' : r >= 0.4 ? 'partial' : 'bad';
}

/**
 * cfg: { scope: 'topics'|'level'|'mixed'|'missed', topicIds?, level?: 1|2|3, count, types? }
 * 'missed' replays questions last answered badly or partially.
 */
export function buildInterviewSession(state, topicsById, cfg, rng = Math.random) {
  const all = Object.values(topicsById);
  const topics = cfg.scope === 'topics' ? (cfg.topicIds || []).map((id) => topicsById[id]).filter(Boolean) : all;
  const pool = [];
  for (const topic of topics) {
    for (const q of topic.interview) {
      if (cfg.level && q.level !== cfg.level) continue;
      if (cfg.types && cfg.types.length && !cfg.types.includes(q.type)) continue;
      const it = state.items[itemKey(topic.id, 'i', q.id)];
      if (cfg.scope === 'missed' && !(it && (it.last === 'bad' || it.last === 'partial'))) continue;
      let w = 1;
      if (!it || !it.att) w += 1;
      if (it && it.last === 'bad') w += 2;
      pool.push({ item: { topicId: topic.id, q, key: itemKey(topic.id, 'i', q.id) }, weight: w });
    }
  }
  const picked = weightedSample(pool, Math.min(cfg.count || 5, pool.length), rng);
  return { cfg, questions: picked, available: pool.length };
}

// ---------------------------------------------------------------- flashcards

export const cardKey = (topicId, origin, id) => itemKey(topicId, 'f', `${origin}-${id}`);

/** All cards for a topic: authored flashcards plus ones derived from common mistakes and interview questions. */
export function topicCards(topic) {
  const cards = [];
  for (const c of topic.flashcards) cards.push({ key: cardKey(topic.id, 'f', c.id), topicId: topic.id, kind: c.kind, front: c.front, back: c.back });
  for (const m of topic.mistakes) cards.push({ key: cardKey(topic.id, 'm', m.id), topicId: topic.id, kind: 'mistake', front: `Common mistake: ${m.title}. What is wrong with it?`, back: `**Why it is wrong:** ${m.why}\n\n**Instead:** ${m.fix}` });
  for (const q of topic.interview) cards.push({ key: cardKey(topic.id, 'i', q.id), topicId: topic.id, kind: 'interview', front: q.question, back: q.keyPoints.map((k) => `- ${k}`).join('\n') });
  return cards;
}

/**
 * cfg: { scope: 'topics'|'mixed'|'due'|'difficult', topicIds?, kinds?, limit }
 * Cards that are due (or never seen) come first; 'difficult' returns cards last rated hard.
 */
export function buildDeck(state, topicsById, cfg, rng = Math.random, now = new Date()) {
  const today = ymd(now);
  const topics = cfg.scope === 'topics' ? (cfg.topicIds || []).map((id) => topicsById[id]).filter(Boolean) : Object.values(topicsById);
  let cards = topics.flatMap(topicCards);
  if (cfg.kinds && cfg.kinds.length) cards = cards.filter((c) => cfg.kinds.includes(c.kind));
  const info = (c) => state.items[c.key];
  if (cfg.scope === 'difficult') cards = cards.filter((c) => info(c) && info(c).rating === 'hard');
  else if (cfg.scope === 'due') cards = cards.filter((c) => info(c) && info(c).due && daysBetween(today, info(c).due) <= 0);
  const isDue = (c) => !info(c) || !info(c).due || daysBetween(today, info(c).due) <= 0;
  const due = shuffle(cards.filter(isDue), rng);
  const later = shuffle(cards.filter((c) => !isDue(c)), rng);
  const deck = [...due, ...later].slice(0, cfg.limit || 20);
  return { cards: deck, dueCount: due.length, total: cards.length };
}

// ---------------------------------------------------------------- revision session

const REVISION_SIZES = {
  quick: { quiz: 3, cards: 3, wrong: 2, interview: 1, mistakes: 2 },
  standard: { quiz: 5, cards: 5, wrong: 4, interview: 2, mistakes: 3 },
  deep: { quiz: 8, cards: 8, wrong: 6, interview: 3, mistakes: 99 },
};

/**
 * A focused revision session for one topic, as an ordered list of steps:
 * recap -> diagram -> previously-missed questions -> quiz -> flashcards -> mistakes -> interview -> mini-challenge.
 * Steps that have no material are omitted.
 */
export function buildRevisionSession(state, topic, meta, rng = Math.random, now = new Date()) {
  const size = REVISION_SIZES[state.prefs.revisionLength] || REVISION_SIZES.standard;
  const steps = [{ type: 'recap', recap: topic.recap }];

  const diagram = findFirstBlock(topic, ['diagram', 'stepper']);
  if (diagram) steps.push({ type: 'diagram', block: diagram });

  const wrong = topic.quiz.filter((q) => (state.items[itemKey(topic.id, 'q', q.id)] || {}).last === 'bad').slice(0, size.wrong);
  if (wrong.length) steps.push({ type: 'wrong', questions: wrong });

  const wrongIds = new Set(wrong.map((q) => q.id));
  const target = targetDifficulty(state, meta);
  const quizPool = topic.quiz.filter((q) => !wrongIds.has(q.id)).map((q) => ({ item: q, weight: (q.difficulty === target ? 2 : 1) * (state.items[itemKey(topic.id, 'q', q.id)]?.att ? 1 : 1.5) }));
  const quiz = weightedSample(quizPool, size.quiz, rng);
  if (quiz.length) steps.push({ type: 'quiz', questions: quiz });

  const deck = buildDeck(state, { [topic.id]: topic }, { scope: 'topics', topicIds: [topic.id], kinds: ['concept', 'definition'], limit: size.cards }, rng, now);
  if (deck.cards.length) steps.push({ type: 'cards', cards: deck.cards });

  steps.push({ type: 'mistakes', mistakes: topic.mistakes.slice(0, size.mistakes) });

  const ivMissed = topic.interview.filter((q) => ['bad', 'partial'].includes((state.items[itemKey(topic.id, 'i', q.id)] || {}).last));
  const ivRest = topic.interview.filter((q) => !ivMissed.includes(q));
  const interview = [...ivMissed, ...shuffle(ivRest, rng)].slice(0, size.interview);
  if (interview.length) steps.push({ type: 'interview', questions: interview });

  const challenge = [...topic.exercises].sort((a, b) => Math.abs(a.difficulty - target) - Math.abs(b.difficulty - target))[0];
  if (challenge) steps.push({ type: 'challenge', exercise: challenge });

  return { topicId: topic.id, steps, length: state.prefs.revisionLength };
}

function findFirstBlock(topic, types) {
  const walk = (blocks) => {
    for (const b of blocks || []) {
      if (types.includes(b.t)) return b;
      const inner = walk(b.blocks) || (b.tabs && b.tabs.map((t) => walk(t.blocks)).find(Boolean));
      if (inner) return inner;
    }
    return null;
  };
  for (const s of topic.sections) { const f = walk(s.blocks); if (f) return f; }
  return null;
}

/**
 * Combine in-session quiz accuracy with the learner's self-grade into the grade sent to the scheduler.
 * A weak quiz overrides an optimistic self-grade: <50% forces 'again'; <75% caps at 'hard'.
 */
export function finalRevisionGrade(selfGrade, quizAccuracy) {
  if (quizAccuracy !== null && quizAccuracy < 0.5) return 'again';
  if (quizAccuracy !== null && quizAccuracy < 0.75 && selfGrade === 'good') return 'hard';
  return selfGrade;
}

export { LEVEL_NUM };
