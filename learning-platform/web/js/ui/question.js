// A single quiz question with instant feedback. Calls onResult once, when the answer is final.
import { h, setChildren } from '../core/dom.js';
import { gradeQuestion } from '../engine/sessions.js';
import { md, codeBlock } from './blocks.js';
import { levelBadge } from './components.js';
import { aiAssistWidget } from './aiAssist.js';
import { buildExplainPrompt } from '../ai/assist.js';
import { D } from '../core/data.js';

const KIND = { concept: 'Concept', code: 'Code', debug: 'Debugging', scenario: 'Scenario' };
const TYPE = { mcq: 'Multiple choice', multi: 'Select all that apply', tf: 'True or false', short: 'Short answer' };

/**
 * opts: { onResult({correct, hintUsed, response}), index?, total?, showExplanation?: true }
 * returns { el, focus() }
 */
export function renderQuestion(q, opts = {}) {
  let hintUsed = false;
  let final = false;
  let selected = q.type === 'multi' ? new Set() : null;
  const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const hintEl = h('p', { class: 'hint', hidden: true }, h('strong', null, 'Hint: '), q.hint || '');
  const hintBtn = q.hint ? h('button', { class: 'btn small ghost', type: 'button', onClick: () => { hintUsed = true; hintEl.hidden = false; hintBtn.disabled = true; } }, 'Hint (counts as half credit)') : null;
  const body = h('div', { class: 'q-body' });
  const checkBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => check() }, 'Check answer');
  let optionEls = [];
  let input = null;

  function setSelected(i) {
    if (final) return;
    if (q.type === 'multi') { selected.has(i) ? selected.delete(i) : selected.add(i); } else selected = i;
    optionEls.forEach((el, k) => {
      const on = q.type === 'multi' ? selected.has(k) : selected === k;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-pressed', String(on));
    });
  }

  if (q.type === 'mcq' || q.type === 'multi') {
    optionEls = q.options.map((o, i) => h('button', { class: 'option', type: 'button', 'aria-pressed': 'false', onClick: () => setSelected(i) }, h('span', { class: 'mark' }, q.type === 'multi' ? '☐' : String.fromCharCode(65 + i)), h('span', { class: 'prose', html: md(o) })));
    body.append(...optionEls);
  } else if (q.type === 'tf') {
    optionEls = ['True', 'False'].map((t, i) => h('button', { class: 'option', type: 'button', 'aria-pressed': 'false', onClick: () => setSelected(i === 0) }, h('span', { class: 'mark' }, i === 0 ? 'T' : 'F'), t));
    selected = null;
    // for tf, selected holds a boolean; reuse styling by index
    optionEls.forEach((el, i) => el.addEventListener('click', () => optionEls.forEach((e2, k) => { const on = (k === 0) === (i === 0); e2.classList.toggle('selected', on); e2.setAttribute('aria-pressed', String(on)); })));
    body.append(...optionEls);
  } else {
    input = h('input', { type: 'text', class: 'short-input', placeholder: 'Type your answer', 'aria-label': 'Your answer', autocomplete: 'off', spellcheck: 'false', onKeydown: (e) => { if (e.key === 'Enter') check(); } });
    body.append(input);
  }

  function finish(correct, response) {
    final = true;
    checkBtn.hidden = true;
    if (hintBtn) hintBtn.disabled = true;
    optionEls.forEach((el) => { el.disabled = true; });
    if (!correct && opts.topicId && D.topics[opts.topicId]) feedback.appendChild(aiAssistWidget({ label: 'Ask AI to explain my mistake', build: () => buildExplainPrompt({ topic: D.topics[opts.topicId], q, response }) }));
    if (opts.onResult) opts.onResult({ correct, hintUsed, response });
  }

  function mark(correctSet, chosenSet) {
    optionEls.forEach((el, i) => {
      if (correctSet.has(i)) el.classList.add('correct');
      else if (chosenSet.has(i)) el.classList.add('incorrect');
    });
  }

  function explain(correct, extra) {
    const parts = [h('div', { class: `verdict ${correct ? 'ok' : 'bad'}` }, correct ? (hintUsed ? 'Correct (with a hint)' : 'Correct') : 'Not quite')];
    if (extra) parts.push(extra);
    parts.push(h('div', { class: 'prose', html: md(q.explain) }));
    setChildren(feedback, ...parts);
  }

  function check() {
    if (final) return;
    if (q.type === 'short') {
      const val = input.value.trim();
      if (!val) { setChildren(feedback, h('p', { class: 'muted' }, 'Type an answer first, or reveal the hint.')); return; }
      const auto = gradeQuestion(q, val).correct;
      input.disabled = true;
      checkBtn.hidden = true;
      const model = h('div', { class: 'model' }, h('strong', null, 'Model answer: '), h('span', { class: 'prose', html: md(q.modelAnswer) }));
      if (auto) { explain(true, model); finish(true, val); return; }
      setChildren(feedback, h('div', { class: 'verdict bad' }, 'Compare with the model answer'), model, h('div', { class: 'prose', html: md(q.explain) }),
        h('p', null, 'Short answers can be worded differently. Be honest: did your answer express the same idea?'),
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onClick: () => { feedback.querySelector('.verdict').textContent = 'Counted as correct'; feedback.querySelector('.verdict').className = 'verdict ok'; feedback.querySelector('.row').remove(); finish(true, val); } }, 'Yes, I had it'),
          h('button', { class: 'btn', type: 'button', onClick: () => { feedback.querySelector('.row').remove(); finish(false, val); } }, 'No, I missed it')));
      return;
    }
    let response;
    if (q.type === 'multi') response = [...selected];
    else if (q.type === 'tf') { const i = optionEls.findIndex((e) => e.classList.contains('selected')); response = i === -1 ? null : i === 0; }
    else response = selected;
    if (response === null || response === undefined || (Array.isArray(response) && !response.length)) { setChildren(feedback, h('p', { class: 'muted' }, 'Choose an answer first.')); return; }
    const res = gradeQuestion(q, response);
    if (q.type === 'tf') {
      const correctIdx = q.answer ? 0 : 1;
      const chosenIdx = response ? 0 : 1;
      mark(new Set([correctIdx]), new Set([chosenIdx]));
      explain(res.correct);
    } else {
      const correctSet = new Set(q.type === 'mcq' ? [q.answer] : q.answer);
      const chosen = new Set(q.type === 'mcq' ? [response] : response);
      mark(correctSet, chosen);
      const whys = [...chosen].filter((i) => !correctSet.has(i) && q.wrong && q.wrong[String(i)]).map((i) => h('p', { class: 'why-wrong' }, h('strong', null, `Why ${q.type === 'mcq' ? String.fromCharCode(65 + i) : 'that option'} is wrong: `), q.wrong[String(i)]));
      const missed = q.type === 'multi' ? [...correctSet].filter((i) => !chosen.has(i)) : [];
      if (missed.length) whys.push(h('p', { class: 'why-wrong' }, `You missed ${missed.length} correct option${missed.length > 1 ? 's' : ''}.`));
      explain(res.correct, whys.length ? h('div', null, whys) : null);
    }
    finish(res.correct, response);
  }

  const el = h('article', { class: 'question' },
    h('header', { class: 'q-head' },
      opts.index ? h('span', { class: 'q-num' }, `Question ${opts.index}${opts.total ? ` of ${opts.total}` : ''}`) : null,
      h('span', { class: 'badge' }, TYPE[q.type]), h('span', { class: 'badge soft' }, KIND[q.kind]), levelBadge(q.difficulty)),
    h('div', { class: 'prose q-prompt', html: md(q.prompt) }),
    q.code ? codeBlock({ lang: q.code.lang, code: q.code.code }) : null,
    body,
    h('div', { class: 'row' }, checkBtn, hintBtn),
    hintEl, feedback);
  return { el, focus: () => (input ? input.focus() : optionEls[0] && optionEls[0].focus()) };
}
