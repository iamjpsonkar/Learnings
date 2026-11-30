// Flip-card deck: click/Space/Enter flips; 1/2/3 rate Easy/Medium/Difficult after flipping.
import { h, setChildren } from '../core/dom.js';
import { md } from './blocks.js';
import { app, act } from '../app.js';
import { recordCard } from '../engine/recorder.js';
import { D } from '../core/data.js';

const KIND = { concept: 'Concept', definition: 'Definition', mistake: 'Common mistake', interview: 'Interview' };

/** cards: [{key, topicId, kind, front, back}]. onDone(ratings) is called after the last card. */
export function renderDeck(cards, { onDone } = {}) {
  let i = 0;
  let flipped = false;
  const ratings = [];
  const root = h('div', { class: 'deck' });
  const progress = h('div', { class: 'deck-progress', 'aria-live': 'polite' });

  function rate(r) {
    if (!flipped) return;
    const c = cards[i];
    act((s) => recordCard(s, c.key, c.topicId, r, app.now()));
    ratings.push({ card: c, rating: r });
    i++;
    flipped = false;
    draw();
  }
  function flip() { flipped = !flipped; draw(true); }
  function draw(keepFocus) {
    if (i >= cards.length) { if (onDone) onDone(ratings); return; }
    const c = cards[i];
    const topic = D.topics[c.topicId];
    progress.textContent = `Card ${i + 1} of ${cards.length}`;
    const face = h('button', { class: `flipcard${flipped ? ' flipped' : ''}`, type: 'button', 'aria-label': flipped ? 'Answer side. Press to show the question.' : 'Question side. Press to reveal the answer.', onClick: flip },
      h('span', { class: 'fc-meta' }, `${KIND[c.kind]} · ${topic ? topic.title : ''}`),
      h('div', { class: 'prose fc-text', html: md(flipped ? c.back : c.front) }),
      h('span', { class: 'fc-tip' }, flipped ? 'Click to flip back' : 'Click, or press Space, to flip'));
    const rates = h('div', { class: 'row center rate' },
      h('button', { class: 'btn easy', type: 'button', disabled: !flipped, onClick: () => rate('easy') }, 'Easy (1)'),
      h('button', { class: 'btn medium', type: 'button', disabled: !flipped, onClick: () => rate('medium') }, 'Medium (2)'),
      h('button', { class: 'btn hard', type: 'button', disabled: !flipped, onClick: () => rate('hard') }, 'Difficult (3)'));
    setChildren(root, progress, face, rates, h('p', { class: 'muted center' }, 'Rate how well you recalled it. Difficult cards come back sooner and queue the topic for revision.'));
    if (keepFocus) face.focus();
  }
  root.addEventListener('keydown', (e) => {
    if (e.key === '1') rate('easy'); else if (e.key === '2') rate('medium'); else if (e.key === '3') rate('hard');
  });
  draw();
  return root;
}
