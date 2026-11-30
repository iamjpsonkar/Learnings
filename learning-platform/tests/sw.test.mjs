// Runs the REAL generated service worker against a simulated Cache API and network.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildServiceWorker, precacheList } from '../scripts/lib/swgen.mjs';

const ID = 'abcdef0123';
const SCOPE = 'https://user.github.io/Learnings/';
const LIST = precacheList({ id: ID, jsFiles: ['js/main.js', 'js/core/dom.js'], cssFiles: ['css/base.css'] });
const SRC = buildServiceWorker({ id: ID, precache: LIST });

function makeEnv(network = async (url) => new Response(`net:${url}`, { status: 200 })) {
  const store = new Map(); // cacheName -> Map(url -> Response)
  const fetched = [];
  const key = (r) => (typeof r === 'string' ? r : r.url);
  const mkCache = (name) => ({
    async match(r) { const res = store.get(name).get(key(r)); return res ? res.clone() : undefined; },
    async put(r, res) { store.get(name).delete(key(r)); store.get(name).set(key(r), res); },
    async keys() { return [...store.get(name).keys()].map((url) => ({ url })); },
    async delete(r) { return store.get(name).delete(key(r)); },
    async addAll(reqs) { for (const r of reqs) { fetched.push(key(r)); const res = await network(key(r), r); if (!res.ok) throw new Error(`addAll ${res.status}`); store.get(name).set(key(r), res); } },
  });
  const caches = {
    async open(name) { if (!store.has(name)) store.set(name, new Map()); return mkCache(name); },
    async keys() { return [...store.keys()]; },
    async delete(name) { return store.delete(name); },
    async match(r, opts = {}) { for (const [n, m] of store) { if (opts.cacheName && opts.cacheName !== n) continue; const res = m.get(key(r)); if (res) return res.clone(); } return undefined; },
  };
  const listeners = {};
  const state = { skipped: false, claimed: false, online: true, networkCalls: [] };
  const self = { registration: { scope: SCOPE }, location: new URL(SCOPE), addEventListener: (t, fn) => { listeners[t] = fn; }, skipWaiting() { state.skipped = true; }, clients: { claim: async () => { state.claimed = true; } } };
  const fetchImpl = async (req, init) => {
    const url = key(req);
    state.networkCalls.push({ url, init });
    if (!state.online) throw new TypeError('Failed to fetch');
    return network(url, req);
  };
  vm.runInNewContext(SRC, { self, caches, fetch: fetchImpl, Request, Response, URL, console });
  const waits = [];
  const fire = async (type, extra = {}) => { const ev = { waitUntil: (p) => waits.push(p), ...extra }; listeners[type](ev); await Promise.all(waits.splice(0)); return ev; };
  const request = async (url, { method = 'GET', mode = 'cors' } = {}) => {
    let responded;
    const ev = { request: { url, method, mode }, respondWith: (p) => { responded = p; }, waitUntil: (p) => waits.push(p) };
    listeners.fetch(ev);
    const res = responded ? await responded : null;
    await Promise.all(waits.splice(0));
    return { handled: !!responded, res };
  };
  return { store, state, fetched, caches, fire, request, listeners };
}
const abs = (p) => new URL(p, SCOPE).href;

test('generated worker is valid JavaScript with every placeholder replaced and only relative precache URLs', () => {
  assert.ok(!/__SW_/.test(SRC));
  assert.ok(SRC.includes(`const BUILD_ID = '${ID}'`));
  const tmp = path.join(os.tmpdir(), `sw-${process.pid}.js`);
  fs.writeFileSync(tmp, SRC);
  execFileSync(process.execPath, ['--check', tmp]);
  fs.rmSync(tmp);
  assert.ok(LIST.includes('index.html') && LIST.includes(`data/content.json?v=${ID}`) && LIST.includes(`js/main.js?v=${ID}`) && LIST.includes(`css/base.css?v=${ID}`));
  assert.throws(() => buildServiceWorker({ id: ID, precache: ['/abs.js'] }), /relative/);
  assert.throws(() => buildServiceWorker({ id: ID, precache: ['https://x/y.js'] }), /relative/);
  assert.throws(() => buildServiceWorker({ id: 'nope', precache: [] }), /bad build id/);
});

test('install precaches the whole list under a cache named for the build, and fails loudly if a file is missing', async () => {
  const env = makeEnv();
  await env.fire('install');
  assert.deepEqual([...env.store.keys()], [`learnings-${ID}`]);
  assert.deepEqual(env.fetched.sort(), LIST.map(abs).sort());
  const bad = makeEnv(async (url) => new Response('x', { status: url.includes('base.css') ? 404 : 200 }));
  await assert.rejects(bad.fire('install'), /addAll/);
});

test('activate removes older builds caches but keeps the current, the runtime cache and unrelated caches', async () => {
  const env = makeEnv();
  for (const n of ['learnings-oldbuild', `learnings-${ID}`, 'learnings-runtime-v1', 'someone-elses']) await env.caches.open(n);
  await env.fire('activate');
  assert.deepEqual([...env.store.keys()].sort(), [`learnings-${ID}`, 'learnings-runtime-v1', 'someone-elses'].sort());
  assert.equal(env.state.claimed, true);
});

test('it never touches POSTs, cross-origin requests (AI providers, local Ollama) or URLs outside its scope', async () => {
  const env = makeEnv();
  await env.fire('install');
  for (const [url, opts] of [[abs('data/content.json?v=1'), { method: 'POST' }], ['https://api.groq.com/openai/v1/chat/completions', {}], ['http://localhost:11434/v1/chat/completions', {}], ['https://generativelanguage.googleapis.com/v1beta/models/x:generateContent', { method: 'POST' }], ['https://user.github.io/OtherRepo/index.html', {}], ['https://user.github.io/Learnings-extra/x.js?v=1', {}]]) {
    const r = await env.request(url, opts);
    assert.equal(r.handled, false, `must not intercept ${url}`);
  }
  assert.equal(env.state.networkCalls.length, 0);
});

test('stamped assets are served from the precache with the network DOWN, and are not refetched when cached', async () => {
  const env = makeEnv();
  await env.fire('install');
  const before = env.state.networkCalls.length;
  env.state.online = false;
  const r = await env.request(abs(`js/main.js?v=${ID}`));
  assert.equal(r.handled, true);
  assert.equal(await r.res.text(), `net:${abs(`js/main.js?v=${ID}`)}`);
  const c = await env.request(abs(`data/content.json?v=${ID}`));
  assert.equal(c.res.ok, true);
  env.state.online = true;
  await env.request(abs(`js/main.js?v=${ID}`));
  assert.equal(env.state.networkCalls.length, before, 'cache-first: no network for a cached stamped URL');
});

test('page navigations: network first (always revalidated) and the cached shell when offline', async () => {
  const env = makeEnv(async (url) => new Response(url.endsWith('index.html') || url === SCOPE ? '<html>fresh</html>' : 'x'));
  await env.fire('install');
  const online = await env.request(SCOPE, { mode: 'navigate' });
  assert.equal(await online.res.text(), '<html>fresh</html>');
  assert.equal(env.state.networkCalls.at(-1).init.cache, 'no-cache', 'the HTML shell is revalidated on every load');
  env.state.online = false;
  const offline = await env.request(`${SCOPE}#/topics`.replace('#/topics', '?x=1'), { mode: 'navigate' });
  assert.equal(await offline.res.text(), '<html>fresh</html>');
  const bare = makeEnv();
  bare.state.online = false;
  await assert.rejects(bare.request(SCOPE, { mode: 'navigate' }).then((r) => r.res), TypeError);
});

test('library notes are cached on demand, served offline later, and the runtime cache is capped (oldest evicted)', async () => {
  const env = makeEnv();
  await env.request(abs('notes/KUBERNETES/README.md'));
  env.state.online = false;
  const again = await env.request(abs('notes/KUBERNETES/README.md'));
  assert.equal(await again.res.text(), `net:${abs('notes/KUBERNETES/README.md')}`);
  env.state.online = true;
  for (let i = 0; i < 170; i++) await env.request(abs(`notes/area/note-${i}.md`));
  const keys = [...env.store.get('learnings-runtime-v1').keys()];
  assert.equal(keys.length, 150);
  assert.ok(!keys.includes(abs('notes/KUBERNETES/README.md')), 'oldest entry evicted');
  assert.ok(keys.includes(abs('notes/area/note-169.md')));
});

test('unstamped data files: stale-while-revalidate, and a clear failure when offline with nothing cached', async () => {
  let version = 1;
  const env = makeEnv(async (url) => new Response(`v${version}:${url}`));
  const url = abs('data/notes-search.json');
  assert.equal(await (await env.request(url)).res.text(), `v1:${url}`);
  version = 2;
  const stale = await env.request(url);
  assert.equal(await stale.res.text(), `v1:${url}`, 'returns the cached copy immediately');
  assert.equal(await (await env.request(url)).res.text(), `v2:${url}`, 'and the background refresh made the next one current');
  const offline = makeEnv();
  offline.state.online = false;
  const miss = await offline.request(url);
  assert.equal(miss.res.type, 'error');
});

test('a waiting worker only takes over when asked: SKIP_WAITING activates it, nothing else does', async () => {
  const env = makeEnv();
  await env.fire('install');
  await env.fire('message', { data: 'something-else' });
  assert.equal(env.state.skipped, false, 'installing never skips waiting by itself');
  await env.fire('message', { data: 'SKIP_WAITING' });
  assert.equal(env.state.skipped, true);
});
