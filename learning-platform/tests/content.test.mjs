import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, catalog } from './helpers.mjs';
import { validateCatalog, validateTopic } from '../scripts/lib/validate.mjs';

const repoRoot = path.resolve(root, '..');
const index = new Map(catalog.topics.map((t) => [t.id, t]));

test('catalog is internally consistent (ids, categories, prerequisite DAG, paths)', () => {
  const r = validateCatalog(catalog);
  assert.deepEqual(r.errors, []);
});

test('every authored topic file passes the content validator with no errors', () => {
  const dir = path.join(root, 'content/topics');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const topic = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.equal(topic.id, path.basename(f, '.json'));
    const r = validateTopic(topic, index, repoRoot);
    assert.deepEqual(r.errors, [], `${f}: ${r.errors.join('; ')}`);
  }
});

test('validator rejects representative broken content', () => {
  const good = JSON.parse(fs.readFileSync(path.join(root, 'content/topics/dsa-sorting-searching.json'), 'utf8'));
  const broken = structuredClone(good);
  broken.quiz[1].answer = 99;
  broken.sections[3].blocks.push({ t: 'demo', id: 'nope' });
  broken.sections[4].blocks.push({ t: 'image', src: 'does/not/exist.png', alt: 'x' });
  broken.title = 'x';
  const r = validateTopic(broken, index, repoRoot);
  assert.ok(r.errors.some((e) => /answer must be a valid option/.test(e)));
  assert.ok(r.errors.some((e) => /unknown demo/.test(e)));
  assert.ok(r.errors.some((e) => /does not exist/.test(e)));
  assert.ok(r.errors.some((e) => /must not define "title"/.test(e)));
});

test('validator rejects runnable snippets that read machine-specific paths, but allows remote paths in shell', () => {
  const good = JSON.parse(fs.readFileSync(path.join(root, 'content/topics/dsa-sorting-searching.json'), 'utf8'));
  const withCode = (lang, code) => {
    const t = structuredClone(good);
    t.sections[3].blocks.push({ t: 'code', lang, code });
    return validateTopic(t, index, repoRoot).errors.filter((e) => /machine-specific/.test(e));
  };
  assert.equal(withCode('python', "open('/Users/someone/notes/README.md').read()").length, 1);
  assert.equal(withCode('javascript', "require('fs').readFileSync('/private/tmp/x')").length, 1);
  assert.equal(withCode('bash', 'scp a.txt ubuntu@server:/home/ubuntu/').length, 0);
  assert.equal(withCode('python', "print('/home/ubuntu is a server path')").length, 0);
});

test('catalog validator requires prerequisites and related to be arrays', () => {
  const bad = structuredClone(catalog);
  delete bad.topics[0].related;
  assert.ok(validateCatalog(bad).errors.some((e) => /related must be an array/.test(e)));
});

test('catalog validator detects prerequisite cycles', () => {
  const bad = structuredClone(catalog);
  bad.topics.find((t) => t.id === 'docker-fundamentals').prerequisites = ['k8s-architecture'];
  assert.ok(validateCatalog(bad).errors.some((e) => /cycle/.test(e)));
});
