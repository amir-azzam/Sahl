// Every call from the admin panel to the Django API (task-3) goes through this file.
import { readAnswer, send } from "../shared/server.js";
import { endSession, getServer, getToken, sessionStore, setServer, startSession, tidyServer } from "./session.js";

export { getServer, setServer };

const SESSION_ENDED = "Your session ended. Please log in again.";

export async function api(path, { method = "GET", body } = {}) {
  const token = getToken();
  // Another tab changed the server, so this login is over.
  if (!token && sessionStore.get()) {
    endSession();
    throw new Error(SESSION_ENDED);
  }
  const response = await send(getServer(), path, { method, body, token });
  const isNotStaff = response.status === 403 && path.startsWith("staff/stats");
  if (token && (response.status === 401 || isNotStaff)) {
    // A late answer for an old login must not end the new one.
    if (token === getToken()) endSession();
    throw new Error(SESSION_ENDED);
  }
  return readAnswer(response);
}

export const post = (path, body) => api(path, { method: "POST", body });

// { page: 2, "include[]": ["a", "b"] } -> "page=2&include[]=a&include[]=b"
export function queryText(params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    [value].flat().forEach((item) => query.append(key, item));
  }
  return query.toString();
}

export async function getPhoto(path, signal) {
  const response = await send(getServer(), path, { token: getToken(), signal });
  if (!response.ok) throw new Error("Couldn’t load the photo.");
  return response.blob();
}

export async function login(username, password) {
  const server = getServer();
  const data = await post("staff/login/", { username, password });
  startSession(data.token, data.username, server);
}

// Log out from the old server first: its token must not reach the new one.
export async function changeServer(url) {
  if (tidyServer(url) === getServer()) return;
  if (getToken()) await post("staff/logout/").catch(() => {});
  setServer(url);
}

export async function logout() {
  await post("staff/logout/").catch(() => {}); // log out here even when the server is off
  endSession();
}
