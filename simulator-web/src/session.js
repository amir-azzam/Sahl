// The login of the simulated phone. It stays in this tab only.
import { createStore } from "./shared/store.js";

const TOKEN = "sahl-sim-token";
const PHONE = "sahl-sim-phone";

const read = (notice = "") => ({
  token: sessionStorage.getItem(TOKEN),
  phone: sessionStorage.getItem(PHONE) || "",
  notice,
});

export const sessionStore = createStore(read());
export const getToken = () => sessionStorage.getItem(TOKEN);

const endListeners = [];
export const onSessionEnd = (tell) => endListeners.push(tell);

export function startSession(token, phone) {
  sessionStorage.setItem(TOKEN, token);
  sessionStorage.setItem(PHONE, phone);
  sessionStore.set(read());
}

// Never logout/: a customer has one token for all devices, so it would log out the wallet too.
export function endSession(notice = "") {
  sessionStorage.removeItem(TOKEN);
  sessionStorage.removeItem(PHONE);
  sessionStore.set(read(notice));
  endListeners.forEach((tell) => tell());
}
