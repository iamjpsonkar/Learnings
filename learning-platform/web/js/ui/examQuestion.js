// A question as shown in exam mode: answer without any feedback, change your mind freely, clear it, move on.
// Kept separate from ui/question.js (instant feedback + hints) so the quiz, practice and revision flows are untouched.
import { h } from '../core/dom.js';
import { md, codeBlock } from './blocks.js';

const TYPE = { mcq: 'Choose one', multi: 'Select all that apply', tf: 'True or false', short: 'Short answer' };

/** opts: { index, total, initial, onChange(response|null) } -> { el, getResponse() } */
export function renderExamQuestion(q, { index, total, initial = null, onChange = () => {} } = {}) {
  let response = initial;
  const optionEls = [];
  const body = h('div', { class: 'q-body' });
  let input = null;

  const emit = () => { paint(); onChange(response); };
  function paint() {
    optionEls.forEach((el, i) => {
      const on = q.type === 'multi' ? Array.isArray(response) && response.includes(i) : q.type === 'tf' ? response === (i === 0) : response === i;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-pressed', String(on));
    });
    if (input && input.value !== (response || '')) input.value = response || '';
  }

  if (q.type === 'mcq' || q.type === 'multi') {
    q.options.forEach((o, i) => {
      const b = h('button', { class: 'option', type: 'button', 'aria-pressed': 'false', onClick: () => {
        if (q.type === 'multi') { const set = new Set(Array.isArray(response) ? response : []); set.has(i) ? set.delete(i) : set.add(i); response = [...set].sort((a, c) => a - c); if (!response.length) response = null; } else response = i;
        emit();
      } }, h('span', { class: 'mark' }, q.type === 'multi' ? '☐' : String.fromCharCode(65 + i)), h('span', { class: 'prose', html: md(o) }));
      optionEls.push(b);
      body.appendChild(b);
    });
  } else if (q.type === 'tf') {
    ['True', 'False'].forEach((t, i) => {
      const b = h('button', { class: 'option', type: 'button', 'aria-pressed': 'false', onClick: () => { response = i === 0; emit(); } }, h('span', { class: 'mark' }, i === 0 ? 'T' : 'F'), t);
      optionEls.push(b);
      body.appendChild(b);
    });
  } else {
    input = h('input', { type: 'text', class: 'short-input', placeholder: 'Type your answer', 'aria-label': 'Your answer', autocomplete: 'off', spellcheck: 'false', onInput: (e) => { response = e.target.value.trim() ? e.target.value : null; onChange(response); } });
    body.appendChild(input);
  }

  const clear = h('button', { class: 'btn small ghost', type: 'button', onClick: () => { response = null; emit(); } }, 'Clear answer');
  const el = h('article', { class: 'question exam-q' },
    h('header', { class: 'q-head' }, h('span', { class: 'q-num' }, `Question ${index} of ${total}`), h('span', { class: 'badge' }, TYPE[q.type])),
    h('div', { class: 'prose q-prompt', html: md(q.prompt) }),
    q.code ? codeBlock({ lang: q.code.lang, code: q.code.code }) : null,
    body, h('div', { class: 'row' }, clear));
  paint();
  return { el, getResponse: () => response };
}
