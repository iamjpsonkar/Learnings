import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultState } from '../web/js/core/store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '..');
export const catalog = JSON.parse(fs.readFileSync(path.join(root, 'content/catalog.json'), 'utf8'));

export function loadTopic(id) {
  return JSON.parse(fs.readFileSync(path.join(root, 'content/topics', `${id}.json`), 'utf8'));
}

/** topicsById merging catalog meta with the exemplar topic (plus a stub sibling for prerequisite tests). */
export function fixtures() {
  const meta = Object.fromEntries(catalog.topics.map((t) => [t.id, t]));
  const topic = { ...meta['dsa-sorting-searching'], ...loadTopic('dsa-sorting-searching') };
  return { topic, topicsById: { [topic.id]: topic }, meta, state: defaultState() };
}

export const day = (s, h = 10) => new Date(`${s}T${String(h).padStart(2, '0')}:00:00`);
