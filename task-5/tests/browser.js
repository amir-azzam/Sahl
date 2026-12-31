// A small pretend browser, and the real app modules loaded through Vite. No server, no database.
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

const memory = () => {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    clear: () => items.clear(),
  };
};

const listeners = {};
export const calls = []; // every request: { url, token }
let answer = () => reply(200, {});

export const reply = (status, body) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
export const onFetch = (handler) => (answer = handler);

function moveTo(address) {
  globalThis.location.hash = address.includes("#") ? address.slice(address.indexOf("#")) : "";
}

export function installBrowser() {
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define("sessionStorage", memory());
  define("localStorage", memory());
  define("location", { protocol: "http:", hostname: "localhost", hash: "" });
  define("history", {
    state: null,
    pushState(state, _, address) { this.state = state; moveTo(address); },
    replaceState(state, _, address) { this.state = state; moveTo(address); },
  });
  define("addEventListener", (type, listener) => (listeners[type] ||= []).push(listener));
  define("fetch", async (url, { headers = {} } = {}) => {
    calls.push({ url, token: headers.Authorization?.replace("Token ", "") || null });
    return answer(url);
  });
}

// The browser's Back or Forward to an older history entry.
export function popTo(state, hash) {
  history.state = state;
  location.hash = hash;
  listeners.popstate.forEach((listener) => listener());
}

export async function loadApp() {
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false,
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  return { load: (path) => vite.ssrLoadModule(`/src/${path}`), close: () => vite.close() };
}
