#!/usr/bin/env node
// Print the real content numbers, or refresh the README markers:  node scripts/stats.mjs [--write]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeStats, writeMarkers } from './lib/stats.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stats = computeStats(root);
if (!process.argv.includes('--write')) { console.log(JSON.stringify(stats, null, 2)); process.exit(0); }
for (const f of [path.join(root, 'README.md'), path.join(root, '..', 'README.md')]) {
  const before = fs.readFileSync(f, 'utf8');
  const after = writeMarkers(before, stats);
  if (after !== before) { fs.writeFileSync(f, after); console.log(`updated ${path.relative(process.cwd(), f)}`); }
}
