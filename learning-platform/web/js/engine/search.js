// Search over curated topics (built in memory at startup) and over the library notes (inverted index built at
// deploy time by scripts/build.mjs and loaded lazily). Both use AND semantics: every query word must match.
const STOP = new Set('a an and are as at be by for from has have in is it its of on or that the this to was were will with you your not can do does how what why when which'.split(' '));

export function tokenize(text) {
  return (String(text).toLowerCase().match(/[a-z0-9][a-z0-9_.+#-]*[a-z0-9+#]|[a-z0-9]/g) || [])
    .flatMap((t) => (/[._-]/.test(t) ? [t, ...t.split(/[._-]+/)] : [t]))
    .filter((t) => t.length > 1 && !STOP.has(t));
}

function queryTokens(q) {
  return [...new Set(tokenize(q))];
}

export function blockText(b) {
  if (!b) return '';
  switch (b.t) {
    case 'md': return b.text;
    case 'code': return `${b.caption || ''} ${b.code}`;
    case 'callout': return `${b.title || ''} ${b.text}`;
    case 'tabs': return b.tabs.map((t) => `${t.label} ${t.blocks.map(blockText).join(' ')}`).join(' ');
    case 'reveal': return `${b.prompt} ${b.blocks.map(blockText).join(' ')}`;
    case 'expand': return `${b.title} ${b.blocks.map(blockText).join(' ')}`;
    case 'compare': return `${b.title} ${b.columns.join(' ')} ${b.rows.map((r) => `${r.label} ${r.cells.join(' ')}`).join(' ')}`;
    case 'diagram': return `${b.title} ${b.nodes.map((n) => `${n.label} ${n.detail || ''}`).join(' ')}`;
    case 'stepper': return `${b.title} ${b.steps.map((s) => `${s.title} ${s.text}`).join(' ')}`;
    case 'timeline': return b.items.map((i) => `${i.label} ${i.text}`).join(' ');
    default: return '';
  }
}

export function buildTopicIndex(topics) {
  return topics.map((t) => ({
    id: t.id,
    title: new Set(tokenize(t.title)),
    tags: new Set(tokenize(`${(t.tags || []).join(' ')} ${t.category}`)),
    summary: new Set(tokenize(t.summary || '')),
    sections: t.sections.map((s) => ({ id: s.id, title: s.title, titleTokens: new Set(tokenize(s.title)), tokens: new Set(tokenize(s.blocks.map(blockText).join(' '))) })),
    questions: new Set(tokenize([...t.quiz.map((q) => q.prompt), ...t.interview.map((q) => q.question), ...t.flashcards.map((f) => `${f.front} ${f.back}`)].join(' '))),
  }));
}

function matchSet(set, tok) {
  if (set.has(tok)) return 1;
  if (tok.length >= 3) for (const w of set) if (w.startsWith(tok)) return 0.6;
  return 0;
}

export function searchTopics(index, query, limit = 12) {
  const toks = queryTokens(query);
  if (!toks.length) return [];
  const out = [];
  for (const doc of index) {
    let total = 0;
    const secHits = new Map();
    let ok = true;
    for (const tok of toks) {
      let best = 0;
      const tryField = (set, w) => { const m = matchSet(set, tok); if (m * w > best) best = m * w; };
      tryField(doc.title, 10);
      tryField(doc.tags, 6);
      tryField(doc.summary, 4);
      tryField(doc.questions, 1.5);
      for (const s of doc.sections) {
        const mt = matchSet(s.titleTokens, tok);
        const mb = matchSet(s.tokens, tok);
        const m = Math.max(mt * 5, mb * 2);
        if (m > 0) secHits.set(s.id, (secHits.get(s.id) || 0) + m);
        if (m > best) best = m;
      }
      if (best === 0) { ok = false; break; }
      total += best;
    }
    if (!ok) continue;
    const sections = [...secHits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => doc.sections.find((s) => s.id === id));
    out.push({ topicId: doc.id, score: total, sections: sections.map((s) => ({ id: s.id, title: s.title })) });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

/**
 * notesIndex: { docs: [{p, t, a}], terms: { token: [docIdx...] } } (see scripts/build.mjs).
 * The last query word is also matched as a prefix so results appear while typing.
 */
export function searchNotes(notesIndex, query, limit = 25) {
  const toks = queryTokens(query);
  if (!toks.length) return [];
  const terms = notesIndex.terms;
  const keys = Object.keys(terms);
  let acc = null;
  toks.forEach((tok, i) => {
    let ids;
    if (terms[tok]) ids = new Set(terms[tok]);
    else ids = new Set();
    if (i === toks.length - 1 && tok.length >= 2) for (const k of keys) if (k.startsWith(tok) && k !== tok) for (const d of terms[k]) ids.add(d);
    acc = acc === null ? ids : new Set([...acc].filter((d) => ids.has(d)));
  });
  const results = [...(acc || [])].map((idx) => {
    const d = notesIndex.docs[idx];
    const title = new Set(tokenize(d.t));
    const path = new Set(tokenize(d.p));
    let score = 0;
    for (const tok of toks) score += (matchSet(title, tok) * 6) + (matchSet(path, tok) * 2) + 1;
    return { path: d.p, title: d.t, area: d.a, score };
  });
  results.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  return results.slice(0, limit);
}
