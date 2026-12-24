// Every call from the customer site to the Django API (task-3) is in this file.

const SERVER =
  import.meta.env.VITE_API_URL || `${location.protocol}//${location.hostname}:8000`;

// ---------- the login token ----------

const TOKEN = "zc-token";
export const isLoggedIn = () => Boolean(sessionStorage.getItem(TOKEN));
export const clearSession = () => sessionStorage.removeItem(TOKEN);

// ---------- the one function that talks to Django ----------

// Django sends { detail: "..." } or { field: ["..."] }. Turn both into one line of text.
function errorText(data, status) {
  if (data.detail) return data.detail;
  return Object.values(data).flat().join(" ") || `Something went wrong (error ${status}).`;
}

async function request(method, path, body, { useToken = true } = {}) {
  const token = useToken && sessionStorage.getItem(TOKEN);
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Token ${token}`;

  let response;
  try {
    response = await fetch(`${SERVER}/api/${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
  } catch {
    const error = new Error("Can't reach the server. Is Django running?");
    error.noAnswer = true;
    throw error;
  }

  if (token && response.status === 401) {
    window.dispatchEvent(new Event("session-ended")); // App.jsx listens and shows the login page
    throw new Error("Your session ended. Please log in again.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorText(data, response.status));
  return data;
}

const get = (path) => request("GET", path);
const post = (path, body) => request("POST", path, body);
const postWithoutToken = (path, body) => request("POST", path, body, { useToken: false });

// ---------- account ----------

export const register = (name, phone, pin) => postWithoutToken("register/", { name, phone, pin });

export async function login(phone, pin) {
  const data = await postWithoutToken("login/", { phone, pin });
  sessionStorage.setItem(TOKEN, data.token);
}

// The money URLs don't ask for a PIN, so we check it with the login URL before paying.
export const checkPin = (phone, pin) => postWithoutToken("login/", { phone, pin });

export const logout = () => post("logout/");
export const changePin = (oldPin, newPin) => post("me/pin/", { old_pin: oldPin, new_pin: newPin });
export const deleteAccount = (pin) => post("me/delete/", { pin });

// ---------- balance and history ----------

// Django sends money as text ("350.00") and people as ids. Make both easy to use on screen.
function readTransaction(row, people, myId) {
  const isReceived = row.receiver === myId;
  return {
    id: row.id,
    ref: row.ref_id,
    kind: row.kind,
    amount: Number(row.amount),
    fee: Number(row.fee),
    details: row.details,
    time: new Date(row.time),
    isReceived,
    person: people.find((person) => person.id === (isReceived ? row.customer : row.receiver)),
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
  const user = { ...me, balance: Number(me.balance), credit: Number(me.credit) };
  return { user, txns: await getAllTransactions(me.id) };
}

// ---------- money ----------

const money = (amount) => amount.toFixed(2);

export const cashIn = (amount) => post("cash-in/", { amount: money(amount) });
export const cashOut = (amount) => post("cash-out/", { amount: money(amount) });
export const sendMoney = (phone, amount) =>
  post("send/", { receiver_phone: phone, amount: money(amount) });

// ---------- payments ----------

export const recharge = (amount) => post("recharge/", { amount: money(amount) });

export const getInstitutions = async () =>
  (await get("institutions/?per_page=100")).institutions;
export const payTuition = (institution, studentId, amount) =>
  post("tuition/", { institution, student_id: studentId, amount: money(amount) });

export const getCompanies = async () => (await get("companies/?per_page=100")).companies;

// Electricity, water and gas use the customer's own phone, so Django needs no bill_id for them.
const billBody = (company, billId) =>
  company.uses_phone ? { company: company.id } : { company: company.id, bill_id: billId };

export async function checkBill(company, billId) {
  const bill = await post("check-bill/", billBody(company, billId));
  return { amount: Number(bill.amount), fee: Number(bill.fee) }; // amount 0 = no bill
}
export const payBill = (company, billId) => post("pay-bill/", billBody(company, billId));
