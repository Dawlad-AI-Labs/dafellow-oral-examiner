import { useSyncExternalStore } from 'react';

/** A very small store: one state object, shallow updates, selectors via useSyncExternalStore.
 * Selectors must return existing references (a slice or a primitive), never a fresh object. */
export function createStore<T extends object>(initial: T, persistKey?: string, persistPick?: (s: T) => Partial<T>) {
  let state = initial;
  if (persistKey) {
    try {
      const saved = localStorage.getItem(persistKey);
      if (saved) state = { ...initial, ...JSON.parse(saved) };
    } catch { /* storage may be unavailable */ }
  }
  const subs = new Set<() => void>();
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    if (!persistKey) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(persistKey, JSON.stringify(persistPick ? persistPick(state) : state)); } catch { /* full or blocked */ }
    }, 150);
  };
  const store = {
    get: () => state,
    set(patch: Partial<T> | ((s: T) => Partial<T>)) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      subs.forEach((fn) => fn());
      save();
    },
    reset() { state = initial; subs.forEach((fn) => fn()); save(); },
    subscribe(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; },
  };
  return store;
}

export type Store<T extends object> = ReturnType<typeof createStore<T>>;

export function useSlice<T extends object, R>(store: Store<T>, select: (s: T) => R): R {
  return useSyncExternalStore(store.subscribe, () => select(store.get()), () => select(store.get()));
}

export const uid = (prefix = '') => prefix + Math.random().toString(36).slice(2, 10);
