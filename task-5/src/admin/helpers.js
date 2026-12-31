import { longDate, shortDate, clockText } from "../shared/dates.js";
import { egp as formatPiastres, toPiastres } from "../shared/money.js";
import { cleanPhone, phoneText } from "../shared/phone.js";

// Django sends money as text ("350.00").
export const egp = (value) => formatPiastres(toPiastres(value));
export const count = (value) => new Intl.NumberFormat("en-US").format(value || 0);

export function when(value) {
  const date = new Date(value);
  return `${shortDate(date)} ${date.getFullYear()}, ${clockText(date)}`;
}

// [{ id: 7, name: "Nour" }] -> { 7: { id: 7, name: "Nour" } }
export const byId = (list = []) => Object.fromEntries(list.map((item) => [item.id, item]));

export const KINDS = ["Cash in", "Cash out", "Send money", "Bill", "Tuition", "Mobile recharge", "24-hour card", "Card refund"];

// "29805140102345" -> "2 980514 01 02345"
export const nationalIdText = (number) =>
  [number.slice(0, 1), number.slice(1, 7), number.slice(7, 9), number.slice(9)].join(" ");

export function accountStatus(customer) {
  if (customer.kyc_paused) return "Paused";
  const deadline = customer.kyc_deadline && new Date(customer.kyc_deadline);
  if (customer.kyc_status === "approved") return "Active";
  return deadline > new Date() ? `Grace until ${longDate(deadline)}` : "Restricted";
}

// What a phone search box holds: 11 digits at most. null: this is not a phone number.
export function readPhoneSearch(text) {
  const phone = cleanPhone(text);
  return /^\d*$/.test(phone) ? phone.slice(0, 11) : null;
}

export const KYC_NAMES = { unverified: "Not sent", pending: "Waiting for review", rejected: "Rejected", approved: "Approved" };

// ---------- one transaction, seen by one customer or by nobody ----------

// What one customer's wallet gained or lost, in piastres.
export function walletChange(txn, isReceiver = false) {
  const amount = toPiastres(txn.amount);
  const fee = toPiastres(txn.fee);
  if (txn.kind === "Send money" && isReceiver) return amount;
  if (txn.kind === "Card refund") return amount;
  if (txn.kind === "Cash in") return amount - fee;
  return -(amount + fee);
}

const person = (people, id) => [people[id]?.name || `#${id}`, phoneText(people[id]?.phone || "")];

// The two lines about the other side of a transaction. phone: the searched customer's, if any.
export function otherSide(txn, people, phone = "") {
  const { kind, details = "" } = txn;
  const name = details.split(" to ").slice(1).join(" to ").split(" for ")[0];
  switch (kind) {
    case "Send money":
      return person(people, people[txn.receiver]?.phone === phone ? txn.customer : txn.receiver);
    case "Bill":
    case "Tuition":
      return [name || kind, details.replace(` to ${name}`, "")];
    case "Mobile recharge":
      return ["Mobile credit", details];
    case "Cash in":
      if (details === "Sahl ATM deposit") return ["Sahl ATM", ""];
      return [details.startsWith("Bank deposit") ? "Bank" : "Agent", ""];
    case "Cash out":
      return [details === "Sahl ATM withdrawal" ? "Sahl ATM" : "Agent", ""];
    default:
      return ["24-hour card", details ? `Ending ${details.slice(-4)}` : ""];
  }
}

export function direction(txn, isReceiver) {
  const names = { "Cash in": "Deposited", "Cash out": "Withdrawn", "24-hour card": "To card", "Card refund": "From card" };
  if (txn.kind === "Send money") return isReceiver ? "Received" : "Sent";
  return names[txn.kind] || "Paid";
}
