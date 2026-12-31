// Every call from the customer site to the Django API (task-3) is in this file.
import { atmApi } from "../shared/atm.js";
import { piastresToApi, toPiastres } from "../shared/money.js";
import { DEFAULT_SERVER, readAnswer, send } from "../shared/server.js";
import { endSession, getToken, walletLocked } from "./session.js";

const SESSION_ENDED = "Your session ended. Please log in again.";

async function request(method, path, body, { useToken = true } = {}) {
  const token = useToken ? getToken() : null;
  const response = await send(DEFAULT_SERVER, path, { method, body, token });
  // A late answer for an old login must not touch the new one.
  const isCurrent = Boolean(token) && token === getToken();
  if (token && response.status === 401) {
    if (isCurrent) endSession(SESSION_ENDED);
    throw new Error(SESSION_ENDED);
  }
  // Staff may have paused the account a moment ago, so ask for the wallet again.
  if (isCurrent && response.status === 403) walletLocked();
  return readAnswer(response);
}

const get = (path) => request("GET", path);
const post = (path, body) => request("POST", path, body);
const postWithoutToken = (path, body) => request("POST", path, body, { useToken: false });

// ---------- account ----------

export const register = (name, phone, pin) => postWithoutToken("register/", { name, phone, pin });
export const login = (phone, pin) => postWithoutToken("login/", { phone, pin });

// The older money URLs don't ask for a PIN, so we check it with the login URL before paying.
export const checkPin = login;

export const logout = () => post("logout/");
export const changePin = (oldPin, newPin) => post("me/pin/", { old_pin: oldPin, new_pin: newPin });
export const deleteAccount = (pin) => post("me/delete/", { pin });

// ---------- balance and history ----------

// Django sends money as text ("350.00") and people as ids. Make both easy to use on screen.
// Names that end in P hold piastres.
function readTransaction(row, people, myId) {
  const isReceived = row.receiver === myId;
  return {
    id: row.id,
    ref: row.ref_id,
    kind: row.kind,
    amountP: toPiastres(row.amount),
    feeP: toPiastres(row.fee),
    details: row.details || "",
    time: new Date(row.time),
    isReceived,
    person: people.find((p) => p.id === (isReceived ? row.customer : row.receiver)),
  };
}

// Newest first. Django gives at most 100 rows a page, so ask until the last page.
async function getAllTransactions(myId) {
  const url = "transactions/?include[]=customer.*&include[]=receiver.*&sort[]=-time&per_page=100";
  const list = [];
  let page = 1;
  let lastPage = 1;
  while (page <= lastPage) {
    const data = await get(`${url}&page=${page}`);
    list.push(...data.transactions.map((row) => readTransaction(row, data.customers, myId)));
    lastPage = data.meta.total_pages;
    page += 1;
  }
  return list;
}

export async function getWallet() {
  const me = await get("me/");
  const user = { ...me, balanceP: toPiastres(me.balance), creditP: toPiastres(me.credit) };
  return { user, txns: await getAllTransactions(me.id) };
}

// ---------- money ----------

export function readDeposit(row) {
  return {
    id: row.id,
    amountP: toPiastres(row.amount),
    feeP: toPiastres(row.fee),
    netP: toPiastres(row.net_amount),
    status: row.status, // pending | approved | declined
    ref: row.ref_id,
    time: row.created_at,
  };
}

// 201 is the receipt. 202 is a request that waits for the bank.
export const cashIn = (amountP) => post("cash-in/", { amount: piastresToApi(amountP) });
export const getDeposits = async () => (await get("deposits/")).deposits.map(readDeposit);
export const cashOut = (amountP) => post("cash-out/", { amount: piastresToApi(amountP) });
export const sendMoney = (phone, amountP) =>
  post("send/", { receiver_phone: phone, amount: piastresToApi(amountP) });

export const atm = atmApi((method, path, body) => request(method, path, body, { useToken: false }));

// ---------- National ID ----------

export const getKyc = () => get("kyc/");
export const submitKyc = (form) => post("kyc/submissions/", form);

export async function getPhoto(path, signal) {
  const response = await send(DEFAULT_SERVER, path, { token: getToken(), signal });
  if (!response.ok) throw new Error("Couldn’t load the photo.");
  return response.blob();
}

// ---------- payments ----------

export const recharge = (amountP) => post("recharge/", { amount: piastresToApi(amountP) });

export const getInstitutions = async () => (await get("institutions/?per_page=100")).institutions;

export const payTuition = (institution, studentId, amountP) =>
  post("tuition/", { institution, student_id: studentId, amount: piastresToApi(amountP) });

export const getCompanies = async () => (await get("companies/?per_page=100")).companies;

// Electricity, water and gas use the customer's own phone, so Django needs no bill_id for them.
const billBody = (company, billId) =>
  company.uses_phone ? { company: company.id } : { company: company.id, bill_id: billId };

export async function checkBill(company, billId) {
  const bill = await post("check-bill/", billBody(company, billId));
  return { amountP: toPiastres(bill.amount), feeP: toPiastres(bill.fee) };
}

export const payBill = (company, billId) => post("pay-bill/", billBody(company, billId));

// ---------- 24-hour card ----------

function readCard(card) {
  if (!card) return null;
  return {
    id: card.id,
    status: card.status, // active | frozen | expired | ended
    limitP: toPiastres(card.limit),
    spentP: toPiastres(card.spent),
    leftP: toPiastres(card.left),
    last4: card.last4,
    expiry: card.expiry, // MM/YY
    expiresAt: new Date(card.expires_at),
    endedAt: card.ended_at ? new Date(card.ended_at) : null,
    returnedP: toPiastres(card.returned), // 0 while the card still works
    purchases: card.purchases.map((item) => ({
      id: item.id,
      shop: item.shop,
      amountP: toPiastres(item.amount),
      time: new Date(item.time),
    })),
  };
}

export const getCard = async () => readCard((await get("card/")).card);
export const createCard = async (limitP, pin) =>
  readCard((await post("card/", { limit: piastresToApi(limitP), pin })).card);

export const revealCard = (pin) => post("card/reveal/", { pin });
export const freezeCard = async () => readCard((await post("card/freeze/")).card);
export const unfreezeCard = async () => readCard((await post("card/unfreeze/")).card);
export const endCard = async () => readCard((await post("card/end/")).card);

// The test shop: pretends to be an online shop that charges the card.
export async function buyWithCard(number, expiry, cvv, shop, amountP) {
  const amount = piastresToApi(amountP);
  return readCard((await post("card/test-purchase/", { number, expiry, cvv, shop, amount })).card);
}

// ---------- people and friends ----------

export const lookupPerson = (phone) => post("people/lookup/", { phone });

// { friends, received, sent, blocked }, each a list of people.
export const getFriends = () => get("friends/");

export const addFriend = (phone) => post("friends/add/", { phone });
export const acceptFriend = (id) => post(`friends/${id}/accept/`);
export const declineFriend = (id) => post(`friends/${id}/decline/`);
export const cancelFriend = (id) => post(`friends/${id}/cancel/`);
export const removeFriend = (id) => post(`friends/${id}/remove/`);
export const blockPerson = (id) => post(`friends/${id}/block/`);
export const unblockPerson = (id) => post(`friends/${id}/unblock/`);

function readMoneyRequest(row) {
  return {
    id: row.id,
    person: row.person,
    isMine: row.is_mine,
    amountP: toPiastres(row.amount),
    note: row.note,
    status: row.status, // waiting | paid | declined | cancelled
    time: new Date(row.time),
  };
}

// Everything between me and one friend: payments and money requests.
export async function getFriend(id) {
  const data = await get(`friends/${id}/`);
  return {
    person: data.person,
    requests: data.requests.map(readMoneyRequest),
    payments: data.transactions.map((row) => ({
      ref: row.ref_id,
      amountP: toPiastres(row.amount),
      time: new Date(row.time),
      isReceived: row.is_received,
    })),
  };
}

// ---------- money requests ----------

export const getMoneyRequests = async () => (await get("money-requests/")).requests.map(readMoneyRequest);

export const askForMoney = (phone, amountP, note) =>
  post("money-requests/", { phone, amount: piastresToApi(amountP), note });

export const payMoneyRequest = (id, pin) => post(`money-requests/${id}/pay/`, { pin });
export const declineMoneyRequest = (id) => post(`money-requests/${id}/decline/`);
export const cancelMoneyRequest = (id) => post(`money-requests/${id}/cancel/`);
