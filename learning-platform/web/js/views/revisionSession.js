import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, act, state } from '../app.js';
import { buildRevisionSession, finalRevisionGrade } from '../engine/sessions.js';
import { completeRevision } from '../engine/srs.js';
import { renderBlock, md } from '../ui/blocks.js';
import { runQuestions } from '../ui/runner.js';
import { renderDeck } from '../ui/flashcards.js';
import { renderInterviewCard } from '../ui/interview.js';
import { renderExercise } from '../ui/exercise.js';
import { progressBar } from '../ui/components.js';
import { recordInterview, recordSessionResult } from '../engine/recorder.js';
import { topicHref } from './shared.js';
import { relativeDay, ymd } from '../core/util.js';
import { log } from '../core/log.js';

const STEP_TITLE = { recap: 'Quick recap', diagram: 'The picture', wrong: 'Questions you missed before', quiz: 'Check yourself', cards: 'Flashcards', mistakes: 'Common mistakes', interview: 'Interview question', challenge: 'Mini-challenge' };

export async function revisionSessionView(ctx) {
  const topic = D.topics[ctx.params.id];
  if (!topic) return h('section', { class: 'view narrow' }, h('h1', null, 'Topic not found'), h('a', { href: '#/revision' }, 'Back to revision'));
  ctx.setTitle(`Revise: ${topic.title}`);
  const session = buildRevisionSession(state(), topic, topic, Math.random, app.now());
  log.info('revision.session_started', { topic: topic.id, steps: session.steps.map((s) => s.type).join(','), length: session.length });
  let i = 0;
  const quizAnswers = [];
  const root = h('div', { class: 'view narrow revision-session' });
  const stage = h('div');

  const next = () => { i++; draw(); };
  const continueBtn = (label = 'Continue') => h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onClick: next }, label));

  function stepBody(step) {
    switch (step.type) {
      case 'recap': return h('div', null, h('div', { class: 'prose', html: md(step.recap.summary) }), h('h4', null, 'Key points'), h('ul', null, step.recap.keyPoints.map((k) => h('li', { html: md(k).replace(/^<p>|<\/p>$/g, '') }))), h('h4', null, 'Definitions'), h('dl', { class: 'kv' }, step.recap.definitions.flatMap((d) => [h('dt', null, d.term), h('dd', null, d.meaning)])), continueBtn());
      case 'diagram': return h('div', null, renderBlock(step.block), continueBtn());
      case 'wrong':
      case 'quiz': return runQuestions(step.questions.map((q) => ({ topicId: topic.id, q })), { source: 'revision', finishLabel: 'Continue', onDone: (a) => { quizAnswers.push(...a); next(); } });
      case 'cards': return renderDeck(step.cards, { onDone: next });
      case 'mistakes': return h('div', null, ...step.mistakes.map((m) => h('div', { class: 'mistake-card' }, h('h4', null, m.title), h('p', null, h('strong', null, 'Wrong: '), m.wrong), h('p', null, h('strong', null, 'Why: '), m.why), h('p', null, h('strong', null, 'Instead: '), m.fix))), continueBtn());
      case 'interview': {
        let n = 0;
        const box = h('div');
        const show = () => { const q = step.questions[n]; setChildren(box, renderInterviewCard(q, { topicId: topic.id, onResult: (r) => { act((s) => recordInterview(s, topic.id, q.id, r, app.now())); const last = n === step.questions.length - 1; box.append(h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onClick: () => { if (last) next(); else { n++; show(); } } }, last ? 'Continue' : 'Next question'))); } }).el); };
        show();
        return box;
      }
      case 'challenge': return h('div', null, renderExercise(step.exercise, topic.id), continueBtn('Finish session'));
      default: return continueBtn();
    }
  }

  function finish() {
    const acc = quizAnswers.length ? quizAnswers.reduce((s, a) => s + (a.correct ? (a.hintUsed ? 0.5 : 1) : 0), 0) / quizAnswers.length : null;
    const pick = (self) => {
      const grade = finalRevisionGrade(self, acc);
      const res = act((s) => { const r = completeRevision(s, topic.id, grade, app.now()); recordSessionResult(s, { mode: 'revision', total: quizAnswers.length, correct: quizAnswers.filter((a) => a.correct).length, topics: [topic.id], grade }, app.now()); return r; });
      const e = state().revisions[topic.id];
      const overridden = grade !== self;
      setChildren(stage, h('div', { class: 'summary' }, h('h2', null, 'Revision recorded'),
        overridden ? h('p', { class: 'callout warn' }, `Your quiz accuracy in this session (${Math.round(acc * 100)}%) was lower than your self-rating, so it was recorded as “${grade}”. Honest grading keeps the schedule useful.`) : null,
        h('p', null, !e ? '' : res.advanced && !e.active ? 'You have completed the full revision schedule for this topic.' : e.active ? `Next revision ${relativeDay(e.due, ymd(app.now()))} (${e.due}).` : res.advanced ? 'Schedule advanced.' : 'Logged. The schedule was not advanced because this revision was not due yet or the topic was not queued.'),
        h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/revision' }, 'Back to revision'), h('a', { class: 'btn', href: topicHref(topic.id) }, 'Open the lesson'), h('a', { class: 'btn', href: `#/practice?topic=${topic.id}` }, 'Practice this topic'))));
    };
    setChildren(stage, h('div', { class: 'summary' }, h('h2', null, 'How did that feel?'),
      acc !== null ? h('p', null, `Quiz accuracy this session: ${Math.round(acc * 100)}%.`) : null,
      h('p', { class: 'muted' }, 'Be honest: this decides when the topic comes back.'),
      h('div', { class: 'row' }, h('button', { class: 'btn danger', type: 'button', onClick: () => pick('again') }, 'Forgot most of it'), h('button', { class: 'btn', type: 'button', onClick: () => pick('hard') }, 'Remembered with effort'), h('button', { class: 'btn primary', type: 'button', onClick: () => pick('good') }, 'Remembered well'))));
  }

  function draw() {
    if (i >= session.steps.length) return finish();
    const step = session.steps[i];
    setChildren(stage, progressBar(i, session.steps.length, 'Revision session progress'), h('p', { class: 'muted small' }, `Step ${i + 1} of ${session.steps.length}`), h('h2', { class: 'step-h' }, STEP_TITLE[step.type]), stepBody(step));
  }
  root.append(h('p', { class: 'crumbs' }, h('a', { href: '#/revision' }, 'Revision'), ' / ', topic.title), h('h1', null, `Revise: ${topic.title}`), stage);
  draw();
  return root;
}
