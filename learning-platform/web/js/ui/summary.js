import { h } from '../core/dom.js';
import { summarizeAnswers } from '../engine/sessions.js';
import { D } from '../core/data.js';
import { md } from './blocks.js';
import { stat, progressBar } from './components.js';

export function answerText(q) {
  if (q.type === 'mcq') return q.options[q.answer];
  if (q.type === 'multi') return q.answer.map((i) => q.options[i]).join(' • ');
  if (q.type === 'tf') return q.answer ? 'True' : 'False';
  return q.modelAnswer;
}

const KIND = { concept: 'Concept', code: 'Code', debug: 'Debugging', scenario: 'Scenario' };

/** answers: [{topicId,q,correct,hintUsed}]. actions: nodes appended under the headline stats. */
export function renderSummary(answers, { actions, recorded = true } = {}) {
  const s = summarizeAnswers(answers);
  const group = (title, obj, label) => h('div', { class: 'break' }, h('h4', null, title), ...Object.entries(obj).map(([k, v]) => h('div', { class: 'break-row' }, h('span', null, label(k)), progressBar(v.score, v.total, `${label(k)} score`), h('span', { class: 'num' }, `${v.score % 1 ? v.score.toFixed(1) : v.score}/${v.total}`))));
  return h('section', { class: 'summary' },
    h('h2', null, 'Session results'),
    h('div', { class: 'stats' }, stat('Score', `${s.percent}%`), stat('Correct', `${s.correct}/${s.total}`), stat('Used a hint', s.hinted), stat('To review', s.missed.length)),
    h('p', { class: s.percent >= 80 ? 'verdict ok' : s.percent >= 50 ? 'verdict mid' : 'verdict bad' }, s.percent >= 80 ? 'Strong session.' : s.percent >= 50 ? 'Decent, with gaps worth a second look.' : (recorded ? 'These topics need more work. Missed topics were added to your revision queue.' : 'Worth another look at the lesson. This AI quiz does not change your progress or revision queue.')),
    recorded ? null : h('p', { class: 'muted' }, 'This AI quiz does not change your progress, mastery or revision queue.'),
    actions ? h('div', { class: 'row' }, actions) : null,
    h('div', { class: 'break-grid' }, group('By topic', s.byTopic, (id) => (D.topics[id] ? D.topics[id].title : id)), group('By question style', s.byKind, (k) => KIND[k] || k), group('By difficulty', s.byDifficulty, (d) => ['', 'Beginner', 'Intermediate', 'Advanced'][d])),
    s.missed.length ? h('div', null, h('h3', null, 'Review what you missed'), ...s.missed.map((m) => h('details', { class: 'expand missed' }, h('summary', null, h('span', { html: md(m.q.prompt.length > 140 ? `${m.q.prompt.slice(0, 140)}…` : m.q.prompt) })), h('p', null, h('strong', null, 'Answer: '), answerText(m.q)), h('div', { class: 'prose', html: md(m.q.explain) })))) : null);
}
