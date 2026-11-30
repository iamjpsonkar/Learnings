#!/usr/bin/env node
// CLI: validate content/catalog.json and topic files. Exit code 1 on any error.
//   node scripts/validate-content.mjs [file ...] [--strict] [--quiet]
// --strict: every catalog topic must have a topic file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCatalog, validateTopic, loadCatalog } from './lib/validate.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '..');
const repoRoot = path.resolve(platformRoot, '..');
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const quiet = args.includes('--quiet');
const files = args.filter((a) => !a.startsWith('--'));

const catalog = loadCatalog(platformRoot);
const cat = validateCatalog(catalog);
const index = new Map(catalog.topics.map((t) => [t.id, t]));
let errors = [...cat.errors];
let warnings = [...cat.warnings];

const topicsDir = path.join(platformRoot, 'content', 'topics');
const targets = files.length ? files.map((f) => path.resolve(f)) : fs.readdirSync(topicsDir).filter((f) => f.endsWith('.json')).map((f) => path.join(topicsDir, f));
let checked = 0;
for (const file of targets) {
  let topic;
  try {
    topic = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push(`${path.basename(file)}: invalid JSON: ${e.message}`);
    continue;
  }
  if (path.basename(file, '.json') !== topic.id) errors.push(`${path.basename(file)}: filename must equal id "${topic.id}"`);
  const r = validateTopic(topic, index, repoRoot);
  errors.push(...r.errors);
  warnings.push(...r.warnings);
  checked++;
}
if (!files.length) {
  const have = new Set(targets.map((f) => path.basename(f, '.json')));
  const missing = catalog.topics.filter((t) => !have.has(t.id)).map((t) => t.id);
  if (missing.length) (strict ? errors : warnings).push(`missing topic files (${missing.length}): ${missing.join(', ')}`);
}

if (!quiet) for (const w of warnings) console.warn(`WARN  ${w}`);
for (const e of errors) console.error(`ERROR ${e}`);
console.log(`validated ${checked} topic file(s), ${catalog.topics.length} catalog topics: ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
