// Where we are: the page name from the address ("#/send" -> "send"), plus what go() saved with it.
import { createRoute } from "../shared/route.js";
import { refreshAll } from "./queries.js";
import { getSessionId, onSessionEnd, sessionStore } from "./session.js";
import { hideSecrets, setSheet } from "./uiState.js";

// history.state outlives a logout, so it only holds ids and short words, never people or money.
const KEPT = ["from", "add", "friendId", "personId", "requestId", "depositId"];
const isPlain = (value) => ["string", "number", "boolean"].includes(typeof value);

function readPlace() {
  // An entry from another login is not ours: go Home.
  if (history.state && history.state.sessionId !== getSessionId()) return { page: "home" };
  return { ...history.state, page: location.hash.replace(/^#\/?/, "") };
}

export const routeStore = createRoute(readPlace);

// details: what the page needs, like { personId }. from: the page we came from, for Back.
// replace: true takes the place of this page, so Back skips it.
export function go(page, details = {}, { replace = false } = {}) {
  const place = routeStore.get();
  if (page === place.page && !replace && !Object.keys(details).length) {
    if (page !== "send" || !place.personId) return;
    replace = true;
  }
  if (place.page === "done") replace = true;
  const from = replace ? place.from : place.page;
  const kept = Object.entries({ ...details, from }).filter(([key, value]) => KEPT.includes(key) && isPlain(value));
  routeStore[replace ? "replace" : "push"](`#/${page}`, { ...Object.fromEntries(kept), sessionId: getSessionId() });
}

export function back() {
  if (routeStore.get().from) history.back();
  else go("home", {}, { replace: true });
}

routeStore.onChange(({ page }) => {
  setSheet(null);
  if (page !== "card") hideSecrets();
  if (sessionStore.get()) refreshAll();
});

onSessionEnd(() => go("welcome", {}, { replace: true }));
