import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';
import { computeStats, readMarkers, writeMarkers } from '../scripts/lib/stats.mjs';

test('markers: read, rewrite only known names, leave everything else untouched', () => {
  const text = 'a <!-- n:topics -->1<!-- /n:topics --> b <!-- n:unknown -->9<!-- /n:unknown --> c';
  assert.deepEqual(readMarkers(text), [{ name: 'topics', value: '1' }, { name: 'unknown', value: '9' }]);
  assert.equal(writeMarkers(text, { topics: 70 }), 'a <!-- n:topics -->70<!-- /n:topics --> b <!-- n:unknown -->9<!-- /n:unknown --> c');
});

test('every number in the READMEs is the real number (run `node scripts/stats.mjs --write` to refresh)', () => {
  const stats = computeStats(root);
  let checked = 0;
  for (const f of [path.join(root, 'README.md'), path.join(root, '..', 'README.md')]) {
    for (const { name, value } of readMarkers(fs.readFileSync(f, 'utf8'))) {
      assert.ok(name in stats, `${path.basename(path.dirname(f))}/README.md uses unknown marker ${name}`);
      assert.equal(value, String(stats[name]), `${name} in ${f} is ${value} but the real value is ${stats[name]}`);
      checked++;
    }
  }
  assert.ok(checked >= 8, `only ${checked} README numbers are tied to real data`);
  assert.ok(stats.topics >= 44 && stats.quiz > 400 && stats.notes > 700);
});
