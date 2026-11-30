// Runs a list of quiz questions one at a time, records every answer, and returns the answers when finished.
import { h, setChildren } from '../core/dom.js';
import { renderQuestion } from './question.js';
import { progressBar } from './components.js';
import { app, act } from '../app.js';
import { recordQuiz } from '../engine/recorder.js';

/**
 * items: [{topicId, q}]; opts: { source: 'quiz'|'practice'|'revision', record?: false to skip progress tracking, onDone(answers), finishLabel?, topicTitle?(id) }
 * answers: [{topicId, q, correct, hintUsed}]
 */
export function runQuestions(items, opts) {
  const answers = [];
  let i = 0;
  const root = h('div', { class: 'runner' });
  function show() {
    const it = items[i];
    const bar = progressBar(i, items.length, 'Session progress');
    const qr = renderQuestion(it.q, {
      index: i + 1, total: items.length, topicId: it.topicId,
      onResult: ({ correct, hintUsed }) => {
        if (opts.record !== false) act((s) => recordQuiz(s, it.topicId, it.q.id, { correct, hintUsed, difficulty: it.q.difficulty, source: opts.source }, app.now()));
        answers.push({ topicId: it.topicId, q: it.q, correct, hintUsed });
        const last = i === items.length - 1;
        const next = h('button', { class: 'btn primary', type: 'button', onClick: () => { if (last) opts.onDone(answers); else { i++; show(); } } }, last ? (opts.finishLabel || 'See results') : 'Next question');
        qr.el.appendChild(h('div', { class: 'row end' }, next));
        next.focus();
      },
    });
    const topic = opts.topicTitle ? opts.topicTitle(it.topicId) : null;
    setChildren(root, bar, topic ? h('p', { class: 'muted small' }, `Topic: ${topic}`) : null, qr.el);
    qr.focus();
  }
  if (!items.length) root.append(h('p', { class: 'muted' }, 'No questions available for this selection.'));
  else show();
  return root;
}
