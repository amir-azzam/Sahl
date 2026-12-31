import { egp, feeOf } from "../shared/money.js";
import { digitsOnly, phoneText } from "../shared/phone.js";

export const HOUR = 60 * 60 * 1000;

export const isLive = (card) => Boolean(card) && (card.status === "active" || card.status === "frozen");

// Puts the slash in the card's expiry date: "1226" becomes "12/26".
export const readExpiry = (text) => digitsOnly(text).slice(0, 4).replace(/^(\d\d)(\d)/, "$1/$2");

// What is wrong with a phone number, or "" when it is good or not finished.
export function phoneError(phone, myPhone) {
  if (!/^\d*$/.test(phone)) return "Use numbers only";
  if (phone.length < 11) return "";
  if (!/^01\d{9}$/.test(phone)) return "Mobile numbers have 11 digits and start with 01";
  if (phone === myPhone) return "This is your own number";
  return "";
}

export const firstName = (name) => name.trim().split(" ")[0];

// Django hides letters with dots when the person is not a friend: "Ka•••• Fa••••".
export const isNameHidden = (person) => person.name.includes("•");

export const capital = (text) => text[0].toUpperCase() + text.slice(1);

export function timeLeft(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours} h ${minutes} min left`;
  return `${minutes}:${String(seconds % 60).padStart(2, "0")} left`;
}

// ---------- send ----------

// Who app.place means, from live data only. seen: a person looked up by phone in this session.
export function findSendTarget({ personId, requestId }, { people, requests, seen }) {
  if (requestId) {
    const request = requests?.find((item) => item.id === requestId && !item.isMine && item.status === "waiting");
    return { person: request?.person || null, request: request || null, isLoading: !requests };
  }
  if (!personId || people?.blocked.some((person) => person.id === personId)) return { person: null, request: null, isLoading: false };
  const listed = people && [...people.friends, ...people.received, ...people.sent].find((person) => person.id === personId);
  const person = listed || seen || null;
  return { person, request: null, isLoading: !person && !people };
}

// ---------- bills ----------

// Each lookup gets a number. Only the newest one may answer.
export function createLatest() {
  let newest = 0;
  return {
    next() {
      newest += 1;
      const mine = newest;
      return () => mine === newest;
    },
    cancel() {
      newest += 1;
    },
  };
}

// The amount of a bill counts only for the company and number it was asked for.
export const matchingQuote = (quote, companyId, accountNumber) =>
  quote && quote.companyId === companyId && quote.accountNumber === accountNumber ? quote : null;

// ---------- National ID ----------

// Which part of the Verify ID page shows. can_submit comes before "approved": a paused customer
// with an approved ID must be able to send a new one.
export function kycView(kyc) {
  if (kyc.kyc_status === "pending") return { view: "pending", title: "Your National ID is in review", banner: null };
  if (kyc.kyc_status === "approved" && !kyc.can_submit) {
    return { view: "approved", title: "Your National ID is approved", banner: kyc.kyc_paused ? "paused" : null };
  }
  const banner = kyc.kyc_status === "rejected" ? "rejected" : kyc.kyc_paused ? "paused" : null;
  return { view: kyc.can_submit ? "form" : "closed", title: "Verify your identity", banner };
}

// What stays open for a customer who may only withdraw and receive.
export const openServices = (card) =>
  isLive(card) ? "withdraw, receive money, and use your existing card until it expires" : "withdraw and receive money";

// ---------- transactions ----------

export const BILL_KINDS = ["Bill", "Tuition", "Mobile recharge"];

export const isMoneyIn = (txn) =>
  txn.isReceived || txn.kind === "Cash in" || txn.kind === "Card refund";

// Cash in is recorded before the fee. A transfer's receiver pays no fee.
export function walletAmount(txn) {
  if (txn.kind === "Cash in") return txn.amountP - txn.feeP;
  return isMoneyIn(txn) ? txn.amountP : txn.amountP + txn.feeP;
}

export const walletChange = (txn) => (isMoneyIn(txn) ? walletAmount(txn) : -walletAmount(txn));

export function sumMoney(txns, direction, from, to) {
  return txns
    .filter((txn) => isMoneyIn(txn) === (direction === "in") && txn.time >= from && txn.time < to)
    .reduce((total, txn) => total + walletAmount(txn), 0);
}

// Who the cash went to or came from, in "Cash in" and "Cash out".
function cashPlace(details) {
  if (details.startsWith("Sahl ATM")) return "Sahl ATM";
  return details.startsWith("Bank deposit") ? "Bank" : "Agent";
}

// How one transaction looks in a list and on its receipt. No icon means: show the person.
export function txnInfo(txn) {
  const { kind, details, person, isReceived } = txn;
  // Django writes "Electricity bill to Cairo Power for 0100...". Keep the name in the middle.
  const paidTo = details.split(" to ").slice(1).join(" to ").split(" for ")[0];

  switch (kind) {
    case "Cash in":
      return { icon: "withdraw", title: cashPlace(details), verb: "Deposited", label: "To", other: "Your wallet" };
    case "Cash out":
      return { icon: "withdraw", title: cashPlace(details), verb: "Withdrawn", label: "To", other: "Cash" };
    case "Send money":
      return {
        icon: person ? "" : "send",
        title: person ? person.name : kind,
        verb: isReceived ? "Received" : "Sent",
        label: isReceived ? "From" : "To",
        other: person ? `${person.name}, ${phoneText(person.phone)}` : details,
      };
    case "Bill":
      return { icon: "bills", title: details.split(" to ")[0], verb: "Paid", label: "To", other: paidTo };
    case "Tuition":
      return { icon: "tuition", title: kind, verb: "Paid", label: "To", other: paidTo };
    case "Mobile recharge":
      return { icon: "phone", title: kind, verb: "Paid", label: "To", other: "Your mobile credit" };
    case "Card refund":
      return { icon: "card", title: "24-hour card", verb: "Returned from card", label: "From", other: "Money left on your 24-hour card" };
    default:
      return { icon: "card", title: kind, verb: "Moved to card", label: "To", other: details || kind };
  }
}

// Newest first. Each day has its transactions and the balance at the end of that day.
export function groupByDay(txns, balanceP) {
  const days = [];
  let balance = balanceP;
  for (const txn of txns) {
    const key = txn.time.toDateString();
    if (days.at(-1)?.key !== key) days.push({ key, date: txn.time, closingP: balance, txns: [] });
    days.at(-1).txns.push(txn);
    balance -= walletChange(txn);
  }
  return days;
}

// The balance at the end of each of the last 7 days, oldest first.
export function weekBalances(txns, balanceP) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const nextDay = new Date(date);
    nextDay.setDate(nextDay.getDate() + 1);
    const later = txns.filter((txn) => txn.time >= nextDay);
    return { date, balanceP: later.reduce((balance, txn) => balance - walletChange(txn), balanceP) };
  });
}

// Amount, fee and total. Without an amount it shows dashes.
export function moneyRows(amountP, label = "Amount", feeP = feeOf(amountP || 0), totalLabel = "Total") {
  const show = (piastres) => (amountP ? egp(piastres) : "–");
  return [
    [label, show(amountP)],
    ["Fee (1%)", show(feeP)],
    [totalLabel, show(amountP + feeP), "total"],
  ];
}
