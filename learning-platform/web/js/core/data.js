// Loads the content bundle (catalog + topics) built by scripts/build.mjs, plus the lazily-loaded notes library.
import { log } from './log.js';

export const D = { ready: false, catalog: null, topics: {}, list: [], categories: [], catById: {}, paths: [], pathById: {}, repo: { url: '', branch: 'main' }, notes: null, notesSearch: null, noteSet: null, imageSet: null };

// Replaced by scripts/build.mjs with an id derived from the built files, so data and code always match (see scripts/lib/cachebust.mjs).
const BUILD_ID = '__BUILD_ID__';

async function getJson(url) {
  const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}v=${BUILD_ID}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

export async function loadContent() {
  const t0 = performance.now();
  const bundle = await getJson('data/content.json');
  D.catalog = bundle.catalog;
  D.topics = bundle.topics;
  D.repo = bundle.repo;
  D.categories = bundle.catalog.categories;
  D.catById = Object.fromEntries(D.categories.map((c) => [c.id, c]));
  D.list = bundle.catalog.topics.map((m) => D.topics[m.id]);
  D.paths = bundle.catalog.paths;
  D.pathById = Object.fromEntries(D.paths.map((p) => [p.id, p]));
  D.ready = true;
  log.info('data.loaded', { topics: D.list.length, ms: Math.round(performance.now() - t0) });
  return D;
}

export async function loadNotes() {
  if (!D.notes) {
    D.notes = await getJson('data/notes-index.json');
    D.noteSet = new Set(D.notes.docs.map((d) => d.p));
    D.imageSet = new Set(D.notes.images || []);
    log.info('data.notes_loaded', { notes: D.notes.docs.length });
  }
  return D.notes;
}

export async function loadNotesSearch() {
  if (!D.notesSearch) {
    const [idx, terms] = await Promise.all([loadNotes(), getJson('data/notes-search.json')]);
    D.notesSearch = { docs: idx.docs, terms: terms.terms };
  }
  return D.notesSearch;
}

const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
export const noteRawUrl = (doc) => `notes/${encPath(doc.k === 'nb' ? `${doc.p}.md` : doc.p)}`;
export const assetUrl = (repoPath) => `notes/${encPath(repoPath)}`;
export const githubUrl = (repoPath) => `${D.repo.url}/blob/${D.repo.branch}/${encPath(repoPath)}`;
export const noteHref = (repoPath) => `#/notes/${encPath(repoPath)}`;

/** In-site link for repo files that exist as notes; GitHub link otherwise. Needs loadNotes() to have run for accuracy. */
export function repoFileLink(repoPath) {
  if (D.noteSet && D.noteSet.has(repoPath)) return { href: noteHref(repoPath), external: false };
  return { href: githubUrl(repoPath), external: true };
}

export const topicById = (id) => D.topics[id];
