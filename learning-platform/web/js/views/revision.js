import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, act, state } from '../app.js';
import { revisionBuckets, postpone, dismiss, historyLog, INTERVALS, GRADUATE_STAGE } from '../engine/srs.js';
import { relativeDay } from '../core/util.js';
import { ymd } from '../core/util.js';
import { empty, toast, confirmDialog } from '../ui/components.js';
import { topicHref } from './shared.js';

const REASON = { marked: 'You marked it', difficult: 'Marked difficult', quiz: 'Missed quiz answers', exercise: 'Exercise unsolved', interview: 'Interview answer missed', practice: 'Missed in practice', exam: 'Missed in an exam', flashcard: 'Difficult flashcard', manual: 'Manual revision went badly' };
const HIST = { enqueued: 'Added to queue', good: 'Revised: good', hard: 'Revised: hard', again: 'Revised: forgot', graduated: 'Graduated (5 of 5)', postponed: 'Postponed', dismissed: 'Removed from queue', regress: 'Slipped back a stage', relapse: 'Relapsed after graduating', 'early-good': 'Practised early (schedule unchanged)', 'manual-good': 'Manual revision: good', 'manual-hard': 'Manual revision: hard', 'manual-again': 'Manual revision: forgot' };

const dots = (stage) => h('span', { class: 'stage', role: 'img', 'aria-label': `${stage} of ${GRADUATE_STAGE} revisions completed` }, Array.from({ length: GRADUATE_STAGE }, (_, i) => h('i', { class: i < stage ? 'on' : '' })));

export async function revisionView(ctx) {
  ctx.setTitle('Revision');
  const root = h('div', { class: 'view' });
  const body = h('div');
  function draw() {
    const st = state();
    const now = app.now();
    const b = revisionBuckets(st, now);
    const row = (r) => {
      const t = D.topics[r.topicId];
      if (!t) return null;
      return h('li', { class: 'rev-row' },
        h('div', { class: 'rev-main' }, h('a', { class: 'rev-title', href: topicHref(r.topicId) }, t.title),
          h('div', { class: 'muted small' }, `Due ${relativeDay(r.due, ymd(now))} · `, dots(r.stage), ` · revision ${Math.min(r.stage + 1, GRADUATE_STAGE)} of ${GRADUATE_STAGE}`),
          h('div', { class: 'chips-static' }, r.reasons.map((x) => h('span', { class: 'chip static' }, REASON[x] || x)))),
        h('div', { class: 'row' }, h('a', { class: 'btn small primary', href: `#/revision/session/${r.topicId}` }, 'Start session'),
          h('button', { class: 'btn small', type: 'button', onClick: () => { act((s) => postpone(s, r.topicId, 1, app.now())); toast('Postponed by one day.', 'info'); draw(); } }, 'Postpone 1 day'),
          h('button', { class: 'btn small ghost', type: 'button', onClick: async () => { if (await confirmDialog('Remove this topic from the revision queue? Your history is kept.', { okText: 'Remove' })) { act((s) => dismiss(s, r.topicId, app.now())); draw(); } } }, 'Remove')));
    };
    const group = (title, list, cls, emptyText) => h('section', { class: `block rev-group ${cls}` }, h('h2', null, `${title} `, h('span', { class: 'count' }, String(list.length))), list.length ? h('ul', { class: 'rev-list' }, list.map(row)) : h('p', { class: 'muted' }, emptyText));
    const queuedIds = new Set(Object.entries(st.revisions).filter(([, e]) => e.active).map(([id]) => id));
    const marked = D.list.filter((t) => { const f = (st.topics[t.id] || {}).flags || {}; return (f.revision || f.difficult || f.bookmarked) && !queuedIds.has(t.id); });
    const graduated = Object.entries(st.revisions).filter(([, e]) => !e.active && e.stage >= GRADUATE_STAGE).map(([id]) => id);
    const hist = historyLog(st, 12);
    const select = h('select', { 'aria-label': 'Topic to revise now' }, D.categories.map((c) => h('optgroup', { label: c.title }, D.list.filter((t) => t.category === c.id).map((t) => h('option', { value: t.id }, t.title)))));
    const total = b.overdue.length + b.today.length + b.upcoming.length;
    setChildren(body, 
      h('p', { class: 'lede' }, 'Spaced revision brings a topic back just before you would forget it: 1 day after you flag it, then 3, 7, 14 and 30 days apart. Passing a session moves it along; forgetting it moves it back.'),
      h('div', { class: 'schedule', 'aria-label': 'Revision schedule' }, INTERVALS.map((d, i) => h('span', null, h('b', null, `#${i + 1}`), ` ${i === 0 ? 'after 1 day' : `+${d} days`}`))),
      total === 0 ? empty('Your revision queue is empty', 'Topics join automatically when you miss quiz, exercise or interview questions, or when you mark them “Need revision” or “Difficult”. Study something and test yourself, and anything you miss will show up here.', h('a', { class: 'btn primary', href: '#/topics' }, 'Browse topics')) : null,
      total ? [group('Overdue', b.overdue, 'overdue', 'Nothing overdue.'), group('Due today', b.today, 'today', 'Nothing due today.'), group('Upcoming', b.upcoming, 'upcoming', 'Nothing scheduled.')] : null,
      h('section', { class: 'block' }, h('h2', null, 'Revise any topic now'), h('p', { class: 'muted' }, 'Early sessions are good practice. They are logged, but only a revision that is actually due moves the schedule.'), h('div', { class: 'row' }, select, h('button', { class: 'btn primary', type: 'button', onClick: () => { location.hash = `#/revision/session/${select.value}`; } }, 'Start session'))),
      marked.length ? h('section', { class: 'block' }, h('h2', null, 'Marked topics'), h('ul', { class: 'plain' }, marked.map((t) => { const f = (st.topics[t.id] || {}).flags; return h('li', null, h('a', { href: topicHref(t.id) }, t.title), ' ', f.bookmarked ? h('span', { class: 'chip static' }, '★ bookmarked') : null); }))) : null,
      graduated.length ? h('section', { class: 'block' }, h('h2', null, 'Completed the full schedule'), h('p', { class: 'muted' }, 'These passed all five spaced revisions.'), h('ul', { class: 'plain' }, graduated.map((id) => D.topics[id] ? h('li', null, h('a', { href: topicHref(id) }, D.topics[id].title), ' ✓') : null))) : null,
      hist.length ? h('section', { class: 'block' }, h('h2', null, 'Revision history'), h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['When', 'Topic', 'Event', 'Stage'].map((x) => h('th', null, x)))), h('tbody', null, hist.map((x) => h('tr', null, h('td', null, x.at.slice(0, 16).replace('T', ' ')), h('td', null, D.topics[x.topicId] ? D.topics[x.topicId].title : x.topicId), h('td', null, HIST[x.r] || x.r), h('td', null, x.from === x.to ? String(x.to) : `${x.from} → ${x.to}`))))))) : null);
  }
  root.append(h('h1', null, 'Revision'), body);
  draw();
  return root;
}
