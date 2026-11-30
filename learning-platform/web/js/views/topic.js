import { h, setChildren } from '../core/dom.js';
import { D, loadNotes, repoFileLink } from '../core/data.js';
import { app, act, state } from '../app.js';
import { renderBlocks, mdNode, md } from '../ui/blocks.js';
import { tabs, toast, levelBadge, progressBar, icon, empty } from '../ui/components.js';
import { runQuestions } from '../ui/runner.js';
import { renderSummary } from '../ui/summary.js';
import { renderExercise } from '../ui/exercise.js';
import { renderInterviewCard } from '../ui/interview.js';
import { renderDeck } from '../ui/flashcards.js';
import { markSectionSeen, visitTopic, completeTopic, reopenTopic, setFlag, recordInterview, recordSessionResult } from '../engine/recorder.js';
import { buildDeck } from '../engine/sessions.js';
import { topicStats, masteryScore, masteryLevel, itemKey } from '../engine/mastery.js';
import { suggestExercises } from '../engine/adaptive.js';
import { masteryChip, neighbours, topicHref, MASTERY_TEXT } from './shared.js';
import { renderSectionNote } from '../ui/sectionNote.js';
import { log } from '../core/log.js';

const TABS = [['learn', 'Learn'], ['quiz', 'Quiz'], ['exercises', 'Exercises'], ['interview', 'Interview'], ['cards', 'Flashcards'], ['sources', 'Sources']];
const SECTION_LABEL = { intro: 'Introduction', why: 'Why it matters', concepts: 'Core concepts', how: 'How it works', example: 'Example', code: 'Code', mistakes: 'Common mistakes', 'best-practices': 'Best practices', advanced: 'Advanced', related: 'Related topics' };

export async function topicView(ctx) {
  const topic = D.topics[ctx.params.id];
  if (!topic) return h('section', { class: 'view narrow' }, h('h1', null, 'Topic not found'), h('p', null, 'That topic does not exist. ', h('a', { href: '#/topics' }, 'Browse all topics')));
  ctx.setTitle(topic.title);
  act((s) => visitTopic(s, topic.id, app.now()));
  await loadNotes().catch((e) => log.warn('topic.notes_unavailable', { reason: String(e) }));
  const pathId = ctx.query.path || null;
  const root = h('section', { class: 'view topic-view' });
  const body = h('div', { class: 'topic-body' });
  let current = TABS.some(([id]) => id === ctx.query.tab) ? ctx.query.tab : 'learn';
  let observer = null;
  ctx.onCleanup(() => observer && observer.disconnect());

  const flagBar = h('div', { class: 'flagbar', role: 'group', 'aria-label': 'Mark this topic' });
  const hero = h('header', { class: 'topic-head' });
  function paintHero() {
    const st = state();
    const f = (st.topics[topic.id] || {}).flags || {};
    const lvl = masteryLevel(st, topic);
    const stat = topicStats(st, topic);
    const done = st.topics[topic.id] && st.topics[topic.id].status === 'completed';
    const btn = (flag, label, on, hint) => h('button', { class: `btn small flag-btn${on ? ' on' : ''}`, type: 'button', 'aria-pressed': String(!!on), title: hint, onClick: () => {
      const r = act((s) => setFlag(s, topic, flag, !on, app.now()));
      if (!r.ok) toast(r.reasons.join(' '), 'warn'); else if (flag === 'revision' || flag === 'difficult') toast(!on ? 'Added to your revision queue (first review tomorrow).' : 'Updated.', 'info');
      paintHero();
    } }, label);
    setChildren(flagBar, 
      btn('bookmarked', f.bookmarked ? '★ Bookmarked' : '☆ Bookmark', f.bookmarked, 'Save this topic for later'),
      btn('revision', f.revision ? '↻ Needs revision' : 'Need revision', f.revision, 'Schedule spaced revision'),
      btn('difficult', f.difficult ? '⚠ Difficult' : 'Mark difficult', f.difficult, 'Flag as hard; it will be prioritised in practice'),
      btn('mastered', f.mastered ? '✓ Mastered' : 'Mark mastered', f.mastered, 'Requires a finished lesson and good quiz results'));
    setChildren(hero, 
      h('p', { class: 'crumbs' }, h('a', { href: '#/topics' }, 'Topics'), ' / ', D.catById[topic.category].title),
      h('h1', null, topic.title),
      h('p', { class: 'lede' }, topic.summary),
      h('div', { class: 'meta-row' }, levelBadge(topic.level), h('span', { class: 'muted' }, `${topic.minutes} min lesson`), masteryChip(lvl), h('span', { class: 'muted' }, `mastery score ${masteryScore(st, topic)}/100`),
        done ? h('span', { class: 'chip static m-solid' }, '✓ Lesson completed') : stat.sectionsSeen ? h('span', { class: 'muted' }, `${stat.sectionsSeen}/${stat.sectionCount} sections read`) : null),
      progressBar(done ? stat.sectionCount : stat.sectionsSeen, stat.sectionCount, 'Lesson reading progress'),
      topic.prerequisites.length ? h('p', { class: 'prereqs' }, 'Prerequisites: ', ...topic.prerequisites.flatMap((p, i) => [i ? ', ' : null, h('a', { href: topicHref(p) }, D.topics[p].title), (st.topics[p] && st.topics[p].status === 'completed') ? ' ✓' : ' (not completed)'])) : null,
      flagBar);
  }

  const tabBar = tabs(TABS.map(([id, label]) => ({ id, label, badge: { quiz: topic.quiz.length, exercises: topic.exercises.length, interview: topic.interview.length }[id] })), {
    active: current, label: 'Topic sections',
    onChange: (id) => { current = id; history.replaceState(null, '', `#/topic/${topic.id}?${new URLSearchParams({ ...(pathId ? { path: pathId } : {}), tab: id })}`); drawTab(); },
  });

  function drawTab() {
    if (observer) observer.disconnect();
    const panel = { learn: learnTab, quiz: quizTab, exercises: exercisesTab, interview: interviewTab, cards: cardsTab, sources: sourcesTab }[current]();
    setChildren(body, panel);
    body.setAttribute('role', 'tabpanel');
    body.setAttribute('aria-labelledby', `tab-${current}`);
  }

  // ------------------------------------------------------------------ Learn
  function learnTab() {
    const wrap = h('div', { class: 'lesson-layout' });
    const seen = new Set((state().topics[topic.id] || {}).seen || []);
    const toc = h('nav', { class: 'toc', 'aria-label': 'Lesson outline' }, h('h2', null, 'In this lesson'), h('ol', null, topic.sections.map((s) => h('li', { 'data-sec': s.id, class: seen.has(s.id) ? 'seen' : '' }, h('a', { href: `#/topic/${topic.id}?${new URLSearchParams({ ...(pathId ? { path: pathId } : {}), tab: 'learn', s: s.id })}`, onClick: (e) => { e.preventDefault(); const el = document.getElementById(`sec-${s.id}`); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.focus({ preventScroll: true }); } } }, s.title)))));
    const main = h('div', { class: 'lesson' });
    for (const s of topic.sections) {
      const sec = h('section', { class: `lesson-sec kind-${s.kind}`, id: `sec-${s.id}`, tabindex: -1, 'data-sec': s.id },
        h('header', null, h('span', { class: 'kind-label' }, SECTION_LABEL[s.kind]), h('h2', null, s.title), h('span', { class: `badge level-${s.level}` }, s.level), s.origin === 'supplement' ? h('span', { class: 'badge soft', title: 'Background knowledge added by the platform; not from the repository notes' }, 'Supplement') : h('span', { class: 'badge repo', title: 'Based on the repository notes' }, 'From the repo')),
        renderBlocks(s.blocks, {}));
      if (s.kind === 'mistakes') sec.appendChild(mistakesList());
      if (s.kind === 'related') sec.appendChild(relatedList());
      sec.appendChild(renderSectionNote(topic.id, s));
      main.appendChild(sec);
    }
    main.appendChild(footerNav());
    wrap.append(toc, main);
    // mark sections read when they are mostly visible and the learner has dwelt on them
    observer = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const id = en.target.dataset.sec;
        if (!((state().topics[topic.id] || {}).seen || []).includes(id)) {
          act((s) => markSectionSeen(s, topic.id, id, app.now()));
          const li = toc.querySelector(`li[data-sec="${id}"]`);
          if (li) li.classList.add('seen');
          paintHero();
        }
      }
    }, { threshold: 0.35 });
    main.querySelectorAll('.lesson-sec').forEach((el) => observer.observe(el));
    const jump = ctx.query.s;
    if (jump) setTimeout(() => { const el = document.getElementById(`sec-${jump}`); if (el) el.scrollIntoView({ block: 'start' }); }, 50);
    return wrap;
  }

  function mistakesList() {
    return h('div', { class: 'mistakes' }, h('h3', null, 'Misconceptions to avoid'), ...topic.mistakes.map((m) => h('details', { class: 'expand mistake' },
      h('summary', null, m.title),
      h('div', { class: 'mistake-grid' }, h('div', null, h('h4', null, 'The mistake'), h('div', { class: 'prose', html: md(m.wrong) })), h('div', null, h('h4', null, 'Why it is wrong'), h('div', { class: 'prose', html: md(m.why) })), h('div', null, h('h4', null, 'Do this instead'), h('div', { class: 'prose', html: md(m.fix) }))))));
  }

  function relatedList() {
    const st = state();
    const ids = [...new Set([...topic.related, ...D.list.filter((t) => t.prerequisites.includes(topic.id)).map((t) => t.id)])].filter((id) => D.topics[id]);
    if (!ids.length) return h('span');
    return h('ul', { class: 'related-list' }, ids.map((id) => h('li', null, h('a', { href: topicHref(id) }, D.topics[id].title), h('span', { class: 'muted small' }, ` — ${topic.prerequisites.includes(id) ? 'prerequisite' : D.topics[id].prerequisites.includes(topic.id) ? 'builds on this' : 'related'}${(st.topics[id] && st.topics[id].status === 'completed') ? ' · completed' : ''}`))));
  }

  function footerNav() {
    const st = state();
    const done = st.topics[topic.id] && st.topics[topic.id].status === 'completed';
    const nb = neighbours(topic.id, pathId);
    const sugg = suggestExercises(st, topic, topic, 1)[0];
    const completeBtn = h('button', { class: `btn ${done ? '' : 'primary'}`, type: 'button', onClick: () => {
      if (done) act((s) => reopenTopic(s, topic.id, app.now())); else { act((s) => completeTopic(s, topic.id, app.now())); toast('Lesson marked complete. Test yourself next: reading alone is not mastery.', 'info'); }
      paintHero(); drawTab();
    } }, done ? 'Reopen lesson' : 'Mark lesson complete');
    return h('footer', { class: 'lesson-foot' },
      h('div', { class: 'next-actions' }, h('h3', null, 'Now test what you learned'),
        h('div', { class: 'row' }, completeBtn, h('button', { class: 'btn', type: 'button', onClick: () => tabBar.select('quiz') }, 'Take the quiz'), h('button', { class: 'btn', type: 'button', onClick: () => tabBar.select('exercises') }, sugg ? `Try: ${sugg.title}` : 'Exercises'))),
      h('nav', { class: 'prevnext', 'aria-label': 'Previous and next topic' },
        nb.prev ? h('a', { href: topicHref(nb.prev, nb.pathId ? { path: nb.pathId } : null), rel: 'prev' }, h('small', null, '← Previous'), D.topics[nb.prev].title) : h('span'),
        h('span', { class: 'muted small center' }, `${nb.position} of ${nb.total} in ${nb.label}`),
        nb.next ? h('a', { href: topicHref(nb.next, nb.pathId ? { path: nb.pathId } : null), rel: 'next', class: 'right' }, h('small', null, 'Next →'), D.topics[nb.next].title) : h('span')));
  }

  // ------------------------------------------------------------------ Quiz
  function quizTab() {
    const box = h('div', { class: 'tab-pane' });
    const st = state();
    const stat = topicStats(st, topic);
    const start = (questions) => {
      setChildren(box, runQuestions(questions.map((q) => ({ topicId: topic.id, q })), {
        source: 'quiz',
        onDone: (answers) => {
          act((s) => recordSessionResult(s, { mode: 'quiz', total: answers.length, correct: answers.filter((a) => a.correct).length, topics: [topic.id] }, app.now()));
          const missed = answers.filter((a) => !a.correct).map((a) => a.q);
          setChildren(box, renderSummary(answers, { actions: [
            missed.length ? h('button', { class: 'btn primary', type: 'button', onClick: () => start(missed) }, `Retry the ${missed.length} you missed`) : null,
            h('button', { class: 'btn', type: 'button', onClick: () => start(topic.quiz) }, 'Take the full quiz again'),
            h('a', { class: 'btn', href: `#/practice?topic=${topic.id}` }, 'Practice this topic adaptively'),
            h('a', { class: 'btn', href: `#/ai-quiz?topic=${topic.id}` }, 'AI-generated quiz')] }));
          paintHero();
        },
      }));
    };
    const intro = h('div', { class: 'pane-intro' }, h('h2', null, 'Quiz'), h('p', null, `${topic.quiz.length} questions across ${new Set(topic.quiz.map((q) => q.kind)).size} styles, with instant feedback and explanations. Wrong answers are added to your revision queue.`),
      stat.quiz.distinct ? h('p', { class: 'muted' }, `So far: ${stat.quiz.distinct} of ${topic.quiz.length} questions attempted, ${Math.round(stat.quiz.accuracy * 100)}% accuracy.`) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => start(topic.quiz) }, 'Start quiz'),
        h('button', { class: 'btn', type: 'button', onClick: () => start([...topic.quiz].sort((a, b) => a.difficulty - b.difficulty).filter((q) => q.difficulty <= 2)) }, 'Easier questions only'),
        h('a', { class: 'btn', href: `#/ai-quiz?topic=${topic.id}` }, 'AI-generated quiz (bring your own key)'),
        (() => { const missed = topic.quiz.filter((q) => (st.items[itemKey(topic.id, 'q', q.id)] || {}).last === 'bad'); return missed.length ? h('button', { class: 'btn', type: 'button', onClick: () => start(missed) }, `Retry missed (${missed.length})`) : null; })()));
    box.append(intro);
    return box;
  }

  // ------------------------------------------------------------------ Exercises
  function exercisesTab() {
    let filter = 0;
    const list = h('div', { class: 'ex-list' });
    const draw = () => setChildren(list, ...topic.exercises.filter((e) => !filter || e.difficulty === filter).map((e) => renderExercise(e, topic.id, { onChange: paintHero })));
    const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by difficulty' }, [[0, 'All'], [1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']].map(([v, l]) => { const b = h('button', { class: `chip${v === filter ? ' on' : ''}`, type: 'button', 'aria-pressed': String(v === filter), onClick: () => { filter = v; chips.querySelectorAll('.chip').forEach((c, i) => { c.classList.toggle('on', i === v); c.setAttribute('aria-pressed', String(i === v)); }); draw(); } }, l); return b; }));
    draw();
    const done = topic.exercises.filter((e) => (state().items[itemKey(topic.id, 'e', e.id)] || {}).done).length;
    return h('div', { class: 'tab-pane' }, h('div', { class: 'pane-intro' }, h('h2', null, 'Exercises'), h('p', null, `${done} of ${topic.exercises.length} solved. Try each one yourself first. Hints are progressive and the solution stays locked until you have made an attempt.`), chips), list);
  }

  // ------------------------------------------------------------------ Interview
  function interviewTab() {
    const list = h('div', { class: 'iv-list' });
    topic.interview.forEach((q) => list.appendChild(renderInterviewCard(q, { topicId: topic.id, onResult: (r) => { act((s) => recordInterview(s, topic.id, q.id, r, app.now())); paintHero(); } }).el));
    return h('div', { class: 'tab-pane' }, h('div', { class: 'pane-intro' }, h('h2', null, 'Interview questions'), h('p', null, 'Attempt each answer before revealing. After the model answer, tick the key points you actually covered; the result is computed from that, not from how confident you feel.'), h('a', { class: 'btn', href: `#/interview?topic=${topic.id}` }, 'Run these as a mock interview')), list);
  }

  // ------------------------------------------------------------------ Flashcards
  function cardsTab() {
    const box = h('div', { class: 'tab-pane' });
    const start = (scope) => {
      const deck = buildDeck(state(), D.topics, { scope: 'topics', topicIds: [topic.id], limit: 30 });
      const cards = scope === 'difficult' ? buildDeck(state(), D.topics, { scope: 'difficult', limit: 30 }).cards.filter((c) => c.topicId === topic.id) : deck.cards;
      if (!cards.length) return toast('No cards in that selection yet.', 'info');
      setChildren(box, renderDeck(cards, { onDone: (ratings) => { setChildren(box, h('div', { class: 'pane-intro' }, h('h2', null, 'Deck finished'), h('p', null, `Easy ${ratings.filter((r) => r.rating === 'easy').length}, medium ${ratings.filter((r) => r.rating === 'medium').length}, difficult ${ratings.filter((r) => r.rating === 'hard').length}.`), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => drawTab() }, 'Back to deck options'))));  paintHero(); } }));
    };
    const total = buildDeck(state(), D.topics, { scope: 'topics', topicIds: [topic.id], limit: 999 });
    box.append(h('div', { class: 'pane-intro' }, h('h2', null, 'Flashcards'), h('p', null, `${total.total} cards: concepts and definitions, common mistakes, and interview questions. ${total.dueCount} are due or new.`), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => start('all') }, 'Start deck'), h('button', { class: 'btn', type: 'button', onClick: () => start('difficult') }, 'Only cards I found difficult'))));
    return box;
  }

  // ------------------------------------------------------------------ Sources
  function sourcesTab() {
    return h('div', { class: 'tab-pane' }, h('div', { class: 'pane-intro' }, h('h2', null, 'Where this comes from'), h('p', null, 'Sections labelled "From the repo" are based on these files. Sections labelled "Supplement" add background the repository does not cover. Where the notes contained mistakes, the lesson says so.')),
      h('ul', { class: 'source-list' }, topic.sources.map((s) => { const l = repoFileLink(s.path); return h('li', null, h('a', { href: l.href, ...(l.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, s.path), h('div', { class: 'muted' }, s.note)); })),
      h('p', null, 'Browse everything in the ', h('a', { href: '#/notes' }, 'notes library'), '.'));
  }

  paintHero();
  drawTab();
  root.append(hero, tabBar.el, body);
  return root;
}

export { MASTERY_TEXT, progressBar, icon, empty, mdNode };
