#!/usr/bin/env node
// Build the static site into learning-platform/dist (never committed; GitHub Actions builds it on every deploy).
//   node scripts/build.mjs [--strict] [--lenient] [--base /Learnings/]
// --strict : fail unless every catalog topic has an authored file (the deploy workflow uses this)
// Steps: validate content -> copy web/ -> bundle topics -> convert repo notes/notebooks to a browsable library
//        (+ referenced images only) -> build full-text index -> write build info.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateCatalog, validateTopic } from './lib/validate.mjs';
import { tokenize } from '../web/js/engine/search.js';
import { bustModuleImports, bustHtml, buildId } from './lib/cachebust.mjs';
import { buildServiceWorker, precacheList } from './lib/swgen.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '..');
const repoRoot = path.resolve(platformRoot, '..');
const dist = path.join(platformRoot, 'dist');
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const lenient = args.includes('--lenient'); // local development only: skip topic files that do not validate yet instead of failing
const baseArg = args.includes('--base') ? args[args.indexOf('--base') + 1] : process.env.PAGES_BASE;

const log = (m) => console.log(`[build] ${m}`);
const fail = (m) => { console.error(`[build] ERROR ${m}`); process.exit(1); };

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const IMAGE_RE = /\.(png|jpe?g|gif|svg|webp)$/i;
const EXCLUDE_DIR = /(^|\/)(node_modules|\.github|learning-platform|\.venv|venv|__pycache__)(\/|$)/;

function repoFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, maxBuffer: 1 << 28 }).toString('utf8');
    return out.split('\0').filter(Boolean);
  } catch (e) {
    log(`git ls-files unavailable (${e.message}); walking the filesystem instead`);
    const out = [];
    const walk = (d) => {
      for (const ent of fs.readdirSync(path.join(repoRoot, d), { withFileTypes: true })) {
        const rel = path.posix.join(d, ent.name);
        if (ent.name === '.git' || EXCLUDE_DIR.test(rel)) continue;
        if (ent.isDirectory()) walk(rel); else out.push(rel);
      }
    };
    walk('');
    return out.map((p) => p.replace(/^\//, ''));
  }
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

function dirSize(d) {
  let n = 0;
  for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, ent.name);
    n += ent.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return n;
}

// ------------------------------------------------------------------ 1. validate + bundle content
const catalog = JSON.parse(fs.readFileSync(path.join(platformRoot, 'content/catalog.json'), 'utf8'));
const catResult = validateCatalog(catalog);
if (catResult.errors.length) fail(`catalog invalid:\n  ${catResult.errors.join('\n  ')}`);
const catIndex = new Map(catalog.topics.map((t) => [t.id, t]));

const topicsDir = path.join(platformRoot, 'content/topics');
const topics = {};
const problems = [];
for (const f of fs.readdirSync(topicsDir).filter((x) => x.endsWith('.json')).sort()) {
  let topic;
  try { topic = JSON.parse(fs.readFileSync(path.join(topicsDir, f), 'utf8')); } catch (e) { problems.push(`${f}: invalid JSON: ${e.message}`); continue; }
  const r = validateTopic(topic, catIndex, repoRoot);
  if (path.basename(f, '.json') !== topic.id) r.errors.push(`${f}: filename must equal id`);
  if (r.errors.length) problems.push(...r.errors);
  else topics[topic.id] = { ...catIndex.get(topic.id), ...topic };
}
if (problems.length && lenient && !strict) log(`WARNING --lenient: skipped invalid topic files (${problems.length} problem(s)); first: ${problems[0]}`);
else if (problems.length) fail(`content invalid (${problems.length}):\n  ${problems.join('\n  ')}`);
const missing = catalog.topics.filter((t) => !topics[t.id]).map((t) => t.id);
if (missing.length) {
  if (strict) fail(`strict: missing topic files: ${missing.join(', ')}`);
  log(`WARNING ${missing.length} catalog topic(s) have no content yet and are hidden: ${missing.join(', ')}`);
}
// Hide unauthored topics from the shipped catalog so the map/paths never link to nothing.
const present = new Set(Object.keys(topics));
const shippedCatalog = {
  categories: catalog.categories,
  topics: catalog.topics.filter((t) => present.has(t.id)).map((t) => ({ ...t, prerequisites: t.prerequisites.filter((p) => present.has(p)), related: t.related.filter((r) => present.has(r)) })),
  paths: catalog.paths.map((p) => ({ ...p, topics: p.topics.filter((t) => present.has(t)) })).filter((p) => p.topics.length),
};
for (const t of shippedCatalog.topics) {
  topics[t.id].prerequisites = t.prerequisites;
  topics[t.id].related = t.related;
}

// ------------------------------------------------------------------ 2. fresh dist + copy web
fs.rmSync(dist, { recursive: true, force: true });
copyDir(path.join(platformRoot, 'web'), dist);
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
fs.mkdirSync(path.join(dist, 'data'), { recursive: true });

let repoUrl = 'https://github.com/iamjpsonkar/Learnings';
let branch = 'main';
let commit = 'unknown';
try {
  const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: repoRoot }).toString().trim();
  const m = remote.match(/github\.com[:/](.+?)(\.git)?$/);
  if (m) repoUrl = `https://github.com/${m[1]}`;
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoRoot }).toString().trim();
} catch { /* not a git checkout; defaults are fine */ }
const repoName = repoUrl.split('/').pop();

fs.writeFileSync(path.join(dist, 'data/content.json'), JSON.stringify({ catalog: shippedCatalog, topics, repo: { url: repoUrl, branch } }));
log(`bundled ${Object.keys(topics).length} topics (${(fs.statSync(path.join(dist, 'data/content.json')).size / 1024).toFixed(0)} KB)`);

// ------------------------------------------------------------------ 2b. cache-busting
// Every module/stylesheet/data URL gets ?v=<id> so a deploy is one consistent set of files (see scripts/lib/cachebust.mjs).
const listFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const stampTargets = [...listFiles(path.join(dist, 'js')), ...listFiles(path.join(dist, 'css')), path.join(dist, 'index.html'), path.join(dist, 'data/content.json')];
const siteId = buildId(stampTargets.map((f) => ({ name: path.relative(dist, f), bytes: fs.readFileSync(f) })));
for (const f of stampTargets.filter((x) => x.endsWith('.js'))) {
  let src = fs.readFileSync(f, 'utf8');
  src = bustModuleImports(src, siteId).replace(/__BUILD_ID__/g, siteId);
  fs.writeFileSync(f, src);
}
fs.writeFileSync(path.join(dist, 'index.html'), bustHtml(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), siteId));
log(`cache-busting id ${siteId} applied to ${stampTargets.length} files`);

// ------------------------------------------------------------------ 3. notes library
const files = repoFiles().filter((f) => !EXCLUDE_DIR.test(f));
const fileSet = new Set(files);
const noteSources = files.filter((f) => /\.(md|ipynb)$/i.test(f));
const imagesNeeded = new Set();
const docs = [];
const termMap = new Map();
let notebookCount = 0;

function notebookToMarkdown(file, raw) {
  let nb;
  try { nb = JSON.parse(raw); } catch { return null; }
  const lang = (nb.metadata && nb.metadata.language_info && nb.metadata.language_info.name) || 'python';
  const parts = [`> Jupyter notebook \`${file}\`. Cell outputs and embedded images are omitted here; open the notebook on GitHub for them.\n`];
  for (const cell of nb.cells || []) {
    const src = Array.isArray(cell.source) ? cell.source.join('') : String(cell.source || '');
    if (!src.trim()) continue;
    if (cell.cell_type === 'markdown') parts.push(src);
    else if (cell.cell_type === 'code') parts.push('```' + lang + '\n' + src.replace(/\n+$/, '') + '\n```');
  }
  return parts.join('\n\n');
}

const titleFrom = (text, file) => {
  const m = text.match(/^\s*#\s+(.+?)\s*#*\s*$/m);
  const t = m ? m[1].replace(/[`*_]/g, '').trim() : null;
  if (t && t.length > 1) return t.slice(0, 120);
  const base = path.posix.basename(file).replace(/\.(md|ipynb)$/i, '').replace(/[-_]+/g, ' ');
  return base.charAt(0).toUpperCase() + base.slice(1);
};

function collectImages(text, file) {
  const dir = path.posix.dirname(file);
  const found = [];
  for (const m of text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) found.push(m[1]);
  for (const m of text.matchAll(/<img\s[^>]*src=["']([^"']+)["']/gi)) found.push(m[1]);
  for (const ref of found) {
    if (/^[a-z]+:|^#|^\/\//i.test(ref)) continue;
    let rel;
    try { rel = decodeURIComponent(ref.split(/[?#]/)[0]); } catch { continue; }
    const resolved = path.posix.normalize(path.posix.join(dir, rel));
    if (resolved.startsWith('..')) continue;
    if (fileSet.has(resolved) && IMAGE_RE.test(resolved)) imagesNeeded.add(resolved);
  }
}

for (const file of noteSources) {
  const raw = fs.readFileSync(path.join(repoRoot, file), 'utf8');
  const isNb = /\.ipynb$/i.test(file);
  const text = isNb ? notebookToMarkdown(file, raw) : raw;
  if (text === null) { log(`skipped unreadable notebook ${file}`); continue; }
  if (isNb) notebookCount++;
  const out = path.join(dist, 'notes', isNb ? `${file}.md` : file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text);
  collectImages(text, file);
  const title = titleFrom(text, file);
  const idx = docs.length;
  docs.push({ p: file, t: title, a: file.split('/')[0] || 'root', k: isNb ? 'nb' : 'md', s: text.length });
  const headings = [...text.matchAll(/^#{1,4}\s+(.+)$/gm)].map((m) => m[1]).join(' ');
  const tokens = new Set(tokenize(`${title} ${title} ${headings} ${file} ${text.replace(/```[\s\S]*?```/g, (b) => b.slice(0, 600))}`));
  for (const tok of tokens) {
    if (tok.length > 28 || /^\d+$/.test(tok)) continue;
    let arr = termMap.get(tok);
    if (!arr) termMap.set(tok, (arr = []));
    arr.push(idx);
  }
}

// images referenced by curated topics
for (const t of Object.values(topics)) {
  const walk = (blocks) => {
    for (const b of blocks || []) {
      if (b.t === 'image') imagesNeeded.add(b.src);
      if (b.blocks) walk(b.blocks);
      if (b.tabs) b.tabs.forEach((x) => walk(x.blocks));
    }
  };
  t.sections.forEach((s) => walk(s.blocks));
  t.exercises.forEach((e) => walk(e.solution));
}

let imageBytes = 0;
let imageCount = 0;
const skippedImages = [];
for (const img of [...imagesNeeded].sort()) {
  const src = path.join(repoRoot, img);
  const size = fs.statSync(src).size;
  if (size > MAX_IMAGE_BYTES) { skippedImages.push(`${img} (${(size / 1048576).toFixed(1)} MB)`); continue; }
  copyFile(src, path.join(dist, 'notes', img));
  imageBytes += size;
  imageCount++;
}
if (skippedImages.length) log(`skipped ${skippedImages.length} oversized image(s): ${skippedImages.join(', ')}`);

// Drop terms that appear in most documents (no discriminating value) to keep the index small.
const maxDf = Math.floor(docs.length * 0.5);
const terms = {};
for (const [tok, arr] of [...termMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) if (arr.length <= maxDf) terms[tok] = arr;
const copiedImages = [...imagesNeeded].filter((i) => fs.existsSync(path.join(dist, 'notes', i))).sort();
fs.writeFileSync(path.join(dist, 'data/notes-index.json'), JSON.stringify({ docs, images: copiedImages }));
fs.writeFileSync(path.join(dist, 'data/notes-search.json'), JSON.stringify({ terms }));
log(`library: ${docs.length} notes (${notebookCount} notebooks), ${imageCount} images (${(imageBytes / 1048576).toFixed(1)} MB), ${Object.keys(terms).length} search terms`);

// ------------------------------------------------------------------ 4. base path, 404, build info
const base = baseArg ? (baseArg.endsWith('/') ? baseArg : `${baseArg}/`) : `/${repoName}/`;
fs.writeFileSync(path.join(dist, '404.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Redirecting…</title><meta http-equiv="refresh" content="0; url=${base}"><link rel="canonical" href="${base}"></head><body><p>Page not found. <a href="${base}">Open the learning platform</a>.</p><script>location.replace(${JSON.stringify(base)});</script></body></html>\n`);
fs.writeFileSync(path.join(dist, 'data/build-info.json'), JSON.stringify({ commit, id: siteId, builtAt: new Date().toISOString(), topics: Object.keys(topics).length, notes: docs.length }));

// ------------------------------------------------------------------ 5. service worker (offline use)
const rel = (f) => path.relative(dist, f).split(path.sep).join('/');
fs.writeFileSync(path.join(dist, 'sw.js'), buildServiceWorker({ id: siteId, precache: precacheList({ id: siteId, jsFiles: listFiles(path.join(dist, 'js')).map(rel), cssFiles: listFiles(path.join(dist, 'css')).map(rel) }) }));
log('wrote sw.js (offline precache of the app shell, scripts, styles and content bundle)');

const total = dirSize(dist);
log(`done: dist is ${(total / 1048576).toFixed(1)} MB`);
if (total > 200 * 1048576) log('WARNING dist exceeds 200 MB; GitHub Pages sites are limited to 1 GB, consider trimming images');
