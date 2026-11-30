#!/usr/bin/env node
// Tiny static file server for local testing of dist/. `--base /Learnings/` mounts the site under a sub-path,
// reproducing GitHub Pages project-site URLs so repository-relative path bugs show up locally.
//   node scripts/serve.mjs [--port 4173] [--base /Learnings/] [--dir dist] [--cache 600]
// --cache N sends `cache-control: max-age=N` like GitHub Pages does (default: no-cache), to reproduce stale-cache problems.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const port = Number(opt('--port', 4173));
const cacheSecs = Number(opt('--cache', 0));
let base = opt('--base', '/');
if (!base.endsWith('/')) base += '/';
const root = path.resolve(here, '..', opt('--dir', 'dist'));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end('bad request'); return; }
  if (!url.startsWith(base)) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found (outside base path)'); return; }
  let rel = url.slice(base.length) || 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403).end('forbidden'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': cacheSecs ? `max-age=${cacheSecs}` : 'no-cache' });
    res.end(data);
  });
});
server.listen(port, () => console.log(`serving ${root} at http://localhost:${port}${base}`));
