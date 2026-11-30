// Exercise card: attempt first (scratchpad persisted locally), progressive hints, a solution that stays locked until
// the learner has tried (typed something, used a hint, or explicitly chosen to give up), then a self-check checklist.
import { h, setChildren } from '../core/dom.js';
import { md, mdNode, renderBlocks, codeBlock } from './blocks.js';
import { levelBadge, confirmDialog } from './components.js';
import { app, act } from '../app.js';
import { itemKey } from '../engine/mastery.js';
import { saveNote, recordExercise } from '../engine/recorder.js';
import { saveChecks } from '../engine/recorder.js';
import { debounce } from '../core/util.js';

const KIND = { concept: 'Concept', code: 'Code', debug: 'Debugging', scenario: 'Scenario', design: 'Design', implementation: 'Implementation' };

export function renderExercise(ex, topicId, { onChange } = {}) {
  const key = itemKey(topicId, 'e', ex.id);
  const noteKey = `${topicId}/${ex.id}`;
  const st = () => app.store.get();
  const item = () => st().items[key] || {};
  let hintsShown = 0;
  let unlocked = false;

  const pad = h('textarea', { class: 'scratch', rows: 8, spellcheck: 'false', placeholder: ex.kind === 'design' || ex.kind === 'concept' ? 'Write your answer or notes here (saved only in this browser)…' : 'Write your solution here (saved only in this browser)…', 'aria-label': `Your attempt for ${ex.title}` });
  pad.value = st().notes[noteKey] || '';
  pad.addEventListener('input', debounce(() => { act((s) => saveNote(s, noteKey, pad.value)); updateLock(); }, 400));
  const hintList = h('div', { class: 'hints' });
  const hintBtn = h('button', { class: 'btn small', type: 'button', onClick: () => {
    hintsShown++;
    hintList.appendChild(h('p', { class: 'hint' }, h('strong', null, `Hint ${hintsShown}: `), ex.hints[hintsShown - 1]));
    hintBtn.textContent = hintsShown < ex.hints.length ? `Show hint ${hintsShown + 1} of ${ex.hints.length}` : 'No more hints';
    hintBtn.disabled = hintsShown >= ex.hints.length;
    updateLock();
  } }, `Show hint 1 of ${ex.hints.length}`);
  const solutionBox = h('div', { class: 'solution', hidden: true });
  const lockMsg = h('p', { class: 'muted' });
  const solBtn = h('button', { class: 'btn', type: 'button', onClick: async () => {
    if (!unlocked) {
      const ok = await confirmDialog('You have not written an attempt or used a hint yet. Trying first is how the concept sticks. Show the solution anyway?', { okText: 'Show solution', title: 'Give it a try first?' });
      if (!ok) return;
      unlocked = true;
    }
    solutionBox.hidden = false;
    solBtn.hidden = true;
    setChildren(solutionBox, h('h4', null, 'Solution'), renderBlocks(ex.solution, {}), h('h4', null, 'Why it works'), mdNode(ex.explanation), ex.extra ? h('div', { class: 'callout tip' }, h('div', { class: 'callout-title' }, 'Additional challenge'), mdNode(ex.extra)) : null);
  } }, 'Show solution');
  function updateLock() {
    unlocked = unlocked || pad.value.trim().length > 15 || hintsShown > 0;
    lockMsg.textContent = unlocked ? 'Solution unlocked. Compare your attempt with it.' : 'The solution unlocks once you have written an attempt or used a hint.';
  }

  const checks = (item().checks || []).slice();
  const checkEls = ex.checklist.map((c, i) => {
    const cb = h('input', { type: 'checkbox', checked: !!checks[i], onChange: () => { checks[i] = cb.checked; act((s) => saveChecks(s, key, ex.checklist.map((_, k) => !!checks[k]))); } });
    return h('label', { class: 'check' }, cb, h('span', { class: 'prose', html: md(c) }));
  });
  const status = h('span', { class: 'badge' });
  const paint = () => { const it = item(); status.className = `badge ${it.done ? 'ok' : it.last === 'bad' ? 'bad' : 'soft'}`; status.textContent = it.done ? 'Solved' : it.last === 'bad' ? 'Needs another try' : 'Not attempted'; };
  const solved = h('button', { class: 'btn primary', type: 'button', onClick: () => {
    const all = ex.checklist.every((_, i) => !!checks[i]);
    if (!all) { lockMsg.textContent = 'Tick every checklist item you have genuinely verified, or choose "Needs another try".'; return; }
    act((s) => recordExercise(s, topicId, ex.id, true, app.now())); paint(); if (onChange) onChange();
  } }, 'Mark as solved');
  const retry = h('button', { class: 'btn', type: 'button', onClick: () => { act((s) => recordExercise(s, topicId, ex.id, false, app.now())); paint(); if (onChange) onChange(); } }, 'Needs another try (add to revision)');

  paint(); updateLock();
  return h('article', { class: 'exercise' },
    h('header', { class: 'ex-head' }, h('h3', null, ex.title), levelBadge(ex.difficulty), h('span', { class: 'badge soft' }, KIND[ex.kind]), status),
    h('p', null, h('strong', null, 'Objective: '), ex.objective),
    h('p', { class: 'chips-static' }, ex.concepts.map((c) => h('span', { class: 'chip static' }, c))),
    mdNode(ex.statement),
    ex.starter ? codeBlock({ lang: ex.starter.lang, code: ex.starter.code, caption: 'Starter code' }) : null,
    h('label', { class: 'field block' }, h('span', null, 'Your attempt'), pad),
    h('div', { class: 'row' }, hintBtn), hintList,
    h('details', { class: 'expand' }, h('summary', null, 'Expected outcome'), mdNode(ex.expected)),
    h('fieldset', { class: 'checklist' }, h('legend', null, 'Self-check'), ...checkEls),
    lockMsg, h('div', { class: 'row' }, solBtn, solved, retry), solutionBox);
}
