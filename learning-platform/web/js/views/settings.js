import { h } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, act, state } from '../app.js';
import { confirmDialog, toast } from '../ui/components.js';
import { applyTheme } from '../theme.js';
import { log } from '../core/log.js';
import { forgetKey, forgetAll, hasKey } from '../ai/client.js';

export async function settingsView(ctx) {
  ctx.setTitle('Settings');
  const p = () => state().prefs;
  const set = (k, v) => { act((s) => { s.prefs[k] = v; }); if (k === 'theme') applyTheme(v); toast('Saved.', 'info'); };
  const sel = (label, key, opts, help) => h('label', { class: 'field block' }, h('span', null, label), h('select', { onChange: (e) => set(key, key === 'practiceLength' ? Number(e.target.value) : e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: String(v) === String(p()[key]) }, l))), help ? h('small', { class: 'muted' }, help) : null);
  const goalBoxes = D.categories.map((c) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p().goals.includes(c.id), onChange: (e) => { const g = new Set(p().goals); e.target.checked ? g.add(c.id) : g.delete(c.id); set('goals', [...g]); } }), h('span', null, c.title)));
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onChange: async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast('That file is too large to be a progress export.', 'warn');
    const ok = await confirmDialog('Importing replaces all progress currently stored in this browser.', { okText: 'Replace my progress', danger: true, title: 'Import progress?' });
    if (!ok) return;
    const r = app.store.importJson(await file.text());
    toast(r.ok ? 'Progress imported.' : r.error, r.ok ? 'info' : 'warn');
  } });
  const diag = h('pre', { class: 'code', hidden: true });
  const info = await fetch('data/build-info.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null);
  return h('div', { class: 'view narrow' }, h('h1', null, 'Settings'),
    !app.store.persistent ? h('div', { class: 'callout warn' }, h('div', { class: 'callout-title' }, 'Progress is not being saved'), h('p', null, 'This browser blocked local storage (private mode or a full quota). Progress will be lost when you close the tab. Use Export below to keep a copy.')) : null,
    h('section', { class: 'block' }, h('h2', null, 'Learning'),
      sel('Mode', 'mode', [['guided', 'Guided: follow a path'], ['explore', 'Explore: pick anything']]),
      sel('My guided path', 'pathId', [['', 'None selected'], ...D.paths.map((x) => [x.id, x.title])]),
      sel('Preferred difficulty', 'level', [['all', 'Match each topic'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']], 'Used as the starting point for adaptive practice; it still moves with your results.'),
      h('fieldset', { class: 'checklist' }, h('legend', null, 'Learning goals (used to recommend topics in Explore mode)'), ...goalBoxes)),
    h('section', { class: 'block' }, h('h2', null, 'Sessions'),
      sel('Revision session length', 'revisionLength', [['quick', 'Quick (about 5 minutes)'], ['standard', 'Standard (about 10 minutes)'], ['deep', 'Deep (15+ minutes)']]),
      sel('Practice session length', 'practiceLength', [[5, '5 questions'], [10, '10 questions'], [15, '15 questions'], [20, '20 questions']]),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p().interviewTimer, onChange: (e) => set('interviewTimer', e.target.checked) }), h('span', null, 'Show a timer in the interview simulator'))),
    h('section', { class: 'block' }, h('h2', null, 'Appearance'), sel('Theme', 'theme', [['auto', 'Match my system'], ['light', 'Light'], ['dark', 'Dark']])),
    h('section', { class: 'block' }, h('h2', null, 'Your data'), h('p', { class: 'muted' }, 'Everything is stored only in this browser (localStorage). Nothing is sent anywhere.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', onClick: () => { const blob = new Blob([app.store.exportJson()], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(blob), download: `learnings-progress-${new Date().toISOString().slice(0, 10)}.json` }); document.body.appendChild(a); a.click(); a.remove(); } }, 'Export progress'),
        h('button', { class: 'btn', type: 'button', onClick: () => fileIn.click() }, 'Import progress'), fileIn,
        h('button', { class: 'btn danger', type: 'button', onClick: async () => { if (await confirmDialog('This permanently deletes your progress, revision schedule, bookmarks, preferences and any saved AI key in this browser. Export first if you want a backup.', { okText: 'Reset everything', danger: true, title: 'Reset all progress?' })) { app.store.reset(); forgetAll(); applyTheme('auto'); toast('All progress cleared.', 'info'); location.hash = '#/'; } } }, 'Reset all progress'))),
    h('section', { class: 'block' }, h('h2', null, 'AI quiz key'), h('p', { class: 'muted' }, 'Your API key is stored separately from your progress (session only unless you chose to remember it) and is never part of an export. Resetting all progress also removes it.'),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/ai-quiz' }, 'Open AI quiz settings'), h('button', { class: 'btn danger', type: 'button', onClick: () => { forgetKey(); toast(hasKey() ? 'Could not remove the key.' : 'API key removed from this browser.', 'info'); } }, 'Forget my API key'))),
    h('section', { class: 'block' }, h('h2', null, 'About'), h('p', null, info ? `Built from commit ${info.commit} on ${info.builtAt.slice(0, 10)}: ${info.topics} curated topics and ${info.notes} library notes.` : 'Build information is unavailable.'),
      h('p', null, h('a', { href: D.repo.url, target: '_blank', rel: 'noopener noreferrer' }, 'View the repository on GitHub')),
      h('button', { class: 'btn small ghost', type: 'button', onClick: () => { diag.hidden = !diag.hidden; diag.textContent = log.recent().slice(-60).map((e) => `${e.t.slice(11, 19)} ${e.level.toUpperCase().padEnd(5)} ${e.event} ${e.ctx ? JSON.stringify(e.ctx) : ''}`).join('\n') || 'No events yet.'; } }, 'Show diagnostics'), diag));
}
