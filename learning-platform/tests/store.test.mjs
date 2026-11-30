import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, defaultState, STORAGE_KEY } from '../web/js/core/store.js';

function fakeStorage(seed = {}) {
  const m = new Map(Object.entries(seed));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) };
}

test('persists updates and reloads them', () => {
  const st = fakeStorage();
  const a = createStore(st);
  a.update((s) => { s.prefs.mode = 'explore'; s.topics.x = { status: 'completed' }; });
  const b = createStore(st);
  assert.equal(b.get().prefs.mode, 'explore');
  assert.equal(b.get().topics.x.status, 'completed');
});

test('corrupt data is backed up and replaced with defaults', () => {
  const st = fakeStorage({ [STORAGE_KEY]: '{not json' });
  const s = createStore(st);
  assert.deepEqual(s.get(), defaultState());
  assert.equal(st.m.get(`${STORAGE_KEY}.corrupt-backup`), '{not json');
});

test('falls back to memory when storage throws and reports non-persistent', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
  const s = createStore(broken);
  assert.equal(s.persistent, false);
  s.update((x) => { x.prefs.theme = 'dark'; });
  assert.equal(s.get().prefs.theme, 'dark');
});

test('write failures flip persistent to false without throwing', () => {
  const st = fakeStorage();
  const s = createStore(st);
  st.setItem = () => { throw new Error('quota'); };
  s.update((x) => { x.prefs.theme = 'dark'; });
  assert.equal(s.persistent, false);
});

test('reset clears progress; export then import round-trips; bad imports are rejected', () => {
  const st = fakeStorage();
  const s = createStore(st);
  s.update((x) => { x.topics.a = { status: 'completed' }; x.items.k = { att: 2 }; });
  const dump = s.exportJson();
  s.reset();
  assert.deepEqual(Object.keys(s.get().topics), []);
  assert.equal(s.importJson(dump).ok, true);
  assert.equal(s.get().topics.a.status, 'completed');
  assert.equal(s.importJson('nope').ok, false);
  assert.equal(s.importJson('{"v":1}').ok, false);
  assert.equal(s.get().topics.a.status, 'completed');
});

test('unknown pref keys from older saves keep defaults for new ones', () => {
  const st = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ v: 1, prefs: { mode: 'explore' }, topics: {}, items: {} }) });
  const s = createStore(st).get();
  assert.equal(s.prefs.mode, 'explore');
  assert.equal(s.prefs.revisionLength, 'standard');
});
