// "#/bank" (default), "#/atm" or "#/sms".
import { createRoute } from "./shared/route.js";

export const routeStore = createRoute(() => {
  const tab = location.hash.replace(/^#\/?/, "");
  return { tab: tab === "atm" || tab === "sms" ? tab : "bank" };
});
