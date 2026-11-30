import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, act, state } from '../app.js';
import { saveNote } from '../engine/recorder.js';
import { confirmDialog, empty, toast } from '../ui/components.js';
import { topicHref } from './shared.js';

const PREFIX = 'sec:';

/** All section notes in lesson order: [{key, topic, section, text}] */
export function collectNotes(notes) {
  const out = [];
  for (const topic of D.list) {
    for (const section of topic.sections) {
      const text = notes[`${PREFIX}${topic.id}/${section.id}`];
      if (text) out.push({ key: `${PREFIX}${topic.id}/${section.id}`, topic, section, text });
    }
  }
  return out;
}

export function notesToMarkdown(items) {
  const byTopic = new Map();
  for (const n of items) (byTopic.get(n.topic.id) || byTopic.set(n.topic.id, []).get(n.topic.id)).push(n);
  return ['# My study notes', '', ...[...byTopic.values()].flatMap((ns) => [`## ${ns[0].topic.title}`, '', ...ns.flatMap((n) => [`### ${n.section.title}`, '', n.text.trim(), ''])])].join('\n');
}

const kb = (n) => `${(n / 1024).toFixed(n > 10240 ? 0 : 1)} KB`;

export async function myNotesView(ctx) {
  ctx.setTitle('My notes');
  const list = h('div');
  const head = h('div');
  function draw() {
    const items = collectNotes(state().notes);
    const used = new Blob([app.store.exportJson()]).size;
    setChildren(head, h('p', { class: 'muted' }, `${items.length} note${items.length === 1 ? '' : 's'}. Your progress and notes together use ${kb(used)} of the roughly 5 MB a browser allows; notes live only in this browser, so export them to keep a copy.`),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', disabled: !items.length, onClick: () => { const blob = new Blob([notesToMarkdown(items)], { type: 'text/markdown' }); const a = h('a', { href: URL.createObjectURL(blob), download: 'my-study-notes.md' }); document.body.appendChild(a); a.click(); a.remove(); } }, 'Export as Markdown')));
    if (!items.length) return setChildren(list, empty('No notes yet', 'Open any lesson and use "Add a note" under a section. Your notes will collect here.', h('a', { class: 'btn primary', href: '#/topics' }, 'Browse topics')));
    const byTopic = new Map();
    for (const n of items) (byTopic.get(n.topic.id) || byTopic.set(n.topic.id, []).get(n.topic.id)).push(n);
    setChildren(list, [...byTopic.values()].map((ns) => h('section', { class: 'block' }, h('h2', null, h('a', { href: topicHref(ns[0].topic.id) }, ns[0].topic.title)),
      ...ns.map((n) => h('article', { class: 'note-card' }, h('h3', null, n.section.title), h('p', { class: 'note-text' }, n.text),
        h('div', { class: 'row' }, h('a', { class: 'btn small', href: `#/topic/${n.topic.id}?tab=learn&s=${n.section.id}` }, 'Open section'),
          h('button', { class: 'btn small danger', type: 'button', onClick: async () => { if (await confirmDialog('Delete this note? This cannot be undone.', { okText: 'Delete', danger: true })) { act((s) => saveNote(s, n.key, '')); toast('Note deleted.', 'info'); draw(); } } }, 'Delete')))))));
  }
  draw();
  return h('div', { class: 'view' }, h('h1', null, 'My notes'), h('p', { class: 'lede' }, 'Notes you wrote under lesson sections.'), head, list);
}
