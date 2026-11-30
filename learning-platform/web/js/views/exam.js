// Timed exam mode: a fair sample of questions, no feedback while answering, graded together when you submit (or time runs out).
// Results are saved once, at submit (engine/exam.js). An unfinished exam survives a reload in this tab (sessionStorage).
import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, act, state } from '../app.js';
import { buildExam, gradeExam, recordExam, overrideShortAnswer, isAnswered, timeLeftSec, fmtClock, saveInProgress, loadInProgress, clearInProgress, EXAM_SIZES, defaultLimitSec, SECONDS_PER_QUESTION } from '../engine/exam.js';
import { renderExamQuestion } from '../ui/examQuestion.js';
import { answerText } from '../ui/summary.js';
import { md } from '../ui/blocks.js';
import { liveInterval } from '../ui/demos/kit.js';
import { confirmDialog, progressBar, stat, toast } from '../ui/components.js';
import { topicHref } from './shared.js';
import { aiAssistWidget } from '../ui/aiAssist.js';
import { buildExplainPrompt } from '../ai/assist.js';
import { log } from '../core/log.js';

const TYPES = [['mcq', 'Choose one'], ['tf', 'True / false'], ['multi', 'Select all'], ['short', 'Short answer']];
const LIMITS_MIN = [0, 15, 30, 45, 60];
const store = () => { try { return window.sessionStorage; } catch { return null; } };

function responseText(q, r) {
  if (r === null || r === undefined) return 'No answer';
  if (q.type === 'mcq') return q.options[r];
  if (q.type === 'multi') return r.map((i) => q.options[i]).join(' • ');
  if (q.type === 'tf') return r ? 'True' : 'False';
  return String(r);
}

export async function examView(ctx) {
  ctx.setTitle('Exam');
  const cfg = { scope: ctx.query.topic ? 'topics' : 'all', topicIds: new Set(ctx.query.topic ? [ctx.query.topic] : []), count: 20, limitMin: 0, types: new Set(TYPES.map(([v]) => v)), difficulty: 'any' };
  const root = h('div', { class: 'view' });
  const stage = h('div');
  let stopTimer = null;
  let removeKeys = () => {};
  ctx.onCleanup(() => { if (stopTimer) stopTimer(); });
  const stopClock = () => { if (stopTimer) { stopTimer(); stopTimer = null; } };

  // ------------------------------------------------------------------ setup
  function setup() {
    stopClock();
    const resume = store() && loadInProgress(store(), Date.now());
    const seg = (name, items, key, after) => h('div', { class: 'seg wrap', role: 'radiogroup', 'aria-label': name }, items.map(([v, l]) => h('button', { class: String(cfg[key]) === String(v) ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': String(String(cfg[key]) === String(v)), onClick: (e) => { cfg[key] = v; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); if (after) after(); } }, l)));
    const topicBox = h('div', { class: 'topic-picker' }, D.categories.map((c) => h('fieldset', null, h('legend', null, c.title), D.list.filter((t) => t.category === c.id).map((t) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cfg.topicIds.has(t.id), onChange: (e) => (e.target.checked ? cfg.topicIds.add(t.id) : cfg.topicIds.delete(t.id)) }), h('span', null, t.title))))));
    const upd = () => { topicBox.hidden = cfg.scope !== 'topics'; limitNote.textContent = cfg.limitMin ? `${cfg.limitMin} minutes in total.` : `Default: ${SECONDS_PER_QUESTION} seconds per question, so ${Math.round(defaultLimitSec(cfg.count) / 60)} minutes for ${cfg.count} questions.`; };
    const limitNote = h('p', { class: 'muted small' });
    const types = h('div', { class: 'chips', role: 'group', 'aria-label': 'Question formats' }, TYPES.map(([v, l]) => h('button', { class: 'chip on', type: 'button', 'aria-pressed': 'true', onClick: (e) => { if (cfg.types.has(v)) { if (cfg.types.size === 1) return toast('Keep at least one format.', 'info'); cfg.types.delete(v); } else cfg.types.add(v); e.currentTarget.classList.toggle('on', cfg.types.has(v)); e.currentTarget.setAttribute('aria-pressed', String(cfg.types.has(v))); } }, l)));
    const past = state().exams.slice(-3).reverse();
    setChildren(stage,
      resume ? h('div', { class: 'callout warn' }, h('div', { class: 'callout-title' }, 'You have an unfinished exam'), h('p', null, `${fmtClock(timeLeftSec(resume.startedAt, resume.limitSec, Date.now()))} left. The clock kept running while you were away.`), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => runExam(resume) }, 'Resume exam'), h('button', { class: 'btn', type: 'button', onClick: () => { clearInProgress(store()); setup(); } }, 'Discard it'))) : null,
      h('p', { class: 'lede' }, 'A mock test under time pressure. You see no hints and no right or wrong feedback until you submit; you can change answers, flag questions and jump around. Questions are a fair random sample, not tuned to your weak spots. Questions you answer wrongly join your revision queue.'),
      past.length ? h('p', { class: 'muted' }, `Recent: ${past.map((e) => `${e.percent}% (${e.correct}/${e.total})`).join(' · ')}. `, h('a', { href: '#/dashboard' }, 'See history')) : null,
      h('section', { class: 'block' }, h('h2', null, 'Set up your exam'),
        h('label', { class: 'field' }, h('span', null, 'What to examine'), seg('Scope', [['all', 'Everything'], ['topics', 'Selected topics']], 'scope', upd)), topicBox,
        h('label', { class: 'field' }, h('span', null, 'Questions'), seg('Number of questions', EXAM_SIZES.map((n) => [n, String(n)]), 'count', upd)),
        h('label', { class: 'field' }, h('span', null, 'Time limit'), seg('Time limit', LIMITS_MIN.map((m) => [m, m ? `${m} min` : 'Default']), 'limitMin', upd), limitNote),
        h('label', { class: 'field' }, h('span', null, 'Difficulty'), seg('Difficulty', [['any', 'Any'], [1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']], 'difficulty')),
        h('div', { class: 'field' }, h('span', null, 'Question formats'), types)),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => start() }, 'Start exam')));
    upd();
  }

  function start() {
    if (cfg.scope === 'topics' && !cfg.topicIds.size) return toast('Choose at least one topic.', 'warn');
    const diff = cfg.difficulty === 'any' ? 'any' : Number(cfg.difficulty);
    const exam = buildExam(state(), D.topics, { scope: cfg.scope, topicIds: [...cfg.topicIds], count: cfg.count, types: [...cfg.types], difficulty: diff, limitSec: cfg.limitMin ? cfg.limitMin * 60 : 0 }, Math.random, app.now());
    if (!exam.items.length) return toast('No questions match that selection.', 'warn');
    log.info('exam.started', { questions: exam.items.length, limitSec: exam.limitSec });
    runExam({ keys: exam.items.map((it) => ({ topicId: it.topicId, qid: it.q.id })), responses: exam.items.map(() => null), flagged: [], startedAt: Date.now(), limitSec: exam.limitSec, current: 0 });
  }

  // ------------------------------------------------------------------ taking the exam
  function runExam(snap) {
    const items = snap.keys.map(({ topicId, qid }) => ({ topicId, q: D.topics[topicId] && D.topics[topicId].quiz.find((x) => x.id === qid) })).filter((it) => it.q);
    if (items.length !== snap.keys.length) { clearInProgress(store()); toast('That exam referred to questions that no longer exist; starting fresh.', 'warn'); return setup(); }
    const responses = snap.responses.slice();
    const flagged = new Set(snap.flagged);
    let current = Math.min(snap.current || 0, items.length - 1);
    let submitted = false;
    const persist = () => { if (store() && !submitted) saveInProgress(store(), { keys: snap.keys, responses, flagged: [...flagged], startedAt: snap.startedAt, limitSec: snap.limitSec, current }); };

    const timer = h('div', { class: 'exam-timer', 'aria-hidden': 'true' });
    const live = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
    const nav = h('div', { class: 'exam-nav', role: 'group', 'aria-label': 'Question navigator' });
    const qHost = h('div');
    const comps = items.map((it, i) => renderExamQuestion(it.q, { index: i + 1, total: items.length, initial: responses[i], onChange: (r) => { responses[i] = r; paintNav(); persist(); } }));
    const prev = h('button', { class: 'btn', type: 'button', onClick: () => go(current - 1) }, '← Previous');
    const next = h('button', { class: 'btn', type: 'button', onClick: () => go(current + 1) }, 'Next →');
    const flagBtn = h('button', { class: 'btn small', type: 'button', 'aria-pressed': 'false', onClick: () => { flagged.has(current) ? flagged.delete(current) : flagged.add(current); paintNav(); persist(); } }, '⚑ Flag for review');
    const submit = h('button', { class: 'btn primary', type: 'button', onClick: () => finish(false) }, 'Submit exam');
    const answeredCount = h('span', { class: 'muted' });

    function paintNav() {
      setChildren(nav, items.map((it, i) => h('button', { class: `nav-q${i === current ? ' cur' : ''}${isAnswered(it.q, responses[i]) ? ' done' : ''}${flagged.has(i) ? ' flag' : ''}`, type: 'button', 'aria-label': `Question ${i + 1}${isAnswered(it.q, responses[i]) ? ', answered' : ', not answered'}${flagged.has(i) ? ', flagged' : ''}`, 'aria-current': i === current ? 'true' : null, onClick: () => go(i) }, String(i + 1))));
      flagBtn.setAttribute('aria-pressed', String(flagged.has(current)));
      flagBtn.classList.toggle('on', flagged.has(current));
      answeredCount.textContent = `${items.filter((it, i) => isAnswered(it.q, responses[i])).length} of ${items.length} answered${flagged.size ? `, ${flagged.size} flagged` : ''}`;
      prev.disabled = current === 0;
      next.disabled = current === items.length - 1;
    }
    function go(i) {
      current = Math.max(0, Math.min(items.length - 1, i));
      setChildren(qHost, comps[current].el);
      paintNav();
      persist();
    }
    let warned = new Set();
    function tick() {
      const left = timeLeftSec(snap.startedAt, snap.limitSec, Date.now());
      timer.textContent = fmtClock(left);
      timer.classList.toggle('low', left <= 60);
      for (const mark of [300, 60]) if (left <= mark && left > 0 && !warned.has(mark)) { warned.add(mark); live.textContent = `${mark === 300 ? 'Five minutes' : 'One minute'} left.`; }
      if (left <= 0) finish(true);
    }

    async function finish(timedOut) {
      if (submitted) return;
      const unanswered = items.filter((it, i) => !isAnswered(it.q, responses[i])).length;
      if (!timedOut && unanswered > 0) {
        const ok = await confirmDialog(`${unanswered} question${unanswered === 1 ? ' is' : 's are'} unanswered and will count as wrong. Submit anyway?`, { okText: 'Submit', title: 'Submit the exam?' });
        if (!ok) return;
      }
      if (submitted) return;
      submitted = true;
      stopClock();
      removeKeys();
      clearInProgress(store());
      const graded = gradeExam(items, responses);
      const durationSec = Math.min(snap.limitSec, (Date.now() - snap.startedAt) / 1000);
      const entry = act((s) => recordExam(s, graded, { durationSec, limitSec: snap.limitSec, timedOut }, app.now()));
      log.info('exam.submitted', { total: graded.total, correct: graded.correct, unanswered: graded.unanswered, timedOut });
      results(graded, entry, timedOut);
    }

    setChildren(stage, h('div', { class: 'exam-bar' }, h('div', { class: 'exam-clock' }, h('span', { class: 'muted small' }, 'Time left'), timer), answeredCount, h('div', { class: 'row' }, flagBtn, submit)), live, nav, qHost, h('div', { class: 'row between' }, prev, next));
    // Arrow keys move between questions anywhere on the page while an exam is running (not while typing or a dialog is open).
    const onKey = (e) => {
      if (submitted || !stage.isConnected || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); }
    };
    document.addEventListener('keydown', onKey);
    ctx.onCleanup(() => document.removeEventListener('keydown', onKey));
    removeKeys = () => document.removeEventListener('keydown', onKey);
    go(current);
    tick();
    stopTimer = liveInterval(stage, tick, 1000);
  }

  // ------------------------------------------------------------------ results and review
  function results(graded, entry, timedOut) {
    const wrongTopics = Object.entries(graded.perTopic).filter(([, v]) => v.correct < v.total).map(([id]) => id);
    const rows = graded.perQuestion.map((r, i) => ({ ...r, i }));
    let filter = 'wrong';
    const list = h('div', { class: 'exam-review' });
    const draw = () => {
      const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'wrong' ? !r.correct : !r.answered));
      setChildren(list, shown.length ? shown.map((r) => {
        const status = r.correct ? 'ok' : r.answered ? 'bad' : 'mid';
        const override = r.q.type === 'short' && r.answered && !r.correct ? h('button', { class: 'btn small', type: 'button', onClick: () => { act((s) => overrideShortAnswer(s, entry.id, r.topicId, r.q.id, true)); graded.perQuestion[r.i].correct = true; graded.correct += 1; graded.percent = Math.round((graded.correct / graded.total) * 100); graded.perTopic[r.topicId].correct += 1; toast('Counted as correct. Short answers are graded by keyword, so wording can differ.', 'info'); results(graded, state().exams.find((x) => x.id === entry.id) || entry, timedOut); } }, 'My answer was right') : null;
        return h('details', { class: 'expand review-item', open: !r.correct },
          h('summary', null, h('span', { class: `verdict ${status}` }, r.correct ? '✓' : r.answered ? '✗' : '–'), ' ', `Q${r.i + 1}. `, h('span', { html: md(r.q.prompt.length > 150 ? `${r.q.prompt.slice(0, 150)}…` : r.q.prompt) })),
          h('div', { class: 'expand-body' }, h('p', null, h('strong', null, 'Your answer: '), responseText(r.q, r.response)), h('p', null, h('strong', null, 'Correct answer: '), answerText(r.q)), h('div', { class: 'prose', html: md(r.q.explain) }), h('div', { class: 'row' }, h('a', { class: 'btn small', href: topicHref(r.topicId) }, `Review: ${D.topics[r.topicId].title}`), override), r.answered && !r.correct ? aiAssistWidget({ label: 'Ask AI to explain my mistake', build: () => buildExplainPrompt({ topic: D.topics[r.topicId], q: r.q, response: r.response }) }) : null));
      }) : h('p', { class: 'muted' }, filter === 'wrong' ? 'Nothing wrong. Well done.' : 'None.'));
    };
    const tabs = h('div', { class: 'seg wrap', role: 'radiogroup', 'aria-label': 'Filter questions' }, [['wrong', `Wrong (${rows.filter((r) => !r.correct).length})`], ['unanswered', `Unanswered (${graded.unanswered})`], ['all', `All (${rows.length})`]].map(([v, l]) => h('button', { class: v === filter ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': String(v === filter), onClick: (e) => { filter = v; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); draw(); } }, l)));
    draw();
    setChildren(stage, h('section', { class: 'summary' }, h('h2', null, timedOut ? 'Time is up' : 'Exam submitted'),
      h('div', { class: 'stats' }, stat('Score', `${graded.percent}%`), stat('Correct', `${graded.correct}/${graded.total}`), stat('Unanswered', graded.unanswered), stat('Time used', `${fmtClock(entry.durationSec)} of ${fmtClock(entry.limitSec)}`)),
      h('p', { class: graded.percent >= 80 ? 'verdict ok' : graded.percent >= 50 ? 'verdict mid' : 'verdict bad' }, graded.percent >= 80 ? 'Strong result.' : graded.percent >= 50 ? 'Decent, with gaps.' : 'These topics need more work.'),
      h('p', { class: 'muted' }, 'Questions you answered wrongly were added to your revision queue; unanswered ones were not recorded as failures.'),
      h('div', { class: 'break' }, h('h3', null, 'By topic'), ...Object.entries(graded.perTopic).sort((a, b) => a[1].correct / a[1].total - b[1].correct / b[1].total).map(([id, v]) => h('div', { class: 'break-row' }, h('a', { href: topicHref(id) }, D.topics[id].title), progressBar(v.correct, v.total, `${D.topics[id].title} score`), h('span', { class: 'num' }, `${v.correct}/${v.total}`)))),
      h('div', { class: 'row' }, wrongTopics.length ? h('a', { class: 'btn primary', href: `#/practice?topic=${wrongTopics[0]}` }, 'Practise your weakest topic') : null, h('a', { class: 'btn', href: '#/revision' }, 'Revision queue'), h('button', { class: 'btn', type: 'button', onClick: setup }, 'New exam')),
      h('h3', null, 'Review'), tabs, list));
    window.scrollTo(0, 0);
  }

  root.append(h('h1', null, 'Exam mode'), stage);
  setup();
  return root;
}
