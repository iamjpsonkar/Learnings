import { h } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, state } from '../app.js';
import { recommend, weakTopics, overallProgress, knowledgeGaps, recentAccuracy } from '../engine/adaptive.js';
import { revisionBuckets } from '../engine/srs.js';
import { topicStats, masteryScore, masteryLevel, itemKey } from '../engine/mastery.js';
import { progressBar, stat, empty } from '../ui/components.js';
import { ymd, pct } from '../core/util.js';
import { streak, goalProgress, goalDaysMet, heatmapGrid } from '../engine/activity.js';
import { examStats } from '../engine/exam.js';
import { goalRing } from '../ui/goalRing.js';
import { topicHref, MASTERY_TEXT } from './shared.js';

const ACTION = { revise: 'Revise', practice: 'Practise', continue: 'Continue', start: 'Start', prereq: 'Learn first' };

function heatmap(activity, today) {
  const cols = heatmapGrid(activity, today, 12).map((col) => h('div', null, col.map((c) => h('i', { class: `hm l${c.level === null ? 'x' : c.level}`, title: c.n === null ? '' : `${c.date}: ${c.n} action${c.n === 1 ? '' : 's'}` }))));
  return h('div', { class: 'heatmap', role: 'img', 'aria-label': 'Learning activity over the last 12 weeks' }, cols);
}

export async function dashboardView(ctx) {
  ctx.setTitle('Dashboard');
  const st = state();
  const now = app.now();
  const today = ymd(now);
  const prog = overallProgress(st, D.topics);
  const b = revisionBuckets(st, now);
  const recs = recommend(st, D.catalog, D.topics, now, 5);
  const weak = weakTopics(st, D.topics, 2);
  const gaps = knowledgeGaps(st, D.topics, now);
  const attempted = D.list.map((t) => ({ t, s: topicStats(st, t) })).filter((x) => x.s.quiz.distinct);
  let exDone = [0, 0, 0, 0]; let exTotal = [0, 0, 0, 0];
  let ivTried = 0; let ivGood = 0; let ivTotal = 0;
  for (const t of D.list) {
    for (const e of t.exercises) { exTotal[e.difficulty]++; if ((st.items[itemKey(t.id, 'e', e.id)] || {}).done) exDone[e.difficulty]++; }
    for (const q of t.interview) { ivTotal++; const it = st.items[itemKey(t.id, 'i', q.id)]; if (it && it.att) { ivTried++; if (it.last === 'good') ivGood++; } }
  }
  const inProg = D.list.filter((t) => (st.topics[t.id] || {}).status === 'in-progress');
  const touched = Object.keys(st.topics).length > 0 || Object.keys(st.items).length > 0;
  const mast = prog.mastery;
  const results = st.results.slice(-6).reverse();
  const exams = examStats(st.exams);

  const mastBar = h('div', { class: 'stack-bar', role: 'img', 'aria-label': 'Mastery distribution across topics' }, ['mastered', 'solid', 'practising', 'learning', 'new'].map((k) => mast[k] ? h('span', { class: `seg m-${k}`, style: { flex: mast[k] }, title: `${MASTERY_TEXT[k]}: ${mast[k]}` }, mast[k]) : null));

  return h('div', { class: 'view' }, h('h1', null, 'Dashboard'),
    !touched ? empty('Nothing to show yet', 'Open a topic, take a quiz or try an exercise, and this page will show what to work on next.', h('a', { class: 'btn primary', href: '#/topics' }, 'Choose a topic')) : null,
    h('section', { class: 'block' }, h('h2', null, 'Do this next'), recs.length ? h('ol', { class: 'rec-list' }, recs.map((r) => h('li', null, h('a', { href: r.action === 'revise' ? `#/revision/session/${r.topicId}` : r.action === 'practice' ? `#/practice?topic=${r.topicId}` : topicHref(r.topicId) }, h('span', { class: 'rec-action' }, ACTION[r.action]), h('span', { class: 'rec-title' }, D.topics[r.topicId].title), h('span', { class: 'rec-why muted' }, r.reason))))) : h('p', { class: 'muted' }, 'You are caught up.')),
    h('section', { class: 'block' }, h('h2', null, 'Revision'), h('div', { class: 'stats' }, stat('Overdue', b.overdue.length), stat('Due today', b.today.length), stat('Upcoming', b.upcoming.length), stat('Needs revision (marked)', D.list.filter((t) => { const f = (st.topics[t.id] || {}).flags || {}; return f.revision || f.difficult; }).length)),
      b.overdue.length + b.today.length ? h('a', { class: 'btn primary', href: '#/revision' }, 'Open revision queue') : h('a', { class: 'btn', href: '#/revision' }, 'See schedule')),
    h('section', { class: 'block' }, h('h2', null, 'Progress and mastery'), h('div', { class: 'stats' }, stat('Lessons completed', `${prog.completed}/${prog.total}`), stat('In progress', prog.inProgress), stat('Mastered', mast.mastered), stat('Average mastery', `${prog.averageScore}/100`)), mastBar,
      h('ul', { class: 'legend inline' }, ['mastered', 'solid', 'practising', 'learning', 'new'].map((k) => h('li', null, h('i', { class: `sw m-${k}` }), `${MASTERY_TEXT[k]} ${mast[k]}`))),
      h('div', { class: 'break' }, D.categories.map((c) => { const ts = D.list.filter((t) => t.category === c.id); const done = ts.filter((t) => (st.topics[t.id] || {}).status === 'completed').length; return h('div', { class: 'break-row' }, h('span', null, c.title), progressBar(done, ts.length, `${c.title} completed`), h('span', { class: 'num' }, `${done}/${ts.length}`)); }))),
    inProg.length ? h('section', { class: 'block' }, h('h2', null, 'Currently studying'), h('ul', { class: 'plain wide' }, inProg.map((t) => { const s = topicStats(st, t); return h('li', { class: 'break-row' }, h('a', { href: topicHref(t.id) }, t.title), progressBar(s.sectionsSeen, s.sectionCount, 'Lesson progress'), h('span', { class: 'num' }, `${s.sectionsSeen}/${s.sectionCount}`)); }))) : null,
    h('section', { class: 'block' }, h('h2', null, 'Weak areas and gaps'),
      weak.length ? h('ul', { class: 'plain' }, weak.map((w) => h('li', null, h('a', { href: topicHref(w.topicId) }, D.topics[w.topicId].title), h('span', { class: 'muted' }, w.accuracy === null ? ' · marked difficult' : ` · recent accuracy ${Math.round(w.accuracy * 100)}% over ${w.attempts} answers`), ' ', h('a', { class: 'btn small', href: `#/practice?topic=${w.topicId}` }, 'Practise')))) : h('p', { class: 'muted' }, 'No weak topics detected. This needs a few answered questions per topic to say anything meaningful.'),
      gaps.filter((g) => g.kind !== 'weak').length ? h('ul', { class: 'plain' }, gaps.filter((g) => g.kind !== 'weak').map((g) => h('li', null, h('a', { href: topicHref(g.topicId) }, D.topics[g.topicId].title), h('span', { class: 'muted' }, ` · ${g.detail}`), g.prereqs.length ? [' Try first: ', ...g.prereqs.flatMap((p, i) => [i ? ', ' : null, h('a', { href: topicHref(p) }, D.topics[p].title)])] : null))) : null),
    h('section', { class: 'block' }, h('h2', null, 'Quiz performance'),
      attempted.length ? h('div', { class: 'break' }, attempted.sort((a, c) => a.s.quiz.accuracy - c.s.quiz.accuracy).map(({ t, s }) => h('div', { class: 'break-row' }, h('a', { href: topicHref(t.id, { tab: 'quiz' }) }, t.title), progressBar(Math.round(s.quiz.accuracy * 100), 100, `${t.title} accuracy`), h('span', { class: 'num' }, `${Math.round(s.quiz.accuracy * 100)}% · ${s.quiz.distinct}/${s.quiz.total} q`)))) : h('p', { class: 'muted' }, 'No quiz answers yet.'),
      results.length ? h('div', null, h('h3', null, 'Recent sessions'), h('ul', { class: 'plain' }, results.map((r) => h('li', null, `${r.at.slice(0, 10)} · ${r.mode} · ${r.correct}/${r.total} (${pct(r.correct, r.total)}%)`)))) : null),
    h('section', { class: 'block' }, h('h2', null, 'Exercises and interviews'), h('div', { class: 'stats' }, stat('Beginner exercises', `${exDone[1]}/${exTotal[1]}`), stat('Intermediate', `${exDone[2]}/${exTotal[2]}`), stat('Advanced', `${exDone[3]}/${exTotal[3]}`), stat('Interview questions practised', `${ivTried}/${ivTotal}`, `${ivGood} answered well`))),
    h('section', { class: 'block' }, h('h2', null, 'Exams'), exams.count ? h('div', null, h('div', { class: 'stats' }, stat('Exams taken', exams.count), stat('Best score', `${exams.best}%`), stat('Average', `${exams.average}%`), stat('Latest', `${exams.last.percent}%`, `${exams.last.correct}/${exams.last.total}, ${new Date(exams.last.at).toLocaleDateString()}`)), h('ul', { class: 'plain' }, st.exams.slice(-5).reverse().map((e) => h('li', null, `${e.at.slice(0, 10)} · ${e.correct}/${e.total} (${e.percent}%) in ${Math.floor(e.durationSec / 60)}m${e.timedOut ? ' · ran out of time' : ''}`))), h('a', { class: 'btn', href: '#/exam' }, 'Take another exam')) : h('p', { class: 'muted' }, 'No exams yet. ', h('a', { href: '#/exam' }, 'Try a timed mock exam'), ' to test yourself without hints.')),
    h('section', { class: 'block' }, h('h2', null, 'Activity'), st.prefs.dailyGoal ? h('div', null, goalRing(goalProgress(st.activity, today, st.prefs.dailyGoal)), h('p', { class: 'muted' }, `Goal met on ${goalDaysMet(st.activity, today, st.prefs.dailyGoal, 7)} of the last 7 days. `, h('a', { href: '#/settings' }, 'Change goal'))) : h('p', { class: 'muted' }, h('a', { href: '#/settings' }, 'Set a daily goal'), ' to track it here.'), h('p', { class: 'muted' }, `Current streak: ${streak(st.activity, today)} day${streak(st.activity, today) === 1 ? '' : 's'}. Days count when you read, answer, or revise something.`), heatmap(st.activity, today)),
    h('p', { class: 'muted small' }, 'Mastery is computed from evidence: reading, quiz accuracy over distinct questions, solved exercises, interview results and completed revisions. Reading alone never counts as mastery.'),
    (void masteryScore, void masteryLevel, void recentAccuracy, null));
}
