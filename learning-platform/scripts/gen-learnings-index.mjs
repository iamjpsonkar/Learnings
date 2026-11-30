#!/usr/bin/env node
// Writes or checks LEARNINGS.md at the repository root, listing every tracked Markdown file.
//   node learning-platform/scripts/gen-learnings-index.mjs            print to stdout
//   node learning-platform/scripts/gen-learnings-index.mjs --write    update LEARNINGS.md
//   node learning-platform/scripts/gen-learnings-index.mjs --check    exit 1 if LEARNINGS.md is out of date
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndex, firstHeading, INDEX_FILE } from './lib/learnings-index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const log = (m) => console.error(`[learnings-index] ${m}`);

/** Tracked files only, so ignored or untracked files never appear. */
export function trackedFiles(cwd = repoRoot) {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd, maxBuffer: 1 << 28 }).toString('utf8');
  return out.split('\0').filter(Boolean);
}

export function generate(cwd = repoRoot) {
  const files = trackedFiles(cwd);
  let unreadable = 0;
  const text = buildIndex(files, (p) => {
    try { return firstHeading(fs.readFileSync(path.join(cwd, p), 'utf8')); } catch { unreadable++; return null; }
  });
  if (unreadable) log(`WARNING ${unreadable} file(s) could not be read; their file names are used as titles`);
  return text;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  const target = path.join(repoRoot, INDEX_FILE);
  const fresh = generate();
  if (mode === '--write') {
    const same = fs.existsSync(target) && fs.readFileSync(target, 'utf8') === fresh;
    if (!same) fs.writeFileSync(target, fresh);
    log(`${same ? 'already up to date' : 'wrote'} ${INDEX_FILE}`);
  } else if (mode === '--check') {
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    if (current !== fresh) { log(`${INDEX_FILE} is ${current === null ? 'missing' : 'out of date'}; run with --write`); process.exit(1); }
    log(`${INDEX_FILE} is up to date`);
  } else if (mode === undefined) {
    process.stdout.write(fresh);
  } else {
    log(`unknown option ${mode}; use --write or --check`);
    process.exit(2);
  }
}
