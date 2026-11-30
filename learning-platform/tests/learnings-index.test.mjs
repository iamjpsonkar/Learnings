import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';
import { buildIndex, firstHeading, encodePath, anchor } from '../scripts/lib/learnings-index.mjs';
import { generate, trackedFiles } from '../scripts/gen-learnings-index.mjs';

const repo = path.resolve(root, '..');

test('firstHeading: first H1, ignores fenced code, handles CRLF and closing hashes', () => {
  assert.equal(firstHeading('intro\n# Title ##\n# Second'), 'Title');
  assert.equal(firstHeading('```bash\n# not a heading\n```\n# Real\r\n'), 'Real');
  assert.equal(firstHeading('## only h2\ntext'), null);
  assert.equal(firstHeading(''), null);
});

test('encodePath and anchor are safe for Markdown links and GitHub headings', () => {
  assert.equal(encodePath('A B/c (1)/d#e.md'), 'A%20B/c%20%281%29/d%23e.md');
  assert.equal(anchor('Cloud-Learnings'), 'cloud-learnings');
  assert.equal(anchor('Repository root'), 'repository-root');
  assert.equal(anchor('Django_learnings'), 'django_learnings');
});

test('buildIndex groups by folder and sub-folder, orders deterministically, falls back to the file name', () => {
  const files = ['z/b.md', 'README.md', 'a/02-x/n.md', 'a/01-x/m.md', 'a/top.md', 'a/pic.png', 'LEARNINGS.md', 'learning-platform/dist/x.md', 'z/odd [1].md'];
  const titles = { 'README.md': 'Root', 'a/top.md': 'Top', 'a/01-x/m.md': 'M', 'a/02-x/n.md': null, 'z/b.md': 'B [x]', 'z/odd [1].md': null };
  const text = buildIndex(files, (p) => titles[p] ?? null);
  assert.match(text, /all \*\*6\*\* tracked/);
  const order = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(order, ['Contents', 'Repository root', 'a', 'z']);
  assert.ok(text.indexOf('### 01-x') < text.indexOf('### 02-x'));
  assert.ok(text.indexOf('[Top](a/top.md)') < text.indexOf('### 01-x'), 'files directly in the folder come before sub-folders');
  assert.ok(text.includes('[n](a/02-x/n.md)'), 'file-name fallback');
  assert.ok(text.includes('[B \\[x\\]](z/b.md)'), 'brackets in titles are escaped');
  assert.ok(text.includes('(z/odd%20%5B1%5D.md)'), 'paths are percent-encoded');
  assert.ok(!/LEARNINGS\.md\)|dist\//.test(text), 'the index itself and build output are excluded');
  assert.ok(!text.includes('pic.png'));
  assert.equal(buildIndex(files, (p) => titles[p] ?? null), text, 'deterministic');
});

test('LEARNINGS.md is up to date (run `node learning-platform/scripts/gen-learnings-index.mjs --write`)', () => {
  const committed = fs.readFileSync(path.join(repo, 'LEARNINGS.md'), 'utf8');
  assert.equal(committed, generate(repo), 'LEARNINGS.md is stale');
});

test('LEARNINGS.md lists every tracked Markdown file once and every link resolves', () => {
  const text = fs.readFileSync(path.join(repo, 'LEARNINGS.md'), 'utf8');
  const links = [...text.matchAll(/^- \[.*\]\(([^)]+\.md)\)$/gim)].map((m) => decodeURIComponent(m[1]));
  const expected = trackedFiles(repo).filter((f) => /\.md$/i.test(f) && f !== 'LEARNINGS.md');
  assert.equal(links.length, new Set(links).size, 'no duplicate entries');
  assert.deepEqual([...links].sort(), [...expected].sort());
  for (const l of links) assert.ok(fs.existsSync(path.join(repo, l)), `${l} does not exist`);
});
