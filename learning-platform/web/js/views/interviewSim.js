import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, act, state } from '../app.js';
import { buildInterviewSession } from '../engine/sessions.js';
import { recordInterview, recordSessionResult } from '../engine/recorder.js';
import { renderInterviewCard, RESULT_TEXT } from '../ui/interview.js';
import { progressBar, stat, toast } from '../ui/components.js';
import { itemKey } from '../engine/mastery.js';
import { topicHref } from './shared.js';

const SCOPES = [['mixed', 'Mixed subjects'], ['topics', 'By topic'], ['level', 'By difficulty'], ['missed', 'Questions I got wrong']];
const TYPES = [['conceptual', 'Conceptual'], ['coding', 'Coding'], ['scenario', 'Scenario'], ['debugging', 'Debugging']];

export async function interviewView(ctx) {
  ctx.setTitle('Interview simulator');
  const cfg = { scope: ctx.query.topic ? 'topics' : 'mixed', topicIds: new Set(ctx.query.topic ? [ctx.query.topic] : []), level: 0, count: 5, types: new Set(TYPES.map(([v]) => v)) };
  const root = h('div', { class: 'view narrow' });
  const stage = h('div');

  function stats() {
    const s = state();
    let attempted = 0; let good = 0; let missed = 0;
    for (const t of D.list) for (const q of t.interview) { const it = s.items[itemKey(t.id, 'i', q.id)]; if (it && it.att) { attempted++; if (it.last === 'good') good++; else if (it.last === 'bad' || it.last === 'partial') missed++; } }
    return { attempted, good, missed, total: D.list.reduce((n, t) => n + t.interview.length, 0) };
  }

  function setup() {
    const s = stats();
    const seg = (key, opts, after) => h('div', { class: 'seg wrap', role: 'radiogroup' }, opts.map(([v, l]) => h('button', { class: String(cfg[key]) === String(v) ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': String(String(cfg[key]) === String(v)), onClick: (e) => { cfg[key] = v; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); if (after) after(); } }, l)));
    const topicBox = h('div', { class: 'topic-picker' }, D.categories.map((c) => h('fieldset', null, h('legend', null, c.title), D.list.filter((t) => t.category === c.id).map((t) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cfg.topicIds.has(t.id), onChange: (e) => (e.target.checked ? cfg.topicIds.add(t.id) : cfg.topicIds.delete(t.id)) }), h('span', null, t.title))))));
    const levelBox = h('label', { class: 'field' }, h('span', null, 'Difficulty'), seg('level', [[1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']]));
    const upd = () => { topicBox.hidden = cfg.scope !== 'topics'; levelBox.hidden = cfg.scope !== 'level'; };
    if (cfg.scope === 'level' && !cfg.level) cfg.level = 1;
    setChildren(stage, 
      h('p', { class: 'lede' }, 'Practise like the real thing: one question at a time, answer first, then compare with the model answer, tick the key points you hit, and handle the follow-ups an interviewer would ask.'),
      h('div', { class: 'stats' }, stat('Attempted', `${s.attempted}/${s.total}`), stat('Answered well', s.good), stat('To revisit', s.missed)),
      h('section', { class: 'block' }, h('h2', null, 'Set up your interview'), h('label', { class: 'field' }, h('span', null, 'Format'), seg('scope', SCOPES, () => { if (cfg.scope === 'level' && !cfg.level) cfg.level = 1; upd(); })), topicBox, levelBox,
        h('label', { class: 'field' }, h('span', null, 'Questions'), seg('count', [[3, '3'], [5, '5'], [8, '8'], [12, '12']])),
        h('div', { class: 'field' }, h('span', null, 'Question types'), h('div', { class: 'chips', role: 'group' }, TYPES.map(([v, l]) => h('button', { class: `chip${cfg.types.has(v) ? ' on' : ''}`, type: 'button', 'aria-pressed': String(cfg.types.has(v)), onClick: (e) => { if (cfg.types.has(v)) { if (cfg.types.size === 1) return; cfg.types.delete(v); } else cfg.types.add(v); e.currentTarget.classList.toggle('on', cfg.types.has(v)); e.currentTarget.setAttribute('aria-pressed', String(cfg.types.has(v))); } }, l))))),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => start({ scope: cfg.scope, topicIds: [...cfg.topicIds], level: cfg.scope === 'level' ? cfg.level : 0, count: cfg.count, types: [...cfg.types] }) }, 'Start interview')));
    upd();
  }

  function start(c) {
    if (c.scope === 'topics' && !c.topicIds.length) return toast('Choose at least one topic.', 'warn');
    const session = buildInterviewSession(state(), D.topics, c);
    if (!session.questions.length) return toast(c.scope === 'missed' ? 'You have no missed questions yet. Nice, or try a mock interview first.' : 'No questions match that selection.', 'warn');
    const results = [];
    let i = 0;
    const draw = () => {
      const { topicId, q } = session.questions[i];
      const card = renderInterviewCard(q, { topicId, topicTitle: D.topics[topicId].title, showTimer: state().prefs.interviewTimer, onResult: (r) => {
        act((s) => recordInterview(s, topicId, q.id, r, app.now()));
        results.push({ topicId, q, r });
        const last = i === session.questions.length - 1;
        card.el.appendChild(h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onClick: () => { if (last) done(); else { i++; draw(); } } }, last ? 'Finish interview' : 'Next question')));
      } });
      setChildren(stage, progressBar(i, session.questions.length, 'Interview progress'), h('p', { class: 'muted small' }, `Question ${i + 1} of ${session.questions.length}`), card.el);
    };
    const done = () => {
      const good = results.filter((x) => x.r === 'good').length;
      act((s) => recordSessionResult(s, { mode: 'interview', total: results.length, correct: good, topics: [...new Set(results.map((x) => x.topicId))] }, app.now()));
      const missed = results.filter((x) => x.r !== 'good');
      setChildren(stage, h('section', { class: 'summary' }, h('h2', null, 'Interview complete'),
        h('div', { class: 'stats' }, stat('Strong', good), stat('Partial', results.filter((x) => x.r === 'partial').length), stat('Needs work', results.filter((x) => x.r === 'bad').length)),
        h('ul', { class: 'result-list' }, results.map((x) => h('li', null, h('span', { class: `verdict ${x.r === 'good' ? 'ok' : x.r === 'partial' ? 'mid' : 'bad'}` }, RESULT_TEXT[x.r]), ' ', x.q.question.length > 120 ? `${x.q.question.slice(0, 120)}…` : x.q.question, ' ', h('a', { href: topicHref(x.topicId, { tab: 'interview' }) }, D.topics[x.topicId].title)))),
        h('p', { class: 'muted' }, 'Questions you missed are in your revision queue. Replaying them is the fastest way to turn them into strengths.'),
        h('div', { class: 'row' }, missed.length ? h('button', { class: 'btn primary', type: 'button', onClick: () => start({ scope: 'missed', topicIds: [], level: 0, count: 8, types: [...cfg.types] }) }, 'Replay questions I missed') : null, h('button', { class: 'btn', type: 'button', onClick: setup }, 'New interview'))));
    };
    draw();
  }

  root.append(h('h1', null, 'Interview simulator'), stage);
  setup();
  return root;
}
