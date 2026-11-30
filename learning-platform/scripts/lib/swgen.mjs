// Generates dist/sw.js from sw-template.js: stamps the build id and the precache list (relative URLs only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const template = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'sw-template.js'), 'utf8');

/** What the worker precaches for a build: the HTML shell, every stamped script/stylesheet, and the content bundle. */
export function precacheList({ id, jsFiles, cssFiles }) {
  return [
    'index.html',
    ...jsFiles.map((f) => `${f}?v=${id}`),
    ...cssFiles.map((f) => `${f}?v=${id}`),
    `data/content.json?v=${id}`,
    'data/notes-index.json',
  ];
}

export function buildServiceWorker({ id, precache }) {
  if (!/^[0-9a-f]{10}$/.test(id)) throw new Error(`bad build id: ${id}`);
  for (const u of precache) if (u.startsWith('/') || /^[a-z]+:/i.test(u)) throw new Error(`precache URLs must be relative: ${u}`);
  return template.replace('__SW_ID__', id).replace('__SW_PRECACHE__', JSON.stringify(precache, null, 2));
}
