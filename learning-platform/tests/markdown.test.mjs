import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, renderInline, slugify } from '../web/js/lib/markdown.js';
import { highlight } from '../web/js/lib/highlight.js';

test('escapes raw HTML and scripts', () => {
  const html = renderMarkdown('<script>alert(1)</script> and <img src="x" onerror="alert(1)">');
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('onerror'));
});

test('blocks javascript: and data: URLs in links and images', () => {
  assert.ok(!renderInline('[x](javascript:alert(1))').includes('href'));
  assert.ok(!renderInline('![x](data:text/html;base64,AAAA)').includes('<img'));
  assert.ok(renderInline('[ok](https://example.com)').includes('rel="noopener noreferrer"'));
});

test('renders headings with unique ids, lists, tables and code fences', () => {
  const toc = [];
  const html = renderMarkdown('# A\n\n## A\n\n- one\n  - nested\n- two\n\n1. x\n2. y\n\n| h | i |\n|---|---|\n| 1 | 2 |\n\n```python\nprint(1)\n```', { toc });
  assert.match(html, /<h1 id="a">/);
  assert.match(html, /<h2 id="a-1">/);
  assert.match(html, /<ul><li>one<ul><li>nested<\/li><\/ul><\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<ol><li>x<\/li><li>y<\/li><\/ol>/);
  assert.match(html, /<th>h<\/th>/);
  assert.match(html, /data-lang="python"/);
  assert.equal(toc.length, 2);
});

test('inline code is not interpreted', () => {
  assert.equal(renderInline('`**not bold** <b>`'), '<code>**not bold** &lt;b&gt;</code>');
});

test('resolveLink can rewrite or drop links', () => {
  const out = renderInline('[a](x.md) [b](y.md)', { resolveLink: (h) => (h === 'x.md' ? { href: '#/notes/x', external: false } : null) });
  assert.match(out, /<a href="#\/notes\/x">a<\/a> b/);
});

test('slugify handles punctuation', () => {
  assert.equal(slugify('Hello, World! `code`'), 'hello-world-code');
});

test('highlighter output is always escaped', () => {
  const html = highlight('x = "<b>" # <i>', 'python');
  assert.ok(!html.includes('<b>') && !html.includes('<i>'));
  assert.ok(highlight('<a href="x" onclick=\'y\'>{{ v }}</a>', 'html').includes('&lt;'));
});
