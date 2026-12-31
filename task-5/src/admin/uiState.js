import { createStore } from "../shared/store.js";

export const panelStore = createStore(null); // the side panel: { id, type, record, people }
export const toastStore = createStore(null);

let panelId = 0;
export function openPanel(panel) {
  panelId += 1;
  panelStore.set({ ...panel, id: panelId });
}
export const closePanel = () => panelStore.set(null);

let toastId = 0;
let toastTimer;
export function notify(message) {
  toastId += 1;
  toastStore.set({ id: toastId, message });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastStore.set(null), 3200);
}
