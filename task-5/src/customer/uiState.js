// What the screen shows that is not server data: hidden money, the pop-up, card secrets, messages.
import { createStore } from "../shared/store.js";
import { onSessionEnd } from "./session.js";

const SHOW_NUMBER_MS = 30000;
const NOTHING_TYPED = { number: "", expiry: "", cvv: "" };

export const hiddenStore = createStore(true); // balance and card money, until the PIN
export const sheetStore = createStore(null);
export const secretsStore = createStore({ shown: null, typed: NOTHING_TYPED }); // shown: { cardId, number, cvv }
export const outcomeStore = createStore(null); // the last payment, for the result page
export const filterStore = createStore("All");
export const toastStore = createStore(null);

// ---------- pop-up ----------

let sheetId = 0;
export function setSheet(sheet) {
  if (!sheet) return sheetStore.set(null);
  sheetId += 1;
  sheetStore.set({ ...sheet, id: sheetId }); // a new id starts the content fresh
}

// ---------- card number ----------

let secretTimer;
let typedTimer;
let reveals = 0;

function clearSecrets() {
  clearTimeout(secretTimer);
  clearTimeout(typedTimer);
  secretsStore.set({ shown: null, typed: NOTHING_TYPED });
}
// Leaving the Card page or logging out: also refuse an answer that is still on its way.
export function hideSecrets() {
  reveals += 1;
  clearSecrets();
}
// Call before asking Django. The answer is wanted only while this gives true.
export function startReveal() {
  reveals += 1;
  const mine = reveals;
  return () => mine === reveals;
}
export function showSecrets(shown) {
  clearTimeout(secretTimer);
  secretsStore.set({ ...secretsStore.get(), shown });
  secretTimer = setTimeout(clearSecrets, SHOW_NUMBER_MS);
}

export function clearTyped() {
  clearTimeout(typedTimer);
  secretsStore.set({ ...secretsStore.get(), typed: NOTHING_TYPED });
}
// Card details typed by hand also empty themselves, 30 seconds after the last key.
export function typeSecrets(patch) {
  clearTimeout(typedTimer);
  typedTimer = setTimeout(clearTyped, SHOW_NUMBER_MS);
  secretsStore.set({ ...secretsStore.get(), typed: { ...secretsStore.get().typed, ...patch } });
}

// ---------- people found by phone number ----------

// history.state holds only an id, so the person behind it stays here until the session ends.
const seenPeople = new Map();
export const rememberPerson = (person) => seenPeople.set(person.id, person);
export const seenPerson = (id) => seenPeople.get(id);

// ---------- messages ----------

let toastId = 0;
let toastTimer;
export function notify(message) {
  toastId += 1;
  toastStore.set({ id: toastId, message }); // a new id opens it again, above an open pop-up
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastStore.set(null), 4200);
}

export async function copy(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    notify(message);
  } catch {
    notify("Couldn’t copy. Select the text and copy it yourself.");
  }
}

onSessionEnd((message) => {
  setSheet(null);
  hideSecrets();
  seenPeople.clear();
  outcomeStore.set(null);
  hiddenStore.set(true);
  filterStore.set("All");
  if (message) notify(message);
});
