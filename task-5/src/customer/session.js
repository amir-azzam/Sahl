// The login token. Other modules hear about the end of a session here, so nothing imports in a circle.
import { createStore } from "../shared/store.js";

const TOKEN = "zc-token";
// Every login gets its own id. History entries carry it, so a new login can't open an old one's pages.
const SESSION = "zc-session";
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export const getToken = () => sessionStorage.getItem(TOKEN);
export const getSessionId = () => sessionStorage.getItem(SESSION) || "";
if (getToken() && !getSessionId()) sessionStorage.setItem(SESSION, newId());
export const sessionStore = createStore(Boolean(getToken()));

const endListeners = [];
const lockListeners = [];
export const onSessionEnd = (tell) => endListeners.push(tell);
export const onWalletLocked = (tell) => lockListeners.push(tell);
export const walletLocked = () => lockListeners.forEach((tell) => tell());

export function startSession(token) {
  sessionStorage.setItem(TOKEN, token);
  sessionStorage.setItem(SESSION, newId());
  sessionStore.set(true);
}

export function endSession(message) {
  sessionStorage.removeItem(TOKEN);
  sessionStorage.removeItem(SESSION);
  sessionStore.set(false);
  endListeners.forEach((tell) => tell(message));
}
