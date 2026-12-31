// Every request of this site. Only the SMS inbox needs a token.
import { atmApi } from "./shared/atm.js";
import { DEFAULT_SERVER, readAnswer, send } from "./shared/server.js";
import { endSession, getToken } from "./session.js";

export const OFF = "The simulators are off on this server.";

async function call(method, path, body) {
  return readAnswer(await send(DEFAULT_SERVER, path, { method, body }));
}

async function inbox(method, path) {
  const token = getToken();
  const response = await send(DEFAULT_SERVER, path, { method, token });
  if (response.status === 401) {
    if (token === getToken()) endSession("Sign in again.");
    throw new Error("Sign in again.");
  }
  return readAnswer(response);
}

// ---------- bank ----------

export async function getBank() {
  try {
    return await call("GET", "simulator/bank/deposits/");
  } catch (error) {
    if (error.status === 404) throw new Error(OFF);
    if (error.noAnswer) throw new Error("Can't reach the bank server. Trying again.");
    throw error;
  }
}
export const setAutoApprove = (isOn) => call("POST", "simulator/bank/config/", { auto_approve_deposits: isOn });
export const decide = (id, decision) => call("POST", `simulator/bank/deposits/${id}/${decision}/`);

// ---------- ATM ----------

export const atm = atmApi(call);
export const atmDeposit = (phone, amount) => call("POST", "simulator/deposit/", { phone, amount });

// ---------- the customer's phone ----------

export const login = (phone, pin) => call("POST", "login/", { phone, pin });
export const getInbox = () => inbox("GET", "simulator/sms/");
export const readMessage = (id) => inbox("POST", `simulator/sms/${id}/read/`);
export const readAllMessages = () => inbox("POST", "simulator/sms/read-all/");
