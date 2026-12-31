// The staff login. Other modules hear about its end here, so nothing imports in a circle.
// A token is kept with the server that gave it, and is never sent to another one.
import { DEFAULT_SERVER } from "../shared/server.js";
import { createStore } from "../shared/store.js";

const TOKEN = "zc-admin-token";
const TOKEN_SERVER = "zc-admin-token-server";
const USER = "zc-admin-user";
const SERVER = "zc-admin-server";

export const tidyServer = (url) => url.trim().replace(/\/+$/, "") || DEFAULT_SERVER;
export const getServer = () => tidyServer(localStorage.getItem(SERVER) || "");
// The server address is shared by all tabs and the token is not, so check them every time.
export const getToken = () =>
  sessionStorage.getItem(TOKEN_SERVER) === getServer() ? sessionStorage.getItem(TOKEN) : null;
export const getUsername = () => sessionStorage.getItem(USER) || "";
export const sessionStore = createStore(Boolean(getToken()));

const endListeners = [];
export const onSessionEnd = (tell) => endListeners.push(tell);

export function startSession(token, username, server) {
  sessionStorage.setItem(TOKEN, token);
  sessionStorage.setItem(TOKEN_SERVER, server);
  sessionStorage.setItem(USER, username);
  sessionStore.set(Boolean(getToken()));
}

export function endSession() {
  sessionStorage.removeItem(TOKEN);
  sessionStorage.removeItem(TOKEN_SERVER);
  sessionStorage.removeItem(USER);
  sessionStore.set(false);
  endListeners.forEach((tell) => tell());
}

export function setServer(url) {
  const next = tidyServer(url);
  if (next === getServer()) return;
  localStorage.setItem(SERVER, next);
  endSession(); // the login and its data belong to the old server
}
