// Glossary built from every topic's recap.definitions. Terms that appear in several topics are merged into one entry
// that lists each topic's wording, so the learner sees one place per term. Pure and unit-tested.
import { tokenize } from './search.js';

const norm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}+#. ]/gu, '').replace(/\s+/g, ' ').trim();

/** topics: array of { id, title, recap? }. Returns entries sorted A-Z: { key, term, letter, meanings: [{topicId, topicTitle, meaning}] } */
export function buildGlossary(topics) {
  const byKey = new Map();
  for (const t of topics) {
    for (const d of (t.recap && t.recap.definitions) || []) {
      if (!d || !d.term || !d.meaning) continue;
      const key = norm(d.term);
      if (!key) continue;
      let e = byKey.get(key);
      if (!e) { e = { key, term: d.term.trim(), meanings: [] }; byKey.set(key, e); }
      if (!e.meanings.some((m) => m.topicId === t.id)) e.meanings.push({ topicId: t.id, topicTitle: t.title, meaning: d.meaning.trim() });
    }
  }
  const entries = [...byKey.values()].map((e) => ({ ...e, letter: /^[a-z]/i.test(e.term) ? e.term[0].toUpperCase() : '#' }));
  entries.sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }));
  return entries;
}

export function glossaryLetters(entries) {
  return [...new Set(entries.map((e) => e.letter))].sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
}

export function buildGlossaryIndex(entries) {
  return entries.map((e) => ({ e, term: new Set(tokenize(e.term)), body: new Set(tokenize(e.meanings.map((m) => m.meaning).join(' '))) }));
}

/** AND search: every query word must match the term or a meaning; term matches rank higher. */
export function searchGlossary(index, query, limit = 12) {
  const toks = [...new Set(tokenize(query))];
  if (!toks.length) return [];
  const hit = (set, tok) => set.has(tok) || (tok.length >= 3 && [...set].some((w) => w.startsWith(tok)));
  const out = [];
  for (const { e, term, body } of index) {
    let score = 0;
    let ok = true;
    for (const tok of toks) {
      if (hit(term, tok)) score += 10; else if (hit(body, tok)) score += 2; else { ok = false; break; }
    }
    if (ok) out.push({ entry: e, score });
  }
  out.sort((a, b) => b.score - a.score || a.entry.term.localeCompare(b.entry.term));
  return out.slice(0, limit).map((x) => x.entry);
}
