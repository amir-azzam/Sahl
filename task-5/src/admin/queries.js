import { clearQueries, createQuery } from "../shared/query.js";
import { api, queryText } from "./api.js";
import { byId } from "./helpers.js";
import { routeStore } from "./route.js";
import { onSessionEnd, sessionStore } from "./session.js";
import { closePanel } from "./uiState.js";

export const statsQuery = createQuery(() => api("staff/stats/"));
// listQuery("bills", "page=2") -> GET /api/bills/?page=2
export const listQuery = createQuery((name, query) => api(`${name}/?${query}`));
export const customerQuery = createQuery(async (id) => (await api(`customers/${id}/`)).customer);
export const atmQuery = createQuery(() => api("staff/atm-pool/"));

// The API filters by sender or by receiver, so ask for both and join the answers.
export const customerTxnsQuery = createQuery(async (id) => {
  const params = { "include[]": ["customer.*", "receiver.*"], "sort[]": "-time", per_page: 10 };
  const [sent, received] = await Promise.all(
    ["filter{customer}", "filter{receiver}"].map((key) => api(`transactions/?${queryText({ ...params, [key]: id })}`)),
  );
  const txns = Object.values(byId([...sent.transactions, ...received.transactions]));
  return {
    txns: txns.sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 10),
    people: { ...byId(sent.customers), ...byId(received.customers) },
  };
});

const QUERIES = [statsQuery, listQuery, customerQuery, atmQuery, customerTxnsQuery];
export const refreshAll = () => QUERIES.forEach((query) => query.reload());

let lastVisit = routeStore.get().visit;
routeStore.onChange(({ visit }) => {
  if (visit === lastVisit) return; // only the search or the page number changed
  lastVisit = visit;
  closePanel();
  if (sessionStore.get()) refreshAll();
});

onSessionEnd(() => {
  closePanel();
  clearQueries();
});
