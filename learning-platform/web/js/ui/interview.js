// Interview question card: attempt, optional timer, reveal model answer, tick the key points you covered,
// get a computed result, then optionally mark as mastered / revisit.
import { h, setChildren } from '../core/dom.js';
import { md, mdNode } from './blocks.js';
import { levelBadge } from './components.js';
import { scoreInterviewAnswer } from '../engine/sessions.js';
import { app, act } from '../app.js';
import { itemKey } from '../engine/mastery.js';
import { setInterviewMark } from '../engine/recorder.js';
import { liveInterval } from './demos/kit.js';
import { aiAssistWidget } from './aiAssist.js';
import { buildInterviewFeedbackPrompt } from '../ai/assist.js';
import { D } from '../core/data.js';

const TYPE = { conceptual: 'Conceptual', coding: 'Coding', scenario: 'Scenario', debugging: 'Debugging' };
export const RESULT_TEXT = { good: 'Strong answer', partial: 'Partly there', bad: 'Needs work' };

/** opts: { topicId, onResult(result), showTimer?, topicTitle?, compact? } returns { el } */
export function renderInterviewCard(q, opts) {
  const key = itemKey(opts.topicId, 'i', q.id);
  const prior = () => app.store.get().items[key] || {};
  let revealed = false;
  let graded = false;
  let secs = 0;
  const timer = h('span', { class: 'timer', 'aria-label': 'Elapsed time' }, '0:00');
  const answerBox = h('textarea', { class: 'scratch', rows: 5, placeholder: 'Answer out loud or type here before revealing. Nothing is saved. Only if you later press "Ask AI for feedback" is this text sent, to the provider you chose.', 'aria-label': 'Your answer' });
  const hintEl = h('p', { class: 'hint', hidden: true }, h('strong', null, 'Hint: '), q.hint);
  const hintBtn = h('button', { class: 'btn small ghost', type: 'button', onClick: () => { hintEl.hidden = false; hintBtn.disabled = true; } }, 'Hint');
  const reveal = h('div', { class: 'iv-reveal', hidden: true });
  const revealBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => doReveal() }, 'Reveal model answer');
  const stop = opts.showTimer ? liveInterval(timer, () => { if (!revealed) { secs++; timer.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; } }, 1000) : null;

  function doReveal() {
    revealed = true;
    revealBtn.hidden = true;
    reveal.hidden = false;
    const covered = new Set();
    const result = h('div', { class: 'iv-result', 'aria-live': 'polite' });
    const submit = h('button', { class: 'btn primary', type: 'button', onClick: () => {
      if (graded) return;
      graded = true;
      const r = scoreInterviewAnswer(covered.size, q.keyPoints.length);
      submit.hidden = true;
      points.querySelectorAll('input').forEach((i) => { i.disabled = true; });
      setChildren(result, h('div', { class: `verdict ${r === 'good' ? 'ok' : r === 'partial' ? 'mid' : 'bad'}` }, `${RESULT_TEXT[r]}: you covered ${covered.size} of ${q.keyPoints.length} key points`), marks);
      if (opts.onResult) opts.onResult(r);
    } }, 'Score my answer');
    const points = h('fieldset', { class: 'checklist' }, h('legend', null, 'Tick the key points your answer covered'), ...q.keyPoints.map((kp, i) => h('label', { class: 'check' }, h('input', { type: 'checkbox', onChange: (e) => (e.target.checked ? covered.add(i) : covered.delete(i)) }), h('span', { class: 'prose', html: md(kp) }))));
    const mastered = h('button', { class: 'btn small', type: 'button', onClick: () => { act((s) => setInterviewMark(s, opts.topicId, q.id, prior().mark === 'mastered' ? null : 'mastered', app.now())); paintMarks(); } });
    const revisit = h('button', { class: 'btn small', type: 'button', onClick: () => { act((s) => setInterviewMark(s, opts.topicId, q.id, prior().mark === 'revisit' ? null : 'revisit', app.now())); paintMarks(); } });
    const marks = h('div', { class: 'row' }, mastered, revisit);
    function paintMarks() { mastered.textContent = prior().mark === 'mastered' ? '✓ Mastered' : 'Mark as mastered'; revisit.textContent = prior().mark === 'revisit' ? '↻ Marked to revisit' : 'Revisit later'; mastered.classList.toggle('on', prior().mark === 'mastered'); revisit.classList.toggle('on', prior().mark === 'revisit'); }
    paintMarks();
    const wrong = q.commonWrong.length ? h('div', { class: 'wrong-answers' }, h('h4', null, 'Common incorrect answers'), h('ul', null, q.commonWrong.map((c) => h('li', null, h('div', { class: 'prose', html: md(`**"${c.answer}"** `) }), h('div', { class: 'prose', html: md(`Why it fails: ${c.why}`) }))))) : null;
    const follow = q.followups && q.followups.length ? h('div', { class: 'followups' }, h('h4', null, 'Follow-up questions an interviewer may ask'), ...q.followups.map((f) => {
      const a = h('div', { class: 'prose', hidden: true, html: md(f.a) });
      const b = h('button', { class: 'btn small ghost', type: 'button', onClick: () => { a.hidden = !a.hidden; b.textContent = a.hidden ? 'Show answer' : 'Hide answer'; } }, 'Show answer');
      return h('div', { class: 'followup' }, h('div', { class: 'prose', html: md(`**${f.q}**`) }), b, a);
    })) : null;
    const aiFeedback = answerBox.value.trim().length >= 20 && D.topics[opts.topicId] ? aiAssistWidget({ label: 'Ask AI for feedback on my answer', note: 'Sends the question, the key points and the text you typed to the provider you set up on the AI Quiz page (nothing leaves this device with Chrome\'s on-device AI). It does not change your progress.', build: () => buildInterviewFeedbackPrompt({ topic: D.topics[opts.topicId], q, answerText: answerBox.value }) }) : null;
    setChildren(reveal, h('h4', null, 'Model answer'), mdNode(q.answer), points, h('div', { class: 'row' }, submit), result, aiFeedback, wrong, follow);
    if (stop) stop();
  }

  const el = h('article', { class: 'iv-card' },
    h('header', { class: 'q-head' }, opts.topicTitle ? h('span', { class: 'badge soft' }, opts.topicTitle) : null, h('span', { class: 'badge' }, TYPE[q.type]), levelBadge(q.level), opts.showTimer ? timer : null),
    h('div', { class: 'prose q-prompt', html: md(q.question) }),
    h('label', { class: 'field block' }, h('span', null, 'Your answer (optional)'), answerBox),
    h('div', { class: 'row' }, hintBtn, revealBtn), hintEl, reveal);
  return { el };
}
