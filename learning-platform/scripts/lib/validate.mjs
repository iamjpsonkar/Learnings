// Content validation shared by the CLI (validate-content.mjs), the build, and tests.
// Pure functions: they return { errors: string[], warnings: string[] } and never throw on bad content.
import fs from 'node:fs';
import path from 'node:path';

export const DEMO_IDS = ['sorting', 'binary-search', 'token-bucket', 'lru-cache', 'load-balancer', 'cidr', 'dp-grid', 'reconcile-loop'];
export const SECTION_KINDS = ['intro', 'why', 'concepts', 'how', 'example', 'code', 'mistakes', 'best-practices', 'advanced', 'related'];
export const LEVELS = ['beginner', 'intermediate', 'advanced'];
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const BLOCK_TYPES = ['md', 'code', 'callout', 'tabs', 'reveal', 'expand', 'compare', 'diagram', 'stepper', 'timeline', 'image', 'demo'];
const LANGS = ['python', 'javascript', 'bash', 'yaml', 'json', 'sql', 'dockerfile', 'nginx', 'html', 'css', 'hcl', 'text', 'java', 'ini', 'jsx'];
const MIN = { quiz: 8, exercises: 3, interview: 5, flashcards: 8, sections: 8, mistakes: 3 };

const isStr = (v, min = 1) => typeof v === 'string' && v.trim().length >= min;
const isArr = (v) => Array.isArray(v);

export function validateCatalog(catalog) {
  const errors = [];
  const warnings = [];
  const cats = new Set();
  for (const c of catalog.categories || []) {
    if (cats.has(c.id)) errors.push(`catalog: duplicate category ${c.id}`);
    cats.add(c.id);
  }
  const ids = new Set();
  for (const t of catalog.topics || []) {
    if (!ID_RE.test(t.id || '')) errors.push(`catalog: bad topic id "${t.id}"`);
    if (ids.has(t.id)) errors.push(`catalog: duplicate topic ${t.id}`);
    ids.add(t.id);
    if (!cats.has(t.category)) errors.push(`catalog: ${t.id} has unknown category ${t.category}`);
    if (!LEVELS.includes(t.level)) errors.push(`catalog: ${t.id} has bad level ${t.level}`);
  }
  for (const t of catalog.topics || []) {
    for (const f of ['prerequisites', 'related']) {
      for (const r of t[f] || []) {
        if (!ids.has(r)) errors.push(`catalog: ${t.id}.${f} references unknown topic ${r}`);
        if (r === t.id) errors.push(`catalog: ${t.id}.${f} references itself`);
      }
    }
  }
  // prerequisite graph must be a DAG
  const state = new Map();
  const byId = new Map((catalog.topics || []).map((t) => [t.id, t]));
  const visit = (id, stack) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { errors.push(`catalog: prerequisite cycle: ${[...stack, id].join(' -> ')}`); return; }
    state.set(id, 1);
    for (const p of byId.get(id)?.prerequisites || []) if (byId.has(p)) visit(p, [...stack, id]);
    state.set(id, 2);
  };
  for (const id of ids) visit(id, []);
  const pathIds = new Set();
  for (const p of catalog.paths || []) {
    if (pathIds.has(p.id)) errors.push(`catalog: duplicate path ${p.id}`);
    pathIds.add(p.id);
    for (const t of p.topics || []) if (!ids.has(t)) errors.push(`catalog: path ${p.id} references unknown topic ${t}`);
  }
  return { errors, warnings };
}

function exists(repoRoot, rel) {
  if (!isStr(rel) || rel.includes('..') || path.isAbsolute(rel)) return false;
  return fs.existsSync(path.join(repoRoot, rel));
}

function checkDiagram(d, where, E, W) {
  if (!['LR', 'TB'].includes(d.direction)) E(`${where}: direction must be LR or TB`);
  if (!isArr(d.nodes) || d.nodes.length < 3) { E(`${where}: needs >= 3 nodes`); return; }
  if (d.nodes.length > 14) W(`${where}: ${d.nodes.length} nodes is crowded (aim for 4-12)`);
  const ids = new Set();
  for (const n of d.nodes) {
    if (!isStr(n.id) || !isStr(n.label)) E(`${where}: node needs id and label`);
    if (ids.has(n.id)) E(`${where}: duplicate node id ${n.id}`);
    ids.add(n.id);
    if (!isStr(n.detail)) W(`${where}: node ${n.id} has no detail`);
  }
  if (!isArr(d.edges) || d.edges.length < 2) E(`${where}: needs >= 2 edges`);
  for (const e of d.edges || []) {
    if (!isArr(e) || e.length < 2 || e.length > 3) { E(`${where}: edge must be [from, to, label?]`); continue; }
    if (!ids.has(e[0])) E(`${where}: edge from unknown node ${e[0]}`);
    if (!ids.has(e[1])) E(`${where}: edge to unknown node ${e[1]}`);
  }
}

function checkBlocks(blocks, where, ctx) {
  const { E, W, repoRoot } = ctx;
  if (!isArr(blocks) || blocks.length === 0) { E(`${where}: blocks must be a non-empty array`); return; }
  blocks.forEach((b, i) => {
    const w = `${where}.blocks[${i}]`;
    if (!b || typeof b !== 'object') { E(`${w}: not an object`); return; }
    if (!BLOCK_TYPES.includes(b.t)) { E(`${w}: unknown block type "${b.t}"`); return; }
    ctx.blockCounts[b.t] = (ctx.blockCounts[b.t] || 0) + 1;
    switch (b.t) {
      case 'md':
        if (!isStr(b.text)) E(`${w}: md needs text`);
        else if (b.text.split(/\s+/).length > 220 && !/\n\s*([-*]|\d+\.)\s|\n\|/.test(b.text)) W(`${w}: long md block (${b.text.split(/\s+/).length} words); break it up`);
        break;
      case 'code':
        if (!isStr(b.code)) E(`${w}: code needs code`);
        if (!LANGS.includes(b.lang)) E(`${w}: lang "${b.lang}" not in ${LANGS.join(',')}`);
        if (b.file !== undefined && !exists(repoRoot, b.file)) E(`${w}: file "${b.file}" does not exist in repo`);
        break;
      case 'callout':
        if (!['tip', 'warn', 'note'].includes(b.tone)) E(`${w}: tone must be tip|warn|note`);
        if (!isStr(b.text)) E(`${w}: callout needs text`);
        break;
      case 'tabs':
        if (!isArr(b.tabs) || b.tabs.length < 2 || b.tabs.length > 5) E(`${w}: tabs needs 2-5 tabs`);
        (b.tabs || []).forEach((t, j) => { if (!isStr(t.label)) E(`${w}.tabs[${j}]: needs label`); checkBlocks(t.blocks, `${w}.tabs[${j}]`, ctx); });
        break;
      case 'reveal':
        if (!isStr(b.prompt)) E(`${w}: reveal needs prompt`);
        checkBlocks(b.blocks, w, ctx);
        break;
      case 'expand':
        if (!isStr(b.title)) E(`${w}: expand needs title`);
        checkBlocks(b.blocks, w, ctx);
        break;
      case 'compare':
        if (!isStr(b.title)) E(`${w}: compare needs title`);
        if (!isArr(b.columns) || b.columns.length < 2 || b.columns.length > 4) E(`${w}: compare needs 2-4 columns`);
        if (!isArr(b.rows) || b.rows.length < 2) E(`${w}: compare needs >= 2 rows`);
        (b.rows || []).forEach((r, j) => {
          if (!isStr(r.label)) E(`${w}.rows[${j}]: needs label`);
          if (!isArr(r.cells) || r.cells.length !== (b.columns || []).length) E(`${w}.rows[${j}]: cells length must equal columns length`);
        });
        break;
      case 'diagram':
        if (!isStr(b.title)) E(`${w}: diagram needs title`);
        checkDiagram(b, w, E, W);
        break;
      case 'stepper': {
        if (!isStr(b.title)) E(`${w}: stepper needs title`);
        if (!isArr(b.steps) || b.steps.length < 3 || b.steps.length > 9) E(`${w}: stepper needs 3-9 steps`);
        let nodeIds = null;
        if (b.diagram) { checkDiagram(b.diagram, `${w}.diagram`, E, W); nodeIds = new Set((b.diagram.nodes || []).map((n) => n.id)); }
        (b.steps || []).forEach((s, j) => {
          if (!isStr(s.title) || !isStr(s.text)) E(`${w}.steps[${j}]: needs title and text`);
          for (const h of s.highlight || []) {
            if (!nodeIds) E(`${w}.steps[${j}]: highlight used without diagram`);
            else if (!nodeIds.has(h)) E(`${w}.steps[${j}]: highlight "${h}" is not a diagram node`);
          }
        });
        break;
      }
      case 'timeline':
        if (!isArr(b.items) || b.items.length < 2) E(`${w}: timeline needs >= 2 items`);
        (b.items || []).forEach((it, j) => { if (!isStr(it.label) || !isStr(it.text)) E(`${w}.items[${j}]: needs label and text`); });
        break;
      case 'image':
        if (!exists(repoRoot, b.src)) E(`${w}: image "${b.src}" does not exist in repo`);
        else if (!/\.(png|jpe?g|gif|svg)$/i.test(b.src)) E(`${w}: image must be png/jpg/gif/svg`);
        if (!isStr(b.alt)) E(`${w}: image needs alt text`);
        break;
      case 'demo':
        if (!DEMO_IDS.includes(b.id)) E(`${w}: unknown demo "${b.id}" (allowed: ${DEMO_IDS.join(', ')})`);
        break;
    }
  });
}

export function validateQuestion(q, where, E, W) {
  if (!ID_RE.test(q.id || '')) E(`${where}: bad id "${q.id}"`);
  if (!['mcq', 'multi', 'tf', 'short'].includes(q.type)) { E(`${where}: bad type "${q.type}"`); return; }
  if (!['concept', 'code', 'debug', 'scenario'].includes(q.kind)) E(`${where}: bad kind "${q.kind}"`);
  if (![1, 2, 3].includes(q.difficulty)) E(`${where}: difficulty must be 1, 2 or 3`);
  if (!isStr(q.prompt, 8)) E(`${where}: prompt too short`);
  if (!isStr(q.explain, 8)) E(`${where}: needs explain`);
  if (!isStr(q.hint)) W(`${where}: no hint`);
  if ((q.kind === 'code' || q.kind === 'debug') && !(q.code && isStr(q.code.code) && LANGS.includes(q.code.lang))) E(`${where}: kind ${q.kind} requires code {lang, code}`);
  if (q.type === 'mcq' || q.type === 'multi') {
    if (!isArr(q.options) || q.options.length < 3 || q.options.length > 5) { E(`${where}: options must have 3-5 entries`); return; }
    if (new Set(q.options).size !== q.options.length) E(`${where}: duplicate options`);
    if (q.options.some((o) => /all of the above|none of the above/i.test(o))) W(`${where}: avoid "all/none of the above"`);
    const n = q.options.length;
    if (q.type === 'mcq') {
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= n) E(`${where}: mcq answer must be a valid option index`);
    } else if (!isArr(q.answer) || q.answer.length < 2 || q.answer.some((a) => !Number.isInteger(a) || a < 0 || a >= n) || new Set(q.answer).size !== q.answer.length) {
      E(`${where}: multi answer must be >= 2 distinct valid indexes`);
    } else if (q.answer.length === n) W(`${where}: multi answer selects every option`);
    const correct = new Set(q.type === 'mcq' ? [q.answer] : q.answer || []);
    for (const k of Object.keys(q.wrong || {})) {
      if (!/^\d+$/.test(k) || +k >= n) E(`${where}: wrong key "${k}" invalid`);
      else if (correct.has(+k)) E(`${where}: wrong["${k}"] explains a correct option`);
    }
    const missing = q.options.map((_, i) => i).filter((i) => !correct.has(i) && !(q.wrong && isStr(q.wrong[String(i)])));
    if (missing.length) W(`${where}: no wrong-answer explanation for option(s) ${missing.join(',')}`);
  } else if (q.type === 'tf') {
    if (typeof q.answer !== 'boolean') E(`${where}: tf answer must be boolean`);
  } else if (q.type === 'short') {
    if (!isArr(q.accept) || q.accept.length === 0 || q.accept.some((a) => !isStr(a) || a !== a.toLowerCase())) E(`${where}: short needs non-empty lower-case accept[]`);
    if (!isStr(q.modelAnswer)) E(`${where}: short needs modelAnswer`);
  }
}

export function validateTopic(topic, catalogIndex, repoRoot) {
  const errors = [];
  const warnings = [];
  const id = topic && topic.id;
  const E = (m) => errors.push(`${id || '?'}: ${m}`);
  const W = (m) => warnings.push(`${id || '?'}: ${m}`);
  if (!catalogIndex.has(id)) { E('id is not in catalog.json'); return { errors, warnings }; }
  for (const f of ['category', 'level', 'prerequisites', 'related', 'title']) if (f in topic) E(`must not define "${f}" (owned by catalog.json)`);
  if (!isStr(topic.summary, 20) || topic.summary.length > 220) E('summary must be 20-220 chars');
  if (!Number.isInteger(topic.minutes) || topic.minutes < 5 || topic.minutes > 120) E('minutes must be an integer 5-120');
  if (!isArr(topic.tags) || topic.tags.length < 2) E('tags needs >= 2 entries');
  if (!isArr(topic.sources) || topic.sources.length === 0) E('sources must list at least one repo file');
  for (const s of topic.sources || []) if (!exists(repoRoot, s.path)) E(`source "${s.path}" does not exist in repo`);

  const r = topic.recap;
  if (!r || !isStr(r.summary, 20)) E('recap.summary missing');
  else {
    if (!isArr(r.keyPoints) || r.keyPoints.length < 4) E('recap.keyPoints needs >= 4');
    if (!isArr(r.definitions) || r.definitions.length < 3) E('recap.definitions needs >= 3');
    (r.definitions || []).forEach((d, i) => { if (!isStr(d.term) || !isStr(d.meaning)) E(`recap.definitions[${i}] needs term and meaning`); });
  }

  const ctx = { E, W, repoRoot, blockCounts: {} };
  if (!isArr(topic.sections) || topic.sections.length < MIN.sections) E(`needs >= ${MIN.sections} sections`);
  const secIds = new Set();
  const kinds = new Set();
  (topic.sections || []).forEach((s, i) => {
    const w = `sections[${i}]`;
    if (!ID_RE.test(s.id || '')) E(`${w}: bad id`);
    if (secIds.has(s.id)) E(`${w}: duplicate id ${s.id}`);
    secIds.add(s.id);
    if (!SECTION_KINDS.includes(s.kind)) E(`${w}: bad kind "${s.kind}"`);
    kinds.add(s.kind);
    if (!isStr(s.title)) E(`${w}: needs title`);
    if (!LEVELS.includes(s.level)) E(`${w}: bad level`);
    if (!['repo', 'supplement'].includes(s.origin)) E(`${w}: origin must be repo|supplement`);
    checkBlocks(s.blocks, w, ctx);
  });
  for (const k of ['intro', 'why', 'concepts', 'how', 'mistakes', 'best-practices']) if (!kinds.has(k)) W(`no "${k}" section`);
  const bc = ctx.blockCounts;
  if (!(bc.diagram || bc.stepper)) E('needs at least one diagram or stepper block');
  if (!(bc.compare || bc.tabs)) W('no compare/tabs block');
  if ((bc.reveal || 0) < 2) W('fewer than 2 reveal challenges');
  if ((bc.code || 0) < 2) W('fewer than 2 code blocks');
  if (!bc.expand) W('no expand block for advanced material');

  const uniq = (list, label, idf = 'id') => {
    const seen = new Set();
    (list || []).forEach((x, i) => {
      if (!x || !ID_RE.test(x[idf] || '')) E(`${label}[${i}]: bad id`);
      else if (seen.has(x[idf])) E(`${label}[${i}]: duplicate id ${x[idf]}`);
      else seen.add(x[idf]);
    });
  };

  if (!isArr(topic.mistakes) || topic.mistakes.length < MIN.mistakes) E(`needs >= ${MIN.mistakes} mistakes`);
  uniq(topic.mistakes, 'mistakes');
  (topic.mistakes || []).forEach((m, i) => { for (const f of ['title', 'wrong', 'why', 'fix']) if (!isStr(m[f])) E(`mistakes[${i}]: missing ${f}`); });

  if (!isArr(topic.quiz) || topic.quiz.length < MIN.quiz) E(`quiz needs >= ${MIN.quiz} questions`);
  uniq(topic.quiz, 'quiz');
  (topic.quiz || []).forEach((q, i) => validateQuestion(q, `quiz[${i}]`, E, W));
  const qs = topic.quiz || [];
  if (qs.filter((q) => q.type === 'tf').length < 2) W('quiz: fewer than 2 true/false');
  if (!qs.some((q) => q.type === 'multi' || q.type === 'short')) W('quiz: no multi/short question');
  if (!qs.some((q) => q.kind === 'code' || q.kind === 'debug')) W('quiz: no code/debug question');
  if (!qs.some((q) => q.kind === 'scenario')) W('quiz: no scenario question');
  if (new Set(qs.map((q) => q.difficulty)).size < 3) W('quiz: should cover difficulties 1, 2 and 3');
  const mcqs = qs.filter((q) => q.type === 'mcq');
  if (mcqs.length >= 4) {
    const dist = [0, 1, 2, 3, 4].map((k) => mcqs.filter((q) => q.answer === k).length);
    if (Math.max(...dist) > Math.ceil(mcqs.length * 0.6)) W(`quiz: correct mcq answer position is skewed (${dist.join('/')})`);
  }

  if (!isArr(topic.exercises) || topic.exercises.length < MIN.exercises) E(`exercises needs >= ${MIN.exercises}`);
  uniq(topic.exercises, 'exercises');
  (topic.exercises || []).forEach((x, i) => {
    const w = `exercises[${i}]`;
    if (![1, 2, 3].includes(x.difficulty)) E(`${w}: bad difficulty`);
    if (!['concept', 'code', 'debug', 'scenario', 'design', 'implementation'].includes(x.kind)) E(`${w}: bad kind "${x.kind}"`);
    for (const f of ['title', 'objective', 'statement', 'expected', 'explanation']) if (!isStr(x[f])) E(`${w}: missing ${f}`);
    if (!isArr(x.concepts) || x.concepts.length === 0) E(`${w}: needs concepts[]`);
    if (!isArr(x.hints) || x.hints.length < 2 || x.hints.some((h) => !isStr(h))) E(`${w}: needs >= 2 hints`);
    if (!isArr(x.checklist) || x.checklist.length < 2) E(`${w}: needs checklist (>= 2)`);
    if (x.starter && !(isStr(x.starter.code) && LANGS.includes(x.starter.lang))) E(`${w}: bad starter`);
    checkBlocks(x.solution, `${w}.solution`, ctx);
  });
  const ex = topic.exercises || [];
  if (new Set(ex.map((x) => x.difficulty)).size < 3) W('exercises: should cover difficulties 1, 2 and 3');
  if (!ex.some((x) => ['debug', 'scenario', 'design'].includes(x.kind))) W('exercises: no debug/scenario/design exercise');

  if (!isArr(topic.interview) || topic.interview.length < MIN.interview) E(`interview needs >= ${MIN.interview}`);
  uniq(topic.interview, 'interview');
  let withFollow = 0;
  (topic.interview || []).forEach((x, i) => {
    const w = `interview[${i}]`;
    if (![1, 2, 3].includes(x.level)) E(`${w}: bad level`);
    if (!['conceptual', 'coding', 'scenario', 'debugging'].includes(x.type)) E(`${w}: bad type "${x.type}"`);
    for (const f of ['question', 'hint', 'answer']) if (!isStr(x[f])) E(`${w}: missing ${f}`);
    if (!isArr(x.keyPoints) || x.keyPoints.length < 3) E(`${w}: keyPoints needs >= 3`);
    if (!isArr(x.commonWrong) || x.commonWrong.length < 1) E(`${w}: commonWrong needs >= 1`);
    (x.commonWrong || []).forEach((c, j) => { if (!isStr(c.answer) || !isStr(c.why)) E(`${w}.commonWrong[${j}]: needs answer and why`); });
    if (isArr(x.followups) && x.followups.length) {
      withFollow++;
      x.followups.forEach((f, j) => { if (!isStr(f.q) || !isStr(f.a)) E(`${w}.followups[${j}]: needs q and a`); });
    }
  });
  if (withFollow < 3) W('interview: fewer than 3 questions have follow-ups');
  const iv = topic.interview || [];
  if (new Set(iv.map((x) => x.level)).size < 3) W('interview: should cover levels 1, 2 and 3');
  if (new Set(iv.map((x) => x.type)).size < 2) W('interview: should use at least two types');

  if (!isArr(topic.flashcards) || topic.flashcards.length < MIN.flashcards) E(`flashcards needs >= ${MIN.flashcards}`);
  uniq(topic.flashcards, 'flashcards');
  (topic.flashcards || []).forEach((f, i) => {
    if (!['concept', 'definition'].includes(f.kind)) E(`flashcards[${i}]: kind must be concept|definition`);
    if (!isStr(f.front) || !isStr(f.back)) E(`flashcards[${i}]: needs front and back`);
    else if (f.back.length > 400) W(`flashcards[${i}]: back is long (${f.back.length} chars)`);
  });

  return { errors, warnings };
}

export function loadCatalog(root) {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'content', 'catalog.json'), 'utf8'));
  return catalog;
}
