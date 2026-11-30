import { h } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, state, act } from '../app.js';
import { recommend, overallProgress, nextInPath } from '../engine/adaptive.js';
import { revisionBuckets } from '../engine/srs.js';
import { progressBar } from '../ui/components.js';
import { topicHref } from './shared.js';
import { goalProgress, streak } from '../engine/activity.js';
import { goalRing } from '../ui/goalRing.js';
import { ymd } from '../core/util.js';

const ACTION = { revise: 'Revise', practice: 'Practise', continue: 'Continue', start: 'Start', prereq: 'Learn first' };
const CYCLE = [['Learn', '#/topics'], ['Practice', '#/practice'], ['Test', '#/interview'], ['Find weak spots', '#/dashboard'], ['Revise', '#/revision'], ['Retest', '#/practice?scope=due'], ['Master', '#/map']];

export function pathProgress(st, path) {
  const done = path.topics.filter((id) => st.topics[id] && st.topics[id].status === 'completed').length;
  return { done, total: path.topics.length };
}

export async function homeView(ctx) {
  ctx.setTitle('');
  const st = state();
  const recs = recommend(st, D.catalog, D.topics, app.now(), 5);
  const prog = overallProgress(st, D.topics);
  const b = revisionBuckets(st, app.now());
  const due = b.overdue.length + b.today.length;
  const touched = Object.keys(st.topics).length > 0;
  const pathSel = st.prefs.pathId && D.pathById[st.prefs.pathId];
  const nxt = pathSel ? nextInPath(st, pathSel, D.topics) : null;

  const hero = h('header', { class: 'hero' },
    h('p', { class: 'eyebrow' }, 'Learn · Practice · Test · Revise · Master'),
    h('h1', null, 'Learn it, test it, then actually keep it.'),
    h('p', { class: 'lede' }, `An interactive study platform built from the notes in this repository: ${D.list.length} topics with lessons, simulators, quizzes, exercises, interview practice and spaced revision. Your progress stays in this browser.`),
    h('div', { class: 'row' },
      h('a', { class: 'btn primary', href: nxt ? topicHref(nxt.topicId, { path: pathSel.id }) : recs[0] ? topicHref(recs[0].topicId) : '#/topics' }, touched ? 'Continue learning' : 'Start learning'),
      h('a', { class: 'btn', href: '#/topics' }, 'Explore all topics'),
      due ? h('a', { class: 'btn warn', href: '#/revision' }, `${due} revision${due === 1 ? '' : 's'} due`) : null));

  const today = ymd(app.now());
  const goal = st.prefs.dailyGoal ? goalProgress(st.activity, today, st.prefs.dailyGoal) : null;
  const sk = streak(st.activity, today);
  const todayBlock = goal || sk ? h('section', { class: 'block today' }, h('h2', null, 'Today'), h('div', { class: 'row' }, goal ? goalRing(goal) : null, sk ? h('p', { class: 'muted' }, `${sk}-day streak. `, goal ? null : h('a', { href: '#/settings' }, 'Set a daily goal')) : null)) : null;
  const next = h('section', { class: 'block' }, h('h2', null, touched ? 'What to do next' : 'Good places to begin'),
    recs.length ? h('ol', { class: 'rec-list' }, recs.map((r) => h('li', null, h('a', { href: r.action === 'revise' ? `#/revision/session/${r.topicId}` : r.action === 'practice' ? `#/practice?topic=${r.topicId}` : topicHref(r.topicId) }, h('span', { class: 'rec-action' }, ACTION[r.action]), h('span', { class: 'rec-title' }, D.topics[r.topicId].title), h('span', { class: 'rec-why muted' }, r.reason))))) : h('p', { class: 'muted' }, 'Nothing pressing. Pick any topic to continue.'));

  const cycle = h('section', { class: 'block' }, h('h2', null, 'The learning loop'), h('ol', { class: 'cycle' }, CYCLE.map(([l, href], i) => h('li', null, h('a', { href }, h('span', { class: 'cy-n' }, String(i + 1)), l)))),
    h('p', { class: 'muted' }, 'Reading is only the first step. Quizzes and interviews expose weak spots, wrong answers join a spaced revision queue (1, 3, 7, 14, 30 days), and a topic only counts as mastered once you have shown it.'));

  const features = h('section', { class: 'block features' }, h('h2', null, 'Signature tools'),
    h('div', { class: 'feature-grid' },
      [['Revision', 'A spaced queue built from your mistakes, with short focused sessions.', '#/revision'], ['Learning map', 'See prerequisites and where you stand, then jump straight in.', '#/map'], ['Practice mode', 'Configurable sessions that adapt to your weak topics and level.', '#/practice'], ['Interview simulator', 'One question at a time, answer first, score yourself on key points.', '#/interview'], ['Flashcards', 'Concepts, mistakes and interview questions with spaced recall.', '#/flashcards'], ['Exam mode', 'A timed mock test with no hints; review everything at the end.', '#/exam'], ['Glossary', 'Every key term from every lesson in one searchable list.', '#/glossary'], ['Notes library', 'All repository notes and notebooks, searchable.', '#/notes']]
        .map(([t, d, href]) => h('a', { class: 'feature', href }, h('strong', null, t), h('span', null, d)))));

  const paths = h('section', { class: 'block' }, h('h2', null, 'Guided learning paths'),
    h('ul', { class: 'path-list' }, D.paths.map((p) => { const pp = pathProgress(st, p); const first = p.topics[0]; return h('li', { class: st.prefs.pathId === p.id ? 'current' : '' },
      h('div', null, h('strong', null, p.title), h('p', { class: 'muted' }, p.blurb), progressBar(pp.done, pp.total, `${p.title} progress`), h('span', { class: 'muted small' }, `${pp.done} of ${pp.total} topics completed`)),
      h('div', { class: 'row' }, h('a', { class: 'btn small', href: topicHref((nextInPath(st, p, D.topics) || { topicId: first }).topicId, { path: p.id }) }, pp.done ? 'Continue' : 'Start'),
        h('button', { class: 'btn small ghost', type: 'button', onClick: () => { act((s) => { s.prefs.pathId = p.id; s.prefs.mode = 'guided'; }); location.reload(); } }, st.prefs.pathId === p.id ? 'Selected' : 'Set as my path'))); })));

  const snapshot = touched ? h('section', { class: 'block' }, h('h2', null, 'Your progress'), h('p', null, `${prog.completed} of ${prog.total} lessons completed, ${prog.mastery.mastered} mastered. `, h('a', { href: '#/dashboard' }, 'Open the dashboard'))) : null;
  return h('div', { class: 'view home' }, hero, todayBlock, next, snapshot, cycle, features, paths);
}
