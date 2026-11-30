import { h, setChildren } from '../core/dom.js';
import { D, loadNotesSearch, noteHref } from '../core/data.js';
import { buildTopicIndex, searchTopics, searchNotes } from '../engine/search.js';
import { topicHref } from './shared.js';
import { empty } from '../ui/components.js';
import { glossary } from './glossary.js';
import { searchGlossary } from '../engine/glossary.js';
import { md } from '../ui/blocks.js';

let index;

export async function searchView(ctx) {
  const q = (ctx.query.q || '').trim();
  ctx.setTitle(q ? `Search: ${q}` : 'Search');
  index = index || buildTopicIndex(D.list);
  const out = h('div', { class: 'view narrow' }, h('h1', null, q ? `Results for “${q}”` : 'Search'));
  if (!q) { out.append(h('p', { class: 'muted' }, 'Type in the search box above. Press / anywhere to focus it.')); return out; }
  const topics = searchTopics(index, q, 12);
  out.append(h('h2', null, `Topics (${topics.length})`));
  out.append(topics.length ? h('ul', { class: 'result-list' }, topics.map((r) => { const t = D.topics[r.topicId]; return h('li', null, h('a', { href: topicHref(t.id) }, h('strong', null, t.title)), h('div', { class: 'muted' }, t.summary), r.sections.length ? h('div', { class: 'small' }, 'In: ', ...r.sections.flatMap((s, i) => [i ? ' · ' : null, h('a', { href: `#/topic/${t.id}?tab=learn&s=${s.id}` }, s.title)])) : null); })) : empty('No topic matches', 'Notes in the library may still match.'));
  const terms = searchGlossary(glossary().index, q, 6);
  if (terms.length) out.append(h('h2', null, `Glossary (${terms.length})`), h('ul', { class: 'result-list' }, terms.map((e) => h('li', null, h('a', { href: `#/glossary?q=${encodeURIComponent(e.term)}` }, h('strong', null, e.term)), h('div', { class: 'muted prose', html: md(e.meanings[0].meaning) })))));
  const notesBox = h('div', null, h('h2', null, 'Library notes'), h('p', { class: 'muted' }, 'Searching 800+ notes…'));
  out.append(notesBox);
  loadNotesSearch().then((idx) => {
    const res = searchNotes(idx, q, 25);
    setChildren(notesBox, h('h2', null, `Library notes (${res.length}${res.length === 25 ? '+' : ''})`), res.length ? h('ul', { class: 'result-list' }, res.map((r) => h('li', null, h('a', { href: noteHref(r.path) }, h('strong', null, r.title)), h('div', { class: 'muted small' }, r.path)))) : empty('No notes match', 'Try fewer or different words.'));
  }).catch(() => setChildren(notesBox, h('h2', null, 'Library notes'), h('p', { class: 'error' }, 'The notes index could not be loaded. Check your connection and reload.')));
  return out;
}
