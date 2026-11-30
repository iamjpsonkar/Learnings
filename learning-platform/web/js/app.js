// Application singletons shared by views: the progress store and a clock. Views never touch localStorage directly.
import { createStore } from './core/store.js';

let storage = null;
try { storage = window.localStorage; } catch { storage = null; }
export const app = {
  store: createStore(storage),
  now: () => new Date(),
};
/** Run an engine mutation against the persisted state. */
export const act = (fn) => app.store.update(fn);
export const state = () => app.store.get();
