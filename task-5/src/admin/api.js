// Every call to the Django API (task-3) goes through this file.

export const DEFAULT_SERVER = `${location.protocol}//${location.hostname || "127.0.0.1"}:8000`;

export const getServer = () => localStorage.getItem("zc-admin-server") || DEFAULT_SERVER;
export const setServer = (url) => localStorage.setItem("zc-admin-server", url || DEFAULT_SERVER);

const getToken = () => sessionStorage.getItem("zc-admin-token");
export const getUsername = () => sessionStorage.getItem("zc-admin-user") || "";
export const isLoggedIn = () => Boolean(getToken());

export function clearSession() {
  sessionStorage.removeItem("zc-admin-token");
  sessionStorage.removeItem("zc-admin-user");
}

// Django sends { detail: "..." } or { field: ["..."] }. Turn both into one line of text.
function errorText(data, status) {
  if (data.detail) return data.detail;
  const lines = Object.entries(data).map(([field, text]) => `${field}: ${[text].flat().join(" ")}`);
  return lines.join(" · ") || `Error ${status}`;
}

export async function api(path, { method = "GET", body } = {}) {
  const token = getToken();
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Token ${token}`;

  let response;
  try {
    response = await fetch(`${getServer().replace(/\/$/, "")}/api/${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error(`Can't reach the server at ${getServer()}. Is Django running?`);
  }

  const isNotStaff = response.status === 403 && path.startsWith("staff/stats");
  if (token && (response.status === 401 || isNotStaff)) {
    window.dispatchEvent(new Event("session-ended")); // App.jsx listens and shows the login page
    throw new Error("Your session ended. Please log in again.");
  }
  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorText(data, response.status));
  return data;
}

// getList("bills", { page: 2 }) -> GET /api/bills/?page=2
export function getList(name, params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    [value].flat().forEach((item) => query.append(key, item));
  }
  return api(`${name}/?${query}`);
}

export async function login(username, password) {
  const data = await api("staff/login/", { method: "POST", body: { username, password } });
  sessionStorage.setItem("zc-admin-token", data.token);
  sessionStorage.setItem("zc-admin-user", data.username);
}
