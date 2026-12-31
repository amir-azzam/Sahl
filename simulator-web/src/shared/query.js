// Server data that lives outside React.
// The first component that watches an entry starts the request. Old data stays while new data comes.
import { useSyncExternalStore } from "react";
import { createStore } from "./store.js";

const EMPTY = { data: undefined, error: "" };
const NOTHING = createStore(EMPTY);
const allQueries = [];

function createEntry(load, onChange) {
  const store = createStore(EMPTY);
  let watchers = 0;
  let newest = 0; // a slow old answer must not replace a newer one
  let isLoading = false;

  function set(next) {
    store.set(next);
    onChange(next);
  }

  const entry = {
    get: store.get,
    isWatched: () => watchers > 0,
    subscribe(listener) {
      const stop = store.subscribe(listener);
      watchers += 1;
      if (watchers === 1 && !isLoading) entry.reload();
      return () => {
        watchers -= 1;
        stop();
      };
    },
    async reload() {
      newest += 1;
      const mine = newest;
      isLoading = true;
      try {
        const data = await load();
        if (mine === newest) set({ data, error: "" });
      } catch (error) {
        if (mine === newest) set({ data: store.get().data, error: error.message });
      } finally {
        if (mine === newest) isLoading = false;
      }
    },
    replace(data) {
      newest += 1;
      isLoading = false;
      set({ data, error: "" });
    },
    clear() {
      newest += 1;
      isLoading = false;
      set(EMPTY);
    },
  };
  return entry;
}

export function createQuery(load) {
  const entries = new Map(); // arguments as text -> entry
  const watchers = new Set();
  const query = {
    entry(args = []) {
      const key = JSON.stringify(args);
      if (!entries.has(key)) {
        entries.set(key, createEntry(() => load(...args), (next) => watchers.forEach((tell) => tell(next))));
      }
      return entries.get(key);
    },
    onChange: (tell) => watchers.add(tell),
    reload: () =>
      Promise.all([...entries.values()].filter((entry) => entry.isWatched()).map((entry) => entry.reload())),
    clear() {
      for (const [key, entry] of entries) {
        entry.clear();
        if (!entry.isWatched()) entries.delete(key);
      }
    },
  };
  allQueries.push(query);
  return query;
}

export const clearQueries = () => allQueries.forEach((query) => query.clear());

// args = null: watch nothing and ask nothing.
export function useQuery(query, args = []) {
  const entry = args ? query.entry(args) : NOTHING;
  return useSyncExternalStore(entry.subscribe, entry.get);
}
