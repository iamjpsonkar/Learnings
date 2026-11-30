import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, act, state } from '../app.js';
import { buildPracticeSession } from '../engine/sessions.js';
import { weakTopics, targetDifficulty, suggestExercises } from '../engine/adaptive.js';
import { dueNowIds } from '../engine/srs.js';
import { recordSessionResult } from '../engine/recorder.js';
import { runQuestions } from '../ui/runner.js';
import { renderSummary } from '../ui/summary.js';
import { topicHref } from './shared.js';
import { toast } from '../ui/components.js';

const SCOPES = [['topics', 'Specific topics'], ['weak', 'My weak topics'], ['due', 'Topics due for revision'], ['random', 'Random topics'], ['all', 'Everything']];
const TYPES = [['mcq', 'Multiple choice'], ['tf', 'True / false'], ['multi', 'Select all'], ['short', 'Short answer']];
const KINDS = [['concept', 'Conceptual'], ['code', 'Code-based'], ['debug', 'Debugging'], ['scenario', 'Scenario']];

export async function practiceView(ctx) {
  ctx.setTitle('Practice');
  const st = state();
  const cfg = { scope: ctx.query.scope || (ctx.query.topic ? 'topics' : 'topics'), topicIds: new Set(ctx.query.topic ? [ctx.query.topic] : []), count: st.prefs.practiceLength, types: new Set(TYPES.map(([v]) => v)), kinds: new Set(KINDS.map(([v]) => v)), difficulty: 'auto' };
  if (ctx.query.scope === 'due') cfg.scope = 'due';
  const root = h('div', { class: 'view' });
  const stage = h('div');

  function setup() {
    const s = state();
    const weak = weakTopics(s, D.topics, 2);
    const due = dueNowIds(s, app.now());
    const topicBox = h('div', { class: 'topic-picker' }, D.categories.map((c) => h('fieldset', null, h('legend', null, c.title), D.list.filter((t) => t.category === c.id).map((t) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cfg.topicIds.has(t.id), onChange: (e) => { e.target.checked ? cfg.topicIds.add(t.id) : cfg.topicIds.delete(t.id); } }), h('span', null, t.title))))));
    const scopeHelp = h('p', { class: 'muted small' });
    const upd = () => { topicBox.hidden = cfg.scope !== 'topics'; scopeHelp.textContent = { topics: 'Pick one or more topics below.', weak: weak.length ? `${weak.length} topic(s) currently look weak: ${weak.slice(0, 3).map((w) => D.topics[w.topicId].title).join(', ')}.` : 'No weak topics detected yet. Answer more questions first, or pick topics.', due: due.length ? `${due.length} topic(s) are due for revision.` : 'Nothing is due for revision right now.', random: 'Four random topics.', all: 'Questions from every topic.' }[cfg.scope]; };
    const radio = (name, opts, key, onChange) => h('div', { class: 'seg wrap', role: 'radiogroup', 'aria-label': name }, opts.map(([v, l]) => h('button', { class: String(cfg[key]) === String(v) ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': String(String(cfg[key]) === String(v)), onClick: (e) => { cfg[key] = typeof v === 'number' ? v : v; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); if (onChange) onChange(); } }, l)));
    const multi = (name, opts, set) => h('div', { class: 'chips', role: 'group', 'aria-label': name }, opts.map(([v, l]) => h('button', { class: `chip${set.has(v) ? ' on' : ''}`, type: 'button', 'aria-pressed': String(set.has(v)), onClick: (e) => { if (set.has(v)) { if (set.size === 1) return toast('Keep at least one.', 'info'); set.delete(v); } else set.add(v); e.currentTarget.classList.toggle('on', set.has(v)); e.currentTarget.setAttribute('aria-pressed', String(set.has(v))); } }, l)));
    const startBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => start() }, 'Start practice');
    upd();
    setChildren(stage, 
      h('p', { class: 'lede' }, 'Build a session from the quiz banks. “Adaptive” difficulty aims each topic at your current level and moves up or down with your results; questions you missed come back sooner.'),
      h('section', { class: 'block' }, h('h2', null, 'What to practise'), radio('Scope', SCOPES, 'scope', upd), scopeHelp, topicBox),
      h('section', { class: 'block' }, h('h2', null, 'How'),
        h('label', { class: 'field' }, h('span', null, 'Questions'), radio('Number of questions', [[5, '5'], [10, '10'], [15, '15'], [20, '20']], 'count')),
        h('label', { class: 'field' }, h('span', null, 'Difficulty'), radio('Difficulty', [['auto', 'Adaptive'], ['any', 'Any'], [1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']], 'difficulty')),
        h('div', { class: 'field' }, h('span', null, 'Question formats'), multi('Question formats', TYPES, cfg.types)),
        h('div', { class: 'field' }, h('span', null, 'Styles'), multi('Question styles', KINDS, cfg.kinds))),
      h('div', { class: 'row' }, startBtn));
  }

  function start(override) {
    const c = override || { scope: cfg.scope, topicIds: [...cfg.topicIds], count: cfg.count, types: [...cfg.types], kinds: [...cfg.kinds], difficulty: cfg.difficulty };
    if (c.scope === 'topics' && !c.topicIds.length) return toast('Choose at least one topic.', 'warn');
    const session = buildPracticeSession(state(), D.topics, c, Math.random, app.now());
    if (!session.questions.length) return toast('No questions match that selection. Try other formats, a different difficulty or scope.', 'warn');
    setChildren(stage, h('h2', null, `Practice: ${session.questions.length} question${session.questions.length === 1 ? '' : 's'}`), runQuestions(session.questions, {
      source: 'practice', topicTitle: (id) => D.topics[id].title,
      onDone: (answers) => {
        act((s) => recordSessionResult(s, { mode: 'practice', total: answers.length, correct: answers.filter((a) => a.correct).length, topics: session.topics }, app.now()));
        const missedTopics = [...new Set(answers.filter((a) => !a.correct).map((a) => a.topicId))];
        const extra = missedTopics.slice(0, 2).flatMap((id) => suggestExercises(state(), D.topics[id], D.topics[id], 1).map((ex) => ({ id, ex })));
        const view = h('div', null, renderSummary(answers, { actions: [
          answers.some((a) => !a.correct) ? h('button', { class: 'btn primary', type: 'button', onClick: () => start({ scope: 'topics', topicIds: missedTopics, count: Math.min(10, answers.length), difficulty: 'auto', types: [...cfg.types], kinds: [...cfg.kinds] }) }, 'Practise the weak topics') : null,
          h('button', { class: 'btn', type: 'button', onClick: setup }, 'New session')] }),
        extra.length ? h('section', { class: 'block' }, h('h3', null, 'Recommended next'), h('ul', { class: 'plain' }, extra.map(({ id, ex }) => h('li', null, h('a', { href: `#/topic/${id}?tab=exercises` }, `${D.topics[id].title}: ${ex.title}`), h('span', { class: 'muted' }, ' (exercise)')))), missedTopics.map((id) => h('p', { class: 'muted small' }, `Target difficulty for ${D.topics[id].title} is now ${['', 'beginner', 'intermediate', 'advanced'][targetDifficulty(state(), D.topics[id])]}. `, h('a', { href: topicHref(id) }, 'Re-read the lesson')))) : null);
        setChildren(stage, view);
      },
    }));
  }
  root.append(h('h1', null, 'Practice mode'), stage);
  setup();
  return root;
}
