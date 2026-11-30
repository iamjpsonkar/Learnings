import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { buildGlossary, glossaryLetters, buildGlossaryIndex, searchGlossary } from '../engine/glossary.js';
import { md } from '../ui/blocks.js';
import { debounce } from '../core/util.js';
import { empty } from '../ui/components.js';
import { topicHref } from './shared.js';

let cache;
export const glossary = () => (cache = cache || (() => { const entries = buildGlossary(D.list); return { entries, letters: glossaryLetters(entries), index: buildGlossaryIndex(entries) }; })());

export async function glossaryView(ctx) {
  ctx.setTitle('Glossary');
  const g = glossary();
  const list = h('div', { class: 'glossary-list' });
  const count = h('p', { class: 'muted', 'aria-live': 'polite' });
  const letterBar = h('nav', { class: 'letters', 'aria-label': 'Jump to letter' });
  let q = ctx.query.q || '';

  function entryEl(e) {
    return h('div', { class: 'gloss-entry', id: `term-${e.key.replace(/[^a-z0-9]+/g, '-')}` }, h('dt', null, e.term),
      ...e.meanings.map((m) => h('dd', null, h('div', { class: 'prose', html: md(m.meaning) }), h('a', { class: 'small', href: topicHref(m.topicId) }, `From: ${m.topicTitle}`))));
  }
  function draw() {
    const shown = q.trim() ? searchGlossary(g.index, q, 80) : g.entries;
    count.textContent = q.trim() ? `${shown.length} match${shown.length === 1 ? '' : 'es'} for “${q.trim()}”` : `${g.entries.length} terms from ${D.list.length} topics`;
    setChildren(letterBar, q.trim() ? null : g.letters.map((l) => h('a', { href: `#/glossary`, onClick: (ev) => { ev.preventDefault(); const el = document.getElementById(`letter-${l}`); if (el) el.scrollIntoView({ behavior: 'smooth' }); } }, l)));
    if (!shown.length) return setChildren(list, empty('No terms match', 'Try fewer or different words.'));
    if (q.trim()) return setChildren(list, h('dl', null, shown.map(entryEl)));
    const groups = new Map();
    for (const e of shown) (groups.get(e.letter) || groups.set(e.letter, []).get(e.letter)).push(e);
    setChildren(list, g.letters.map((l) => h('section', { class: 'gloss-group', id: `letter-${l}` }, h('h2', null, l), h('dl', null, groups.get(l).map(entryEl)))));
  }
  const input = h('input', { type: 'search', value: q, placeholder: 'Filter terms and meanings…', 'aria-label': 'Filter glossary', onInput: debounce((e) => { q = e.target.value; draw(); }, 120) });
  draw();
  return h('div', { class: 'view' }, h('h1', null, 'Glossary'), h('p', { class: 'lede' }, 'Every key term defined in the lessons, in one place. A term that several lessons define shows each lesson\'s wording.'), input, count, letterBar, list);
}
