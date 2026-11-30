// "Ask AI" widget used under a wrong quiz answer, in the exam review, and on interview answers. One explicit click sends
// a minimal, fenced prompt (see ai/assist.js) to the provider the learner configured on the AI Quiz page; nothing is sent
// before the click, and nothing here changes mastery or the revision queue.
import { h, setChildren } from '../core/dom.js';
import { assistReadiness, askAssistant } from '../ai/assist.js';
import { AiError } from '../ai/providers.js';
import { md } from './blocks.js';
import { log } from '../core/log.js';

const COOLDOWN_MS = 2000;

/**
 * opts: { label, build(): {system, user}, note? }  ->  element
 * `build` runs only at click time, so it can read the latest text the learner typed.
 */
export function aiAssistWidget({ label, build, note }) {
  let controller = null;
  const out = h('div', { class: 'ai-answer', hidden: true, 'aria-live': 'polite' });
  const cancel = h('button', { class: 'btn small', type: 'button', hidden: true, onClick: () => controller && controller.abort() }, 'Cancel');
  const btn = h('button', { class: 'btn small', type: 'button', onClick: () => run() }, label);
  const disclosure = h('p', { class: 'muted small' }, note || 'Uses your AI Quiz settings. Sends this question and your answer to the provider you chose; with Chrome\'s on-device AI nothing leaves this device. It does not change your progress.');

  async function run() {
    if (controller) return;
    out.hidden = false;
    setChildren(out, h('p', { class: 'muted' }, 'Checking your AI setup…'));
    let ready;
    try { ready = await assistReadiness(); } catch { ready = { ready: false, reason: 'Could not check the AI setup.' }; }
    if (!ready.ready) {
      setChildren(out, h('p', null, ready.reason, ' ', h('a', { href: '#/ai-quiz' }, 'Open AI Quiz settings')));
      return;
    }
    controller = new AbortController();
    btn.disabled = true;
    cancel.hidden = false;
    setChildren(out, h('p', { class: 'muted' }, ready.onDevice ? 'Thinking on this device…' : `Asking ${ready.label}…`));
    try {
      const reply = await askAssistant(build(), { signal: controller.signal });
      setChildren(out, h('div', { class: 'callout note' }, h('div', { class: 'callout-title' }, 'AI answer'), h('div', { class: 'prose', html: md(reply) }), h('p', { class: 'muted small' }, 'AI can be wrong. The lesson is the source of truth.')));
    } catch (e) {
      if (!(e instanceof AiError)) log.error('ai.assist_unexpected', { reason: String(e && e.name) });
      setChildren(out, h('p', { class: 'error' }, e instanceof AiError ? e.message : 'Something went wrong while contacting the AI.'));
    } finally {
      controller = null;
      cancel.hidden = true;
      setTimeout(() => { btn.disabled = false; }, COOLDOWN_MS);
    }
  }
  return h('div', { class: 'ai-assist' }, h('div', { class: 'row' }, btn, cancel), disclosure, out);
}
