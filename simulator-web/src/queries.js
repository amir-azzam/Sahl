import { getBank, getInbox, atm } from "./api.js";
import { createPoll } from "./shared/poll.js";
import { createQuery } from "./shared/query.js";
import { createStore } from "./shared/store.js";
import { onSessionEnd } from "./session.js";

export const bankQuery = createQuery(getBank);
export const atmQuery = createQuery(atm.status);
export const smsQuery = createQuery(getInbox);

export const bankPoll = createPoll(() => bankQuery.reload(), 2000);
export const smsPoll = createPoll(() => smsQuery.reload(), 3000);

// The phone that got the last SMS, so the operator has less to type.
export const lastPhoneStore = createStore("");
// Codes that were used on this ATM, so the message can say when: [{ phone, time }].
export const usedCodeStore = createStore([]);

onSessionEnd(() => smsQuery.clear());

// Something happened at the bank or the ATM: show its SMS at once.
export function afterAction(phone) {
  lastPhoneStore.set(phone);
  smsQuery.reload();
}
