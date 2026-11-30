import { h } from '../core/dom.js';
import { D } from '../core/data.js';
import { state } from '../app.js';
import { masteryLevel, masteryScore } from '../engine/mastery.js';
import { levelBadge } from '../ui/components.js';

export const MASTERY_TEXT = { new: 'Not started', learning: 'Learning', practising: 'Practising', solid: 'Solid', mastered: 'Mastered' };

export const masteryChip = (level) => h('span', { class: `chip static m-${level}` }, MASTERY_TEXT[level]);
export const topicHref = (id, query) => `#/topic/${id}${query ? `?${new URLSearchParams(query)}` : ''}`;
export const levelOf = (topic) => masteryLevel(state(), topic);

export function topicFlags(id) {
  const t = state().topics[id];
  return (t && t.flags) || {};
}

/** A single directory row for a topic (no card chrome; a list with dividers). */
export function topicRow(topic, { pathId } = {}) {
  const lvl = levelOf(topic);
  const f = topicFlags(topic.id);
  const st = state().topics[topic.id];
  return h('li', { class: 'topic-row' },
    h('a', { class: 'topic-link', href: topicHref(topic.id, pathId ? { path: pathId } : null) },
      h('span', { class: 'tr-main' }, h('span', { class: 'tr-title' }, topic.title), h('span', { class: 'tr-sum' }, topic.summary)),
      h('span', { class: 'tr-meta' },
        f.bookmarked ? h('span', { class: 'flag', title: 'Bookmarked' }, '★') : null,
        f.revision || f.difficult ? h('span', { class: 'flag warn', title: f.difficult ? 'Marked difficult' : 'Needs revision' }, '↻') : null,
        st && st.status === 'completed' ? h('span', { class: 'flag ok', title: 'Lesson completed' }, '✓') : null,
        levelBadge(topic.level), h('span', { class: 'muted small' }, `${topic.minutes} min`), masteryChip(lvl), h('span', { class: 'score', title: 'Mastery score' }, `${masteryScore(state(), topic)}`))));
}

/** Previous/next within the active path, or the category when browsing freely. */
export function neighbours(topicId, pathId) {
  const st = state();
  const pid = pathId || (st.prefs.mode === 'guided' ? st.prefs.pathId : null);
  const path = pid && D.pathById[pid];
  let list; let label;
  if (path && path.topics.includes(topicId)) { list = path.topics; label = path.title; } else { const t = D.topics[topicId]; list = D.list.filter((x) => x.category === t.category).map((x) => x.id); label = D.catById[t.category].title; }
  const i = list.indexOf(topicId);
  return { prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null, label, pathId: path && path.topics.includes(topicId) ? path.id : null, position: i + 1, total: list.length };
}

export const view = (...children) => h('section', { class: 'view' }, ...children);
export const narrow = (...children) => h('section', { class: 'view narrow' }, ...children);
