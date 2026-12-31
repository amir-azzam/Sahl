// The address, read into one object. popstate also covers hash changes.
import { createStore } from "./store.js";

export function createRoute(read) {
  // visit grows on every move to a new entry, so a page can start fresh. replace() keeps it.
  let visit = 0;
  const store = createStore({ ...read(), visit });
  const listeners = new Set();

  function update(isMove) {
    if (isMove) visit += 1;
    const next = { ...read(), visit };
    listeners.forEach((tell) => tell(next));
    store.set(next);
  }

  addEventListener("popstate", () => update(true));

  return {
    get: store.get,
    subscribe: store.subscribe,
    push(address, state = null) {
      history.pushState(state, "", address);
      update(true);
    },
    replace(address, state = null) {
      history.replaceState(state, "", address);
      update(false);
    },
    // Listeners run in the event, before React draws.
    onChange: (tell) => listeners.add(tell),
  };
}
