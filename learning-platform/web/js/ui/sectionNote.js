// A private note under a lesson section, saved in this browser only (state.notes, key "sec:<topic>/<section>").
import { h } from '../core/dom.js';
import { app, act, state } from '../app.js';
import { saveNote } from '../engine/recorder.js';
import { debounce } from '../core/util.js';

export const noteKey = (topicId, sectionId) => `sec:${topicId}/${sectionId}`;

export function renderSectionNote(topicId, section) {
  const key = noteKey(topicId, section.id);
  const existing = state().notes[key] || '';
  const saved = h('span', { class: 'muted small', role: 'status' }, existing ? 'Saved' : '');
  const area = h('textarea', { class: 'scratch note-area', rows: 3, 'aria-label': `Your note for ${section.title}`, placeholder: 'Write your own note for this section. Private; stored only in this browser.' });
  area.value = existing;
  const summary = h('summary', null, existing ? 'My note ✎' : 'Add a note');
  const save = debounce(() => {
    act((s) => saveNote(s, key, area.value.trim() ? area.value : ''));
    summary.textContent = area.value.trim() ? 'My note ✎' : 'Add a note';
    saved.textContent = area.value.trim() ? 'Saved' : 'Removed';
  }, 500);
  area.addEventListener('input', () => { saved.textContent = 'Saving…'; save(); });
  const d = h('details', { class: 'section-note', open: !!existing }, summary, area, saved);
  void app;
  return d;
}
