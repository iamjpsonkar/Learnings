import { h, setChildren } from '../core/dom.js';
import { D } from '../core/data.js';
import { app, state } from '../app.js';
import { buildDeck } from '../engine/sessions.js';
import { renderDeck } from '../ui/flashcards.js';
import { toast, stat } from '../ui/components.js';

const SCOPES = [['mixed', 'Mixed from all topics'], ['topics', 'Selected topics'], ['due', 'Cards due today'], ['difficult', 'Cards I found difficult']];
const KINDS = [['concept', 'Concepts'], ['definition', 'Definitions'], ['mistake', 'Common mistakes'], ['interview', 'Interview questions']];

export async function flashcardsView(ctx) {
  ctx.setTitle('Flashcards');
  const cfg = { scope: ctx.query.topic ? 'topics' : 'mixed', topicIds: new Set(ctx.query.topic ? [ctx.query.topic] : []), kinds: new Set(KINDS.map(([v]) => v)), limit: 20 };
  const stage = h('div');
  const root = h('div', { class: 'view narrow' }, h('h1', null, 'Flashcards'), stage);
  function setup() {
    const all = buildDeck(state(), D.topics, { scope: 'mixed', limit: 9999 }, Math.random, app.now());
    const due = buildDeck(state(), D.topics, { scope: 'due', limit: 9999 }, Math.random, app.now()).cards.length;
    const hard = buildDeck(state(), D.topics, { scope: 'difficult', limit: 9999 }, Math.random, app.now()).cards.length;
    const seg = (key, opts, after) => h('div', { class: 'seg wrap', role: 'radiogroup' }, opts.map(([v, l]) => h('button', { class: String(cfg[key]) === String(v) ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': String(String(cfg[key]) === String(v)), onClick: (e) => { cfg[key] = v; e.currentTarget.parentElement.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); if (after) after(); } }, l)));
    const topicBox = h('div', { class: 'topic-picker' }, D.categories.map((c) => h('fieldset', null, h('legend', null, c.title), D.list.filter((t) => t.category === c.id).map((t) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cfg.topicIds.has(t.id), onChange: (e) => (e.target.checked ? cfg.topicIds.add(t.id) : cfg.topicIds.delete(t.id)) }), h('span', null, t.title))))));
    const upd = () => { topicBox.hidden = cfg.scope !== 'topics'; };
    setChildren(stage, 
      h('p', { class: 'lede' }, 'Flip a card, recall the answer, then rate it. Easy cards return after longer gaps; difficult ones come back soon and queue the topic for revision.'),
      h('div', { class: 'stats' }, stat('Cards', all.total), stat('Due today', due), stat('Marked difficult', hard)),
      h('section', { class: 'block' }, h('label', { class: 'field' }, h('span', null, 'Deck'), seg('scope', SCOPES, upd)), topicBox,
        h('div', { class: 'field' }, h('span', null, 'Card types'), h('div', { class: 'chips', role: 'group' }, KINDS.map(([v, l]) => h('button', { class: `chip${cfg.kinds.has(v) ? ' on' : ''}`, type: 'button', 'aria-pressed': String(cfg.kinds.has(v)), onClick: (e) => { if (cfg.kinds.has(v)) { if (cfg.kinds.size === 1) return; cfg.kinds.delete(v); } else cfg.kinds.add(v); e.currentTarget.classList.toggle('on', cfg.kinds.has(v)); e.currentTarget.setAttribute('aria-pressed', String(cfg.kinds.has(v))); } }, l)))),
        h('label', { class: 'field' }, h('span', null, 'Cards per session'), seg('limit', [[10, '10'], [20, '20'], [40, '40']]))),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => {
        if (cfg.scope === 'topics' && !cfg.topicIds.size) return toast('Choose at least one topic.', 'warn');
        const deck = buildDeck(state(), D.topics, { scope: cfg.scope, topicIds: [...cfg.topicIds], kinds: [...cfg.kinds], limit: cfg.limit }, Math.random, app.now());
        if (!deck.cards.length) return toast(cfg.scope === 'due' ? 'No cards are due. Come back later or study a mixed deck.' : cfg.scope === 'difficult' ? 'No cards marked difficult yet.' : 'No cards match.', 'info');
        setChildren(stage, renderDeck(deck.cards, { onDone: (ratings) => setChildren(stage, h('section', { class: 'summary' }, h('h2', null, 'Deck finished'), h('div', { class: 'stats' }, stat('Easy', ratings.filter((r) => r.rating === 'easy').length), stat('Medium', ratings.filter((r) => r.rating === 'medium').length), stat('Difficult', ratings.filter((r) => r.rating === 'hard').length)), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: setup }, 'Another deck'), h('a', { class: 'btn', href: '#/revision' }, 'Go to revision')))) }));
      } }, 'Start deck')));
    upd();
  }
  setup();
  return root;
}
