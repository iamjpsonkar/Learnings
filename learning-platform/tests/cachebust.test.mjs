import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root } from './helpers.mjs';
import { bustModuleImports, bustHtml, buildId } from '../scripts/lib/cachebust.mjs';

const ID = 'abc123def4';

test('stamps relative .js specifiers in every import form and leaves everything else alone', () => {
  const src = [
    "import { a } from './x.js';",
    'import b from "../y/z.js";',
    "export * from './re.js';",
    "export { c } from '../c.js';",
    "const m = await import('./dyn.js');",
    "import './side.js';",
    "import fs from 'node:fs';",
    "import lib from 'some-package';",
    "import { done } from './already.js?v=old';",
    "const url = 'data/content.json';",
  ].join('\n');
  const out = bustModuleImports(src, ID).split('\n');
  assert.equal(out[0], `import { a } from './x.js?v=${ID}';`);
  assert.equal(out[1], `import b from "../y/z.js?v=${ID}";`);
  assert.equal(out[2], `export * from './re.js?v=${ID}';`);
  assert.equal(out[3], `export { c } from '../c.js?v=${ID}';`);
  assert.equal(out[4], `const m = await import('./dyn.js?v=${ID}');`);
  assert.equal(out[5], `import './side.js?v=${ID}';`);
  assert.equal(out[6], "import fs from 'node:fs';");
  assert.equal(out[7], "import lib from 'some-package';");
  assert.equal(out[8], "import { done } from './already.js?v=old';", 'never double-stamps');
  assert.equal(out[9], "const url = 'data/content.json';");
});

test('stamps local js/css asset references in HTML but not data:, http(s), anchors or other files', () => {
  const html = '<link rel="icon" href="data:image/svg+xml,x"><script src="js/theme-init.js"></script><link rel="stylesheet" href="css/base.css"><script type="module" src="js/main.js"></script><a href="#/topics">t</a><a href="https://example.com/js/x.js">e</a><img src="img/a.png">';
  const out = bustHtml(html, ID);
  assert.ok(out.includes(`src="js/theme-init.js?v=${ID}"`));
  assert.ok(out.includes(`href="css/base.css?v=${ID}"`));
  assert.ok(out.includes(`src="js/main.js?v=${ID}"`));
  assert.ok(out.includes('href="data:image/svg+xml,x"') && out.includes('href="#/topics"') && out.includes('href="https://example.com/js/x.js"') && out.includes('src="img/a.png"'));
});

test('build id is order-independent, deterministic, and changes when any file changes', () => {
  const a = { name: 'js/a.js', bytes: Buffer.from('one') };
  const b = { name: 'css/b.css', bytes: Buffer.from('two') };
  assert.equal(buildId([a, b]), buildId([b, a]));
  assert.match(buildId([a, b]), /^[0-9a-f]{10}$/);
  assert.notEqual(buildId([a, b]), buildId([a, { ...b, bytes: Buffer.from('twp') }]));
  assert.notEqual(buildId([a, b]), buildId([a, { ...b, name: 'css/c.css' }]));
});

test('rewriting every real source module yields valid JavaScript and stamps every relative import', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cachebust-'));
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  let files = 0;
  let specs = 0;
  for (const f of walk(path.join(root, 'web/js')).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(f, 'utf8');
    const out = bustModuleImports(src, ID);
    const rel = [...src.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"\n]*?\.js)\1/g)].length;
    const stamped = [...out.matchAll(new RegExp(`(['"])\\.{1,2}/[^'"\\n]*?\\.js\\?v=${ID}\\1`, 'g'))].length;
    assert.equal(stamped, rel, `${path.relative(root, f)}: ${stamped} stamped vs ${rel} relative imports`);
    specs += rel;
    const target = path.join(dir, `${files++}.mjs`);
    fs.writeFileSync(target, out);
    execFileSync(process.execPath, ['--check', target]); // throws on a syntax error
  }
  assert.ok(files > 40 && specs > 100, `checked ${files} files / ${specs} imports`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the source tree has the build-id placeholder the build replaces, exactly once', () => {
  const data = fs.readFileSync(path.join(root, 'web/js/core/data.js'), 'utf8');
  assert.equal((data.match(/__BUILD_ID__/g) || []).length, 1);
  assert.match(data, /v=\$\{BUILD_ID\}/);
});
