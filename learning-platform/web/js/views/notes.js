import { h, setChildren } from '../core/dom.js';
import { D, loadNotes, loadNotesSearch, noteRawUrl, noteHref, githubUrl, assetUrl } from '../core/data.js';
import { renderMarkdown } from '../lib/markdown.js';
import { highlight } from '../lib/highlight.js';
import { searchNotes } from '../engine/search.js';
import { debounce } from '../core/util.js';
import { empty } from '../ui/components.js';
import { log } from '../core/log.js';

const AREA_NAME = (a) => a.replace(/[_-]+/g, ' ');

export async function notesIndexView(ctx) {
  ctx.setTitle('Notes library');
  const idx = await loadNotes();
  const results = h('div', { 'aria-live': 'polite' });
  const tree = h('div', { class: 'notes-tree' });
  const input = h('input', { type: 'search', placeholder: 'Search all notes…', 'aria-label': 'Search library notes', onInput: debounce(async (e) => {
    const q = e.target.value.trim();
    if (!q) { setChildren(results); tree.hidden = false; return; }
    tree.hidden = true;
    setChildren(results, h('p', { class: 'muted' }, 'Searching…'));
    const s = await loadNotesSearch();
    const res = searchNotes(s, q, 40);
    setChildren(results, res.length ? h('ul', { class: 'result-list' }, res.map((r) => h('li', null, h('a', { href: noteHref(r.path) }, h('strong', null, r.title)), h('div', { class: 'muted small' }, r.path)))) : empty('No notes match', 'Try other words.'));
  }, 200) });
  const areas = new Map();
  for (const d of idx.docs) (areas.get(d.a) || areas.set(d.a, []).get(d.a)).push(d);
  for (const [a, docs] of [...areas.entries()].sort((x, y) => x[0].localeCompare(y[0]))) {
    docs.sort((x, y) => x.p.localeCompare(y.p));
    tree.appendChild(h('details', { class: 'area' }, h('summary', null, AREA_NAME(a), h('span', { class: 'count' }, String(docs.length))), h('ul', { class: 'plain' }, docs.map((d) => h('li', null, h('a', { href: noteHref(d.p) }, d.t), h('span', { class: 'muted small' }, ` ${d.p.split('/').slice(1, -1).join(' / ')}${d.k === 'nb' ? ' · notebook' : ''}`))))));
  }
  return h('div', { class: 'view narrow' }, h('h1', null, 'Notes library'), h('p', { class: 'row' }, h('a', { class: 'btn small', href: '#/glossary' }, 'Glossary of key terms'), h('a', { class: 'btn small', href: '#/my-notes' }, 'My notes')), h('p', { class: 'lede' }, `All ${idx.docs.length} Markdown notes and notebooks from the repository, exactly as written (including any mistakes the curated lessons call out). Notebook outputs and images are omitted; code files open on GitHub.`), input, results, tree);
}

function dirOf(p) { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); }
function resolve(base, rel) {
  const parts = (base ? base.split('/') : []);
  for (const seg of rel.split('/')) { if (seg === '' || seg === '.') continue; if (seg === '..') parts.pop(); else parts.push(seg); }
  return parts.join('/');
}

export async function noteView(ctx) {
  const path = ctx.params.rest;
  const idx = await loadNotes();
  const doc = idx.docs.find((d) => d.p === path);
  if (!doc) return h('section', { class: 'view narrow' }, h('h1', null, 'Note not found'), h('p', null, `“${path}” is not in the library. `, h('a', { href: githubUrl(path), target: '_blank', rel: 'noopener noreferrer' }, 'Try it on GitHub'), ' or ', h('a', { href: '#/notes' }, 'browse the library'), '.'));
  ctx.setTitle(doc.t);
  let text;
  try {
    const res = await fetch(noteRawUrl(doc));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await res.text();
  } catch (e) {
    log.error('notes.fetch_failed', { path, reason: String(e) });
    return h('section', { class: 'view narrow' }, h('h1', null, doc.t), h('p', { class: 'error' }, 'This note could not be loaded.'), h('a', { href: githubUrl(path), target: '_blank', rel: 'noopener noreferrer' }, 'Open it on GitHub'));
  }
  const dir = dirOf(path);
  const toc = [];
  const html = renderMarkdown(text, {
    toc, highlight,
    resolveLink(href) {
      if (href.startsWith('#')) return { href: `#/notes/${path.split('/').map(encodeURIComponent).join('/')}?h=${encodeURIComponent(href.slice(1))}`, external: false };
      if (/^(https?:|mailto:)/i.test(href)) return { href, external: !href.startsWith('mailto:') };
      let rel = href; let frag = '';
      const hi = rel.indexOf('#'); if (hi >= 0) { frag = rel.slice(hi + 1); rel = rel.slice(0, hi); }
      try { rel = decodeURIComponent(rel.split('?')[0]); } catch { /* keep as is */ }
      const target = resolve(dir, rel).replace(/\/$/, '');
      if (D.noteSet.has(target)) return { href: `${noteHref(target)}${frag ? `?h=${encodeURIComponent(frag)}` : ''}`, external: false };
      const readme = `${target}/README.md`;
      if (D.noteSet.has(readme)) return { href: noteHref(readme), external: false };
      return { href: githubUrl(target), external: true };
    },
    resolveImage(src) {
      if (/^https?:/i.test(src)) return null; // remote images are not loaded: no third-party requests, works offline
      let rel = src.split(/[?#]/)[0]; try { rel = decodeURIComponent(rel); } catch { /* keep */ }
      const target = resolve(dir, rel);
      return D.imageSet && D.imageSet.has(target) ? assetUrl(target) : null;
    },
  });
  const article = h('article', { class: 'prose note', html });
  article.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.replaceWith(h('span', { class: 'muted' }, `[image: ${img.alt || 'unavailable'}]`))));
  article.querySelectorAll('pre.code').forEach((pre) => {
    const code = pre.textContent;
    const btn = h('button', { class: 'btn small ghost copy', type: 'button', onClick: async () => { try { await navigator.clipboard.writeText(code); btn.textContent = 'Copied'; } catch { btn.textContent = 'Copy failed'; } setTimeout(() => { btn.textContent = 'Copy'; }, 1500); } }, 'Copy');
    pre.appendChild(btn);
  });
  if (ctx.query.h) setTimeout(() => { const el = document.getElementById(ctx.query.h); if (el) el.scrollIntoView(); }, 30);
  const tocEl = toc.length > 2 ? h('nav', { class: 'toc', 'aria-label': 'On this page' }, h('h2', null, 'On this page'), h('ol', null, toc.filter((t) => t.level <= 3).slice(0, 60).map((t) => h('li', { class: `lv${t.level}` }, h('a', { href: `#/notes/${path.split('/').map(encodeURIComponent).join('/')}?h=${encodeURIComponent(t.id)}`, onClick: (e) => { e.preventDefault(); const el = document.getElementById(t.id); if (el) el.scrollIntoView({ behavior: 'smooth' }); } }, t.text))))) : null;
  return h('div', { class: 'view note-view' }, h('p', { class: 'crumbs' }, h('a', { href: '#/notes' }, 'Library'), ' / ', ...path.split('/').slice(0, -1).flatMap((s) => [s, ' / '])), h('div', { class: 'note-head' }, h('span', { class: 'muted small' }, doc.k === 'nb' ? 'Notebook (code and text only)' : 'Markdown note'), h('a', { class: 'btn small', href: githubUrl(path), target: '_blank', rel: 'noopener noreferrer' }, 'View on GitHub')),
    h('div', { class: 'lesson-layout' }, tocEl || h('span'), article));
}
