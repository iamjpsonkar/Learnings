#!/usr/bin/env node
// Post-build integrity check of dist/: every file the site references exists, there are no root-absolute URLs
// (which break under a GitHub Pages sub-path), module imports resolve, and content references are satisfied.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
const errors = [];
const err = (m) => errors.push(m);
if (!fs.existsSync(dist)) { console.error('dist/ not found; run the build first'); process.exit(1); }
const exists = (rel) => fs.existsSync(path.join(dist, rel.split('?')[0]));
const info = JSON.parse(fs.readFileSync(path.join(dist, 'data/build-info.json'), 'utf8'));
const vId = info.id;
if (!/^[0-9a-f]{10}$/.test(String(vId))) err('build-info.json: missing cache-busting id');

// 1. index.html assets
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  const u = m[1];
  if (/^(https?:|data:|mailto:)/.test(u)) continue;
  if (u.startsWith('/')) err(`index.html: root-absolute URL ${u}`);
  else if (!exists(u)) err(`index.html: missing asset ${u}`);
  else if (/^(js|css)\//.test(u) && !u.endsWith(`?v=${vId}`)) err(`index.html: ${u} is not stamped with the build id (stale-cache risk)`);
}

// 1b. security headers delivered via <meta>: strict CSP and no inline scripts
const csp = (html.match(/Content-Security-Policy"\s+content="([^"]+)"/) || [])[1] || '';
if (!/script-src 'self'(;|$)/.test(csp) || /unsafe-eval|script-src[^;]*unsafe-inline/.test(csp)) err('index.html: missing or weak Content-Security-Policy (script-src must be \'self\' only)');
if (!/object-src 'none'/.test(csp) || !/base-uri 'none'/.test(csp)) err('index.html: CSP must set object-src and base-uri to none');
if ((html.match(/<script\b(?![^>]*\bsrc=)/g) || []).length) err('index.html: inline <script> found (blocked by the CSP)');

// 2. JS module graph + absolute URL scan
let jsFiles = 0;
const walk = (d) => fs.readdirSync(path.join(dist, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'notes' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
for (const f of walk('js')) {
  jsFiles++;
  const src = fs.readFileSync(path.join(dist, f), 'utf8');
  for (const m of src.matchAll(/(?:import|export)[^'"`;]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] || m[2];
    if (!spec.startsWith('.')) { err(`${f}: bare import "${spec}" (no bundler, so it cannot resolve)`); continue; }
    if (!fs.existsSync(path.resolve(path.dirname(path.join(dist, f)), spec.split('?')[0]))) err(`${f}: unresolved import ${spec}`);
    if (!spec.endsWith(`?v=${vId}`)) err(`${f}: import ${spec} is not stamped with the build id ${vId} (stale-cache risk)`);
  }
  if (src.includes('__BUILD_ID__') && f !== 'js/core/data.js') err(`${f}: unreplaced build-id placeholder`);
  if (f === 'js/core/data.js' && src.includes("BUILD_ID = '__BUILD_ID__'")) err('data.js: build-id placeholder was not replaced');
  for (const m of src.matchAll(/fetch\(\s*['"`](\/[^'"`]*)['"`]/g)) err(`${f}: root-absolute fetch ${m[1]}`);
}

// 3. content bundle references
const bundle = JSON.parse(fs.readFileSync(path.join(dist, 'data/content.json'), 'utf8'));
const notes = JSON.parse(fs.readFileSync(path.join(dist, 'data/notes-index.json'), 'utf8'));
const noteSet = new Set(notes.docs.map((d) => d.p));
for (const d of notes.docs) if (!exists(`notes/${d.k === 'nb' ? `${d.p}.md` : d.p}`)) err(`notes index lists missing file ${d.p}`);
for (const i of notes.images) if (!exists(`notes/${i}`)) err(`notes index lists missing image ${i}`);
let imgRefs = 0;
for (const t of Object.values(bundle.topics)) {
  const visit = (blocks) => { for (const b of blocks || []) { if (b.t === 'image') { imgRefs++; if (!exists(`notes/${b.src}`)) err(`${t.id}: image not shipped ${b.src}`); } visit(b.blocks); (b.tabs || []).forEach((x) => visit(x.blocks)); } };
  t.sections.forEach((s) => visit(s.blocks));
  for (const s of t.sources) if (!noteSet.has(s.path) && !/\.(py|js|yaml|yml|sh|sql|json|html|conf|txt|tf|pgsql|jinja2|png|jpe?g|gif|svg|pdf|ipynb|cfg|ini|toml|css|jsx|env|csv|tsv|pgsql|db)$/i.test(s.path) && !/\/[^/.]+$/.test(s.path)) err(`${t.id}: source ${s.path} is neither a library note nor a recognised code file`);
  for (const id of [...t.prerequisites, ...t.related]) if (!bundle.topics[id]) err(`${t.id}: references missing topic ${id}`);
}
for (const p of bundle.catalog.paths) for (const id of p.topics) if (!bundle.topics[id]) err(`path ${p.id}: missing topic ${id}`);
for (const f of ['data/notes-search.json', 'data/build-info.json', '404.html', '.nojekyll']) if (!exists(f)) err(`missing ${f}`);

// 4. service worker: same id as the build, every precache entry exists, all stamped assets are covered, relative URLs only
const swSrc = exists('sw.js') ? fs.readFileSync(path.join(dist, 'sw.js'), 'utf8') : '';
if (!swSrc) err('missing sw.js');
else {
  const swId = (swSrc.match(/const BUILD_ID = '([0-9a-f]+)'/) || [])[1];
  if (swId !== vId) err(`sw.js build id ${swId} does not match build-info ${vId}`);
  let list = [];
  try { list = JSON.parse((swSrc.match(/const PRECACHE = (\[[\s\S]*?\n\]);/) || [])[1].replace(/;$/, '')); } catch { err('sw.js: cannot read the PRECACHE list'); }
  for (const u of list) { if (u.startsWith('/') || /^[a-z]+:/i.test(u)) err(`sw.js: non-relative precache URL ${u}`); else if (!exists(u)) err(`sw.js: precache entry missing from dist: ${u}`); }
  for (const m of html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)) if (!list.includes(m[1])) err(`sw.js: ${m[1]} (used by index.html) is not precached`);
  for (const must of ['index.html', `data/content.json?v=${vId}`]) if (!list.includes(must)) err(`sw.js: precache is missing ${must}`);
  if (/__SW_/.test(swSrc)) err('sw.js: unreplaced template placeholder');
  if (!/SKIP_WAITING/.test(swSrc) || /skipWaiting\(\)\s*;?\s*\}\s*\)\s*;\s*self\.addEventListener\('message/.test(swSrc)) err('sw.js: must only skipWaiting on request');
}

console.log(`dist check: ${jsFiles} JS modules, ${Object.keys(bundle.topics).length} topics, ${notes.docs.length} notes, ${notes.images.length} images, ${imgRefs} topic image refs -> ${errors.length} problem(s)`);
for (const e of errors) console.error(`  ${e}`);
process.exit(errors.length ? 1 : 0);
