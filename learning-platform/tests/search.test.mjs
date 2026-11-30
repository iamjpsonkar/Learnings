import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtures } from './helpers.mjs';
import { buildTopicIndex, searchTopics, searchNotes, tokenize } from '../web/js/engine/search.js';

test('tokenizer drops stop words and splits compound terms', () => {
  assert.deepEqual(tokenize('The O(n log n) merge-sort'), ['log', 'merge-sort', 'merge', 'sort']);
});

test('topic search ranks title hits first, requires all words, and finds section hits', () => {
  const { topic } = fixtures();
  const idx = buildTopicIndex([topic]);
  const r = searchTopics(idx, 'binary search');
  assert.equal(r[0].topicId, topic.id);
  assert.ok(r[0].sections.some((s) => /binary/i.test(s.title)));
  assert.equal(searchTopics(idx, 'kubernetes pods').length, 0);
  assert.equal(searchTopics(idx, 'heap').length, 1);
  assert.equal(searchTopics(idx, 'ins').length, 1); // prefix match
});

test('notes search intersects terms and prefix-matches the last word', () => {
  const idx = { docs: [{ p: 'A/x.md', t: 'Docker networking', a: 'A' }, { p: 'B/y.md', t: 'Kubernetes services', a: 'B' }], terms: { docker: [0], networking: [0], kubernetes: [1], services: [1], network: [0, 1] } };
  assert.deepEqual(searchNotes(idx, 'docker net').map((r) => r.path), ['A/x.md']);
  assert.deepEqual(searchNotes(idx, 'kubernetes').map((r) => r.path), ['B/y.md']);
  assert.equal(searchNotes(idx, 'docker kubernetes').length, 0);
});
