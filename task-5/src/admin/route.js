// "#/transactions?search=010&page=2" -> { page: "transactions", params: { search: "010", page: "2" } }
import { createRoute } from "../shared/route.js";

export const PAGE_IDS = ["overview", "customers", "transactions", "kyc", "atm", "bills", "companies", "institutions", "settings"];

export const routeStore = createRoute(() => {
  const [name, search] = location.hash.replace(/^#\/?/, "").split("?");
  return {
    page: PAGE_IDS.includes(name) ? name : "overview",
    params: Object.fromEntries(new URLSearchParams(search)),
  };
});

export const go = (page) => routeStore.push(`#/${page}`);

// Keeps search, filter and page in the address, without a new history entry.
export function setParams(patch) {
  const { page, params } = routeStore.get();
  const next = new URLSearchParams(Object.entries({ ...params, ...patch }).filter(([, value]) => value));
  routeStore.replace(`#/${page}${next.size ? `?${next}` : ""}`);
}
