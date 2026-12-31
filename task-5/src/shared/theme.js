// Light is the default. The key zc-day keeps its old meaning: "1" light, "0" dark.
import { createStore } from "./store.js";

const KEY = "zc-day";
export const themeStore = createStore(localStorage.getItem(KEY) !== "0" ? "light" : "dark");

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === "light" ? "#F8F8F6" : "#0D0D0F";
}

applyTheme(themeStore.get());

export function toggleTheme() {
  const theme = themeStore.get() === "light" ? "dark" : "light";
  localStorage.setItem(KEY, theme === "light" ? "1" : "0");
  applyTheme(theme);
  themeStore.set(theme);
}
