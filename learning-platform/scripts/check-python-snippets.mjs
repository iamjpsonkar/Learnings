#!/usr/bin/env node
// Executes every python code block (lessons + exercise solutions) in the given topic files with `python3 -I`
// and reports failures. A block that cannot run standalone (needs Flask/Django/a DB/the network, or is a fragment) must set "run": false.
//   node scripts/check-python-snippets.mjs content/topics/<id>.json [...]   (PYTHON=/path/to/python3.12 to choose the interpreter)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

let total = 0;
let bad = 0;
for (const file of process.argv.slice(2)) {
  const topic = JSON.parse(fs.readFileSync(file, 'utf8'));
  const snippets = [];
  const walk = (o, where) => {
    if (Array.isArray(o)) o.forEach((x, i) => walk(x, `${where}[${i}]`));
    else if (o && typeof o === 'object') {
      if (o.t === 'code' && o.lang === 'python' && o.run !== false) snippets.push([where, o.code]);
      for (const k of Object.keys(o)) walk(o[k], `${where}.${k}`);
    }
  };
  walk(topic.sections, 'sections');
  (topic.exercises || []).forEach((e) => walk(e.solution, `exercises[${e.id}].solution`));
  for (const [where, code] of snippets) {
    total++;
    try {
      execFileSync(process.env.PYTHON || 'python3', ['-I', '-c', code], { stdio: 'pipe', timeout: 20000 });
    } catch (e) {
      bad++;
      console.log(`FAIL ${topic.id} ${where}: ${String(e.stderr).trim().split('\n').slice(-2).join(' | ')}`);
    }
  }
}
console.log(`${total} python snippet(s) executed, ${bad} failed`);
process.exit(bad ? 1 : 0);
