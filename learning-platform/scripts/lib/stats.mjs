// Real content numbers for the README. README values live between <!-- n:NAME -->...<!-- /n:NAME --> markers;
// `node scripts/stats.mjs --write` refreshes them and tests/readme-stats.test.mjs fails if they drift.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export function computeStats(platformRoot) {
  const topicsDir = path.join(platformRoot, 'content/topics');
  const catalog = JSON.parse(fs.readFileSync(path.join(platformRoot, 'content/catalog.json'), 'utf8'));
  const t = { topics: 0, categories: catalog.categories.length, paths: catalog.paths.length, sections: 0, quiz: 0, exercises: 0, interview: 0, flashcards: 0, mistakes: 0, diagrams: 0, demoUses: 0 };
  const demos = new Set();
  const walk = (blocks) => { for (const b of blocks || []) { if (b.t === 'diagram' || b.t === 'stepper') t.diagrams++; if (b.t === 'demo') { t.demoUses++; demos.add(b.id); } walk(b.blocks); (b.tabs || []).forEach((x) => walk(x.blocks)); } };
  for (const f of fs.readdirSync(topicsDir).filter((x) => x.endsWith('.json'))) {
    const x = JSON.parse(fs.readFileSync(path.join(topicsDir, f), 'utf8'));
    t.topics++; t.sections += x.sections.length; t.quiz += x.quiz.length; t.exercises += x.exercises.length; t.interview += x.interview.length; t.flashcards += x.flashcards.length; t.mistakes += x.mistakes.length;
    x.sections.forEach((s) => walk(s.blocks)); x.exercises.forEach((e) => walk(e.solution));
  }
  t.simulators = demos.size;
  try {
    const files = execFileSync('git', ['ls-files', '-z'], { cwd: path.resolve(platformRoot, '..'), maxBuffer: 1 << 28 }).toString('utf8').split('\0').filter((f) => f && !/(^|\/)(node_modules|\.github|learning-platform)(\/|$)/.test(f));
    t.notes = files.filter((f) => /\.md$/i.test(f)).length;
    t.notebooks = files.filter((f) => /\.ipynb$/i.test(f)).length;
  } catch { t.notes = 0; t.notebooks = 0; }
  return t;
}

const MARK = /<!-- n:([a-zA-Z]+) -->([^<]*)<!-- \/n:\1 -->/g;
/** [{name, value}] for every marker in a text. */
export function readMarkers(text) { return [...text.matchAll(MARK)].map((m) => ({ name: m[1], value: m[2] })); }
export function writeMarkers(text, stats) { return text.replace(MARK, (all, name) => (name in stats ? `<!-- n:${name} -->${stats[name]}<!-- /n:${name} -->` : all)); }
