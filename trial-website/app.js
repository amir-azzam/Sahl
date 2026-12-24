// Zilo-Cash trial website. Plain JavaScript, no build step.
// Pages are drawn from the hash, e.g. #/home, #/send, #/history?theme=day
"use strict";

const FEE_RATE = 0.01;
const D = window.DEMO;

const state = {
  loggedIn: sessionStorage.getItem("zc-auth") === "1",
  day: localStorage.getItem("zc-day") === "1",
  hidden: false,
  user: { ...D.user },
  txns: D.transactions.map((t) => ({ ...t, time: new Date(Date.now() - t.ago * 60000) })),
  historyFilter: "All",
  flow: {},       // values typed in the open flow
  overlay: null,  // { type: "confirm" | "receipt" | "institutions" | "logout" | "delete", ... }
};

// ---------- formatting ----------

const nf = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const egp = (v) => `${nf.format(v)} EGP`;
const fee = (v) => Math.round(v * FEE_RATE * 100) / 100;
const signed = (v, incoming) => (incoming ? "+" : "−") + egp(v);
const phoneFmt = (p) => (p && p.length === 11 ? `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}` : p || "");
const parseAmount = (s) => {
  const v = parseFloat(String(s || "").replace(/,/g, ""));
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function when(date) {
  const now = new Date();
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (sameDay(date, now)) return `Today, ${time}`;
  if (sameDay(date, yest)) return "Yesterday";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
const full = (date) =>
  `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;

// ---------- transaction display (same rules as the app) ----------

function txnInfo(t) {
  const received = t.kind === "Send money" && t.from;
  const incoming = t.kind === "Cash in" || !!received;
  const label = received ? "From" : "To";
  const after = (d) => (d || "").split(" to ").slice(1).join(" to ").split(" for ")[0];
  switch (t.kind) {
    case "Cash in": return { icon: "cashIn", title: "Cash in", incoming, label, other: "Your Zilo-Cash wallet" };
    case "Cash out": return { icon: "cashOut", title: "Cash out", incoming, label, other: "Cash" };
    case "Send money": {
      const p = D.people[received ? t.from : t.to];
      return { icon: received ? "receive" : "send", title: p ? p.name : "Money sent", sub: received ? "Received" : "Sent", incoming, label, other: p ? `${p.name} · ${phoneFmt(p.phone)}` : "" };
    }
    case "Bill": return { icon: "bill", title: t.details.split(" to ")[0], incoming, label, other: after(t.details) };
    case "Tuition": return { icon: "cap", title: "Tuition payment", incoming, label, other: after(t.details) };
    case "Mobile recharge": return { icon: "phone", title: "Mobile recharge", incoming, label, other: "Your mobile credit" };
    default: return { icon: "swap", title: t.kind, incoming, label, other: t.details || "" };
  }
}

// ---------- routing ----------

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query] = raw.split("?");
  return { path: path || (state.loggedIn ? "home" : "welcome"), params: new URLSearchParams(query || "") };
}
const go = (path) => { location.hash = "#/" + path; };

const AUTH_PAGES = ["welcome", "login", "register"];
const TAB_OF = { home: "home", history: "history", pay: "pay", profile: "profile", cashin: "home", cashout: "home", send: "home", bill: "pay", tuition: "pay", recharge: "pay", changepin: "profile" };

function render() {
  const { path, params } = parseHash();
  // Query switches, handy for demos and screenshots: ?theme=day, ?as=demo
  if (params.get("theme")) { state.day = params.get("theme") === "day"; }
  if (params.get("as") === "demo" && !state.loggedIn) login();
  document.body.classList.toggle("day", state.day);
  document.querySelector('meta[name="theme-color"]').content = state.day ? "#F2EFE7" : "#131312";

  if (!state.loggedIn && !AUTH_PAGES.includes(path)) return go("welcome");
  if (state.loggedIn && AUTH_PAGES.includes(path)) return go("home");

  const page = PAGES[path] || PAGES.home;
  const app = document.getElementById("app");
  app.innerHTML = AUTH_PAGES.includes(path) ? page(params) : appFrame(path, page(params));
  if (page.mount) page.mount(params);
  if (!params.get("sheet")) state.overlay = state.overlay && state.overlay.keep ? state.overlay : null;
  openFromParams(params);
  drawOverlay();
  window.scrollTo(0, 0);
}

function appFrame(path, inner) {
  const tab = TAB_OF[path] || "home";
  const inFlow = !["home", "history", "pay", "profile"].includes(path);
  const tabs = [["home", "home", "Home"], ["history", "history", "History"], ["pay", "bolt", "Pay"], ["profile", "user", "Profile"]];
  const initials = state.user.name.split(" ").map((w) => w[0]).join("").slice(0, 2);
  return `
  <div class="app-desktop">
    <nav class="sidebar" aria-label="Main">
      <div class="brand">${logoMark(34)} Zilo-Cash</div>
      ${tabs.map(([id, ic, label]) => `<button class="navbtn ${tab === id ? "on" : ""}" data-go="${id}" ${tab === id ? 'aria-current="page"' : ""}>${icon(ic)} ${label}</button>`).join("")}
      <div class="grow"></div>
      <button class="navbtn" data-act="theme">${icon(state.day ? "moon" : "sun")} ${state.day ? "Dark mode" : "Light mode"}</button>
      <div class="who"><div class="avatar">${initials}</div><div><b>${esc(state.user.name)}</b><span>${phoneFmt(state.user.phone)}</span></div></div>
    </nav>
    <div class="shell">${inner}</div>
  </div>
  ${inFlow ? "" : `<nav class="tabbar" aria-label="Main">${tabs.map(([id, ic, label]) => `<button class="${tab === id ? "on" : ""}" data-go="${id}" ${tab === id ? 'aria-current="page"' : ""}><span class="pillic">${icon(ic)}</span>${label}</button>`).join("")}</nav>`}`;
}

// ---------- shared pieces ----------

const initialsOf = (name) => name.split(" ").filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "Z";
const tabHeader = (title, deskTitle = title, avatar = true) => `<div class="tab-header">${logoMark(32)}<span class="grow"><span class="mobile-only">${title}</span><span class="desktop-only">${deskTitle}</span></span>${avatar ? `<button class="avatar-btn" data-go="profile" aria-label="Profile">${initialsOf(state.user.name)}</button>` : ""}</div>`;
const themeTile = () => `<button type="button" class="theme-tile" data-act="theme" aria-label="${state.day ? "Switch to dark mode" : "Switch to light mode"}">${icon(state.day ? "moon" : "sun")}</button>`;
const authTop = (title, to) => `${backBar(title, to, "mobile-only")}<div class="auth-top desktop-only"><span class="grow"></span>${themeTile()}</div>`;
const backBar = (title, to, cls = "") => `<div class="back-bar ${cls}"><button class="icon-btn" data-go="${to}" aria-label="Back">${icon("chevronLeft")}</button>${title}</div>`;
const eyebrow = (t) => `<p class="eyebrow">${t}</p>`;
const heading = (t, s) => `<div class="heading"><h1>${t}</h1>${s ? `<p>${s}</p>` : ""}</div>`;
const banner = (msg) => `<div class="banner">${icon("warning")}<span>${esc(msg)}</span></div>`;
const field = ({ id, label, value = "", placeholder = "", mode = "text", hint, error, max, disabled }) => `
  <div class="field ${error ? "error" : ""}">
    <label for="${id}">${label}</label>
    <input id="${id}" name="${id}" value="${esc(value)}" placeholder="${esc(placeholder)}" inputmode="${mode}" autocomplete="off" ${max ? `maxlength="${max}"` : ""} ${disabled ? "disabled" : ""}>
    ${error ? `<span class="err">${esc(error)}</span>` : hint ? `<span class="hint">${hint}</span>` : ""}
  </div>`;
const pinBoxes = (id, label) => `
  <div class="field">
    <span class="label" id="${id}-l">${label}</span>
    <div class="pin" data-pin="${id}">
      <input id="${id}" inputmode="numeric" maxlength="4" autocomplete="one-time-code" aria-labelledby="${id}-l">
      ${[0, 1, 2, 3].map(() => `<div class="box"></div>`).join("")}
    </div>
  </div>`;
const summary = (amount, rows = [], feeValue = fee(amount)) => `
  <div class="card pad14 summary">
    ${rows.map(([l, v]) => `<div class="line"><span class="l">${l}</span><span class="v">${esc(v)}</span></div>`).join("")}
    <div class="line"><span class="l">Amount</span><span class="v">${egp(amount)}</span></div>
    <div class="line"><span class="l">Fee 1%</span><span class="v">${egp(feeValue)}</span></div>
    <div class="line total"><span class="l">Total</span><span class="v">${egp(amount + feeValue)}</span></div>
  </div>`;

// What the row shows: money in = amount; money out = amount + fee (what left the wallet).
const rowAmount = (t, i) => (i.incoming ? t.amount : t.amount + t.fee);

function txnRows(list, extraDesktop = []) {
  if (!list.length) return `<div class="card empty">${icon("history")}<b>No transactions yet</b><span>Wallet transactions will appear here.</span></div>`;
  return `<div class="card tight txn-list">${list.concat(extraDesktop).map((t, n) => {
    const i = txnInfo(t);
    const more = n >= list.length ? " desktop-only" : "";
    const idx = state.txns.indexOf(t);
    return `<button class="txn${more}" data-receipt="${idx}" aria-label="${esc(i.title)}, ${when(t.time)}, ${signed(rowAmount(t, i), i.incoming)}">
      <span class="tile ${i.incoming ? "tile-in" : ""}">${icon(i.icon)}</span>
      <span class="txt"><span class="t">${esc(i.title)}</span><span class="s">${i.sub ? i.sub + " · " : ""}${when(t.time)}</span></span>
      <span class="amt ${i.incoming ? "in" : ""}">${signed(rowAmount(t, i), i.incoming)}</span>
    </button>`;
  }).join("")}</div>`;
}

// ---------- pages ----------

const PAGES = {};

PAGES.welcome = () => `
  <div class="auth">
    <aside class="auth-side">
      <div class="hero">${orbitLogo()}${eyebrow("Zilo-Cash / Egypt")}<h1>Your money, simple<br>and safe.</h1><p>Send, pay and manage your Egyptian pounds in one wallet.</p></div>
    </aside>
    <main class="auth-main shell">
      <div class="page">
        <div class="tab-header"><span class="grow"></span>${themeTile()}</div>
        <div class="spacer"></div>
        <div class="hero mobile-only">${orbitLogo()}${eyebrow("Zilo-Cash / Egypt")}<h1>Your money, simple<br>and safe.</h1><p>Send, pay and manage your Egyptian pounds in one wallet.</p></div>
        <div class="desktop-only">${eyebrow("Welcome")}${heading("Get started", "Log in or open a new wallet in a minute.")}</div>
        <div class="spacer"></div>
      </div>
      <div class="bottom">
        <button class="btn btn-primary" data-go="login">Login</button>
        <button class="btn btn-secondary" data-go="register">Create account</button>
      </div>
    </main>
  </div>`;

const authSide = () => `<aside class="auth-side"><div class="hero">${orbitLogo()}${eyebrow("Zilo-Cash / Egypt")}<h1>Your money, simple<br>and safe.</h1><p>Send, pay and manage your Egyptian pounds in one wallet.</p></div></aside>`;

PAGES.login = (p) => `
  <div class="auth">${authSide()}
    <main class="auth-main shell">
      <form class="page" id="loginForm" novalidate>
        ${authTop("Login", "welcome")}
        ${eyebrow("Secure access")}
        ${heading("Welcome back", "Enter your mobile number and PIN.")}
        ${field({ id: "phone", label: "Mobile number", placeholder: "010 1234 5678", mode: "numeric", max: 11, value: p.get("phone") || "" })}
        ${pinBoxes("pin", "4-digit PIN")}
        <button type="button" class="btn-demo" data-act="demo">${icon("bolt")} Fill in the demo account</button>
        <div id="loginErr"></div>
      </form>
      <div class="bottom"><button class="btn btn-primary" id="loginBtn" form="loginForm" disabled>Login</button>
        <p class="switch-auth">New to Zilo-Cash? <button type="button" class="link" data-go="register">Create account</button></p></div>
    </main>
  </div>`;
PAGES.login.mount = () => {
  const phone = $("#phone");
  const check = () => { $("#loginBtn").disabled = !(phone.value.length === 11 && pinValue("pin").length === 4); };
  phone.addEventListener("input", () => {
    phone.value = phone.value.replace(/\D/g, "").slice(0, 11);
    if (phone.value.length === 11) $("#pin").focus();
    check();
  });
  bindPin("pin", check);
  $("#loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (phone.value !== state.user.phone) return ($("#loginErr").innerHTML = banner("No account with this phone number."));
    if (pinValue("pin") !== state.user.pin) { resetPin("pin"); check(); return ($("#loginErr").innerHTML = banner("Wrong PIN.")); }
    login(); go("home");
  });
};

PAGES.register = () => `
  <div class="auth">${authSide()}
    <main class="auth-main shell">
      <form class="page" id="regForm" novalidate>
        ${authTop("Create account", "welcome")}
        ${eyebrow("Secure access")}
        ${heading("Set up your wallet", "Use your Egyptian mobile number.")}
        ${field({ id: "name", label: "Full name", placeholder: "Nour Ahmed" })}
        <div id="phoneWrap">${field({ id: "rphone", label: "Mobile number", placeholder: "010 1234 5678", mode: "numeric", max: 11, hint: "11 digits, starting with 01." })}</div>
        ${pinBoxes("p1", "4-digit PIN")}
        ${pinBoxes("p2", "Confirm PIN")}
        <div id="regErr"></div>
      </form>
      <div class="bottom"><button class="btn btn-primary" id="regBtn" form="regForm" disabled>Create account</button>
        <p class="switch-auth">Already have a wallet? <button type="button" class="link" data-go="login">Log in</button></p></div>
    </main>
  </div>`;
PAGES.register.mount = () => {
  const check = () => {
    const ph = $("#rphone").value;
    const ok = $("#name").value.trim() && ph.length === 11 && ph.startsWith("01") && pinValue("p1").length === 4 && pinValue("p1") === pinValue("p2");
    $("#regBtn").disabled = !ok;
    $("#regErr").innerHTML = pinValue("p2").length === 4 && pinValue("p1") !== pinValue("p2") ? banner("The two PINs don't match.") : "";
  };
  $("#name").addEventListener("input", check);
  $("#rphone").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 11); check(); });
  bindPin("p1", check); bindPin("p2", check);
  $("#regForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if ($("#rphone").value === state.user.phone) {
      $("#regErr").innerHTML = banner("An account with this phone already exists. Log in or use a different number.");
      return;
    }
    state.user = { ...state.user, name: $("#name").value.trim(), phone: $("#rphone").value, pin: pinValue("p1"), balance: 0, credit: 0 };
    state.txns = [];
    login(); go("home"); toast("Wallet created");
  });
};

const ACTIONS = [["Cash in", "cashIn", "cashin"], ["Cash out", "cashOut", "cashout"], ["Send money", "send", "send"], ["Pay bill", "bill", "bill"], ["Tuition", "cap", "tuition"], ["Recharge", "phone", "recharge"]];

PAGES.home = () => {
  const first = state.user.name.split(" ")[0];
  const h = state.hidden;
  return `
  <main class="page with-tabs">
    ${tabHeader("Zilo-Cash", "Home")}
    <div class="greet"><h1>Hi, ${esc(first)}</h1></div>
    <div class="dash">
      <div class="col">
        <section class="balance" aria-label="Balance">
          <div class="row"><span>Available balance</span><button data-act="hide" aria-label="${h ? "Show" : "Hide"} balance">${icon(h ? "eyeOff" : "eye")} ${h ? "Show" : "Hide"}</button></div>
          <div class="big">${h ? "•••••• EGP" : egp(state.user.balance)}</div>
          <div class="credit">${icon("phone")}<span>Mobile credit</span><b>${h ? "•••" : egp(state.user.credit)}</b></div>
        </section>
        <div class="actions">${ACTIONS.map(([t, ic, to]) => `<button class="action" data-go="${to}">${icon(ic)}<span>${t}</span></button>`).join("")}</div>
        ${monthCard()}
      </div>
      <div class="col">
        <div class="section-title" style="margin-top:0"><h2>Recent activity</h2><button class="link" data-go="history">See all ${icon("chevronRight")}</button></div>
        ${txnRows(state.txns.slice(0, 5), state.txns.slice(5, 8))}
      </div>
    </div>
  </main>`;
};

// Desktop-only card: money in and out over the last 30 days.
function monthCard() {
  const recent = state.txns.filter((t) => Date.now() - t.time < 30 * 864e5);
  const inSum = recent.filter((t) => txnInfo(t).incoming).reduce((a, t) => a + t.amount, 0);
  const outSum = recent.filter((t) => !txnInfo(t).incoming).reduce((a, t) => a + t.amount + t.fee, 0);
  return `<section class="card month desktop-only" aria-label="Last 30 days">
    <div class="month-head"><h2>Last 30 days</h2><span class="s">${recent.length} transactions</span></div>
    <div class="month-row">
      <div><span class="s">Money in</span><b class="in">+${egp(inSum)}</b></div>
      <div><span class="s">Money out</span><b>−${egp(outSum)}</b></div>
      <div><span class="s">Fees paid</span><b>${egp(recent.filter((t) => !txnInfo(t).incoming).reduce((a, t) => a + t.fee, 0))}</b></div>
    </div></section>`;
}

PAGES.history = () => {
  const filters = ["All", "Money in", "Money out", "Bills"];
  const f = state.historyFilter;
  const list = state.txns.filter((t) =>
    f === "Money in" ? txnInfo(t).incoming : f === "Money out" ? !txnInfo(t).incoming : f === "Bills" ? ["Bill", "Tuition", "Mobile recharge"].includes(t.kind) : true);
  return `
  <main class="page with-tabs">
    ${tabHeader("History")}
    ${eyebrow("Wallet activity")}
    ${heading("Your transactions", "All amounts are in Egyptian pounds.")}
    <div class="segments" role="tablist">${filters.map((x) => `<button class="chip ${x === f ? "on" : ""}" role="tab" aria-selected="${x === f}" data-filter="${x}">${x}</button>`).join("")}</div>
    ${txnRows(list)}
  </main>`;
};

PAGES.pay = () => `
  <main class="page with-tabs narrow">
    ${tabHeader("Pay")}
    ${eyebrow("Wallet services")}
    ${heading("What are you paying for?", "Choose a service to get started.")}
    <div class="card pad14" style="padding:12px;display:flex;flex-direction:column;gap:6px">
      ${navRow("send", "Send money", "To any Zilo-Cash wallet", "send")}
      ${navRow("bill", "Pay bill", "Utilities and internet", "bill")}
      ${navRow("cap", "Tuition", "Schools and colleges", "tuition")}
      ${navRow("phone", "Mobile recharge", "Top up your mobile credit", "recharge")}
    </div>
    <div class="note">${icon("shield")}<span>Every payment costs a <b>1% fee</b>, shown before you confirm. Mobile recharge gives <b>70%</b> of the amount as credit.</span></div>
    <div class="section-title"><h2>Recent payments</h2></div>
    ${txnRows(state.txns.filter((t) => ["Bill", "Tuition", "Mobile recharge"].includes(t.kind)).slice(0, 4))}
  </main>`;
const navRow = (ic, t, s, to, act) => `<button class="nav-row" ${act ? `data-act="${act}"` : `data-go="${to}"`}><span class="tile">${icon(ic)}</span><span class="txt"><span class="t">${t}</span>${s ? `<span class="s">${s}</span>` : ""}</span>${icon("chevronRight", "chev")}</button>`;

PAGES.profile = () => {
  const initials = state.user.name.split(" ").map((w) => w[0]).join("").slice(0, 2);
  return `
  <main class="page with-tabs narrow">
    ${tabHeader("Profile", "Profile", false)}
    <div class="card profile-card"><div class="avatar">${initials}</div><div><b>${esc(state.user.name)}</b><span>${phoneFmt(state.user.phone)}</span></div></div>
    <div class="card pad14 summary">
      <div class="line"><span class="l">Wallet balance</span><span class="v">${egp(state.user.balance)}</span></div>
      <div class="line"><span class="l">Mobile credit</span><span class="v">${egp(state.user.credit)}</span></div>
      <div class="line"><span class="l">Transactions</span><span class="v">${state.txns.length}</span></div>
    </div>
    <div class="card" style="padding:12px;display:flex;flex-direction:column;gap:6px">
      <button class="nav-row" data-act="theme" role="switch" aria-checked="${!state.day}"><span class="tile">${icon("moon")}</span><span class="txt"><span class="t">Dark mode</span><span class="s">${state.day ? "Off" : "On"}</span></span><span class="switch ${state.day ? "" : "on"}" aria-hidden="true"><i></i></span></button>
      ${navRow("key", "Change PIN", "Keep your wallet safe", "changepin")}
      <button class="nav-row" data-act="logout"><span class="tile">${icon("logout")}</span><span class="txt"><span class="t">Log out</span></span></button>
    </div>
    <button class="text-danger" data-act="delete">${icon("trash")} Delete account</button>
  </main>`;
};

// ----- payment flows -----

function flowPage({ title, back, eb, sub, body, button = "Continue" }) {
  return `
  <main class="page narrow">
    ${backBar(title, back)}
    ${eyebrow(eb)}
    ${heading(title, sub)}
    ${body}
  </main>
  <div class="bottom"><button class="btn btn-primary" id="go" disabled>${button}</button></div>`;
}

function amountBlock(chips, extra = "") {
  return `${field({ id: "amount", label: "Amount (EGP)", placeholder: "0.00", mode: "decimal" })}
    ${chips ? `<div class="chips">${chips.map((c) => `<button type="button" class="chip" data-chip="${c}" aria-label="${c} EGP">${c}</button>`).join("")}</div>` : ""}
    <div id="sum"></div>${extra}`;
}

function bindAmount({ checkBalance = true, rows = () => [], valid = () => true, onGo }) {
  const input = $("#amount");
  const update = () => {
    const a = parseAmount(input.value);
    document.querySelectorAll("[data-chip]").forEach((c) => c.classList.toggle("on", a === Number(c.dataset.chip)));
    let html = "";
    let ok = a !== null && valid();
    if (a !== null) {
      html = summary(a, rows());
      if (checkBalance && a + fee(a) > state.user.balance) { html += banner(`That's more than your balance (${egp(state.user.balance)}).`); ok = false; }
    }
    $("#sum").innerHTML = html;
    $("#go").disabled = !ok;
  };
  input.addEventListener("input", update);
  document.querySelectorAll("[data-chip]").forEach((c) => c.addEventListener("click", () => { input.value = `${c.dataset.chip}.00`; update(); }));
  $("#go").addEventListener("click", () => onGo(parseAmount(input.value)));
  update();
  return update;
}

function cashPage(kind) {
  const isIn = kind === "in";
  const page = () => flowPage({
    title: isIn ? "Cash in" : "Cash out", back: "home", eb: "Wallet services&nbsp;&nbsp;/&nbsp;&nbsp;EGP",
    sub: isIn ? "Add money to your wallet at any Zilo-Cash agent." : "Take cash from your wallet at any agent.",
    body: amountBlock([100, 200, 500]),
  });
  page.mount = () => bindAmount({
    checkBalance: !isIn,
    onGo: (a) => confirmPay({ title: isIn ? "Confirm cash in" : "Confirm cash out", to: isIn ? "Your Zilo-Cash wallet" : "Cash", amount: a, kind: isIn ? "Cash in" : "Cash out" }),
  });
  return page;
}
PAGES.cashin = cashPage("in");
PAGES.cashout = cashPage("out");

PAGES.send = () => flowPage({
  title: "Send money", back: "home", eb: "Wallet services&nbsp;&nbsp;/&nbsp;&nbsp;EGP", sub: "Send to any Zilo-Cash wallet by phone number.",
  body: `${field({ id: "to", label: "Receiver's mobile number", placeholder: "011 9876 5432", mode: "numeric", max: 11 })}<div id="toName"></div>${amountBlock([100, 200, 500])}`,
});
PAGES.send.mount = (params) => {
  const to = $("#to");
  if (params && params.get("sheet") === "confirm") { to.value = "01198765432"; $("#amount").value = "500.00"; }
  const who = () => Object.values(D.people).find((p) => p.phone === to.value);
  const update = bindAmount({
    rows: () => [["To", who() ? `${who().name} · ${phoneFmt(to.value)}` : phoneFmt(to.value)]],
    valid: () => to.value.length === 11 && to.value !== state.user.phone && !!who(),
    onGo: (a) => confirmPay({ title: "Confirm transfer", to: `${who().name} · ${phoneFmt(to.value)}`, amount: a, kind: "Send money", extra: { to: who().id } }),
  });
  to.addEventListener("input", () => {
    to.value = to.value.replace(/\D/g, "").slice(0, 11);
    let msg = "";
    if (to.value.length === 11) {
      if (to.value === state.user.phone) msg = banner("You cannot send money to yourself.");
      else if (!who()) msg = banner("No account with this phone number.");
      else msg = `<span class="badge">${icon("check")}&nbsp;${esc(who().name)}</span>`;
    }
    $("#toName").innerHTML = msg;
    update();
  });
  to.dispatchEvent(new Event("input"));
};

PAGES.recharge = () => flowPage({
  title: "Mobile recharge", back: "pay", eb: "Wallet services&nbsp;&nbsp;/&nbsp;&nbsp;EGP", sub: "Top up your own line from your wallet.",
  body: `${field({ id: "line", label: "Mobile number", value: phoneFmt(state.user.phone), disabled: true, hint: "Recharge works for your own number." })}${amountBlock([50, 100, 200])}`,
});
PAGES.recharge.mount = () => bindAmount({
  rows: () => { const a = parseAmount($("#amount").value) || 0; return [["Credit you get (70%)", egp(Math.round(a * 70) / 100)]]; },
  onGo: (a) => confirmPay({ title: "Confirm recharge", to: "Your mobile credit", amount: a, kind: "Mobile recharge" }),
});

PAGES.tuition = () => {
  const kind = state.flow.instKind || "college";
  const inst = D.institutions.find((i) => i.id === state.flow.inst && i.kind === kind);
  return flowPage({
    title: "Tuition", back: "pay", eb: "Wallet services&nbsp;&nbsp;/&nbsp;&nbsp;Education", sub: "Pay school or college fees from your wallet.",
    body: `<div class="segments">${[["school", "Schools"], ["college", "Colleges"]].map(([k, l]) => `<button type="button" class="chip ${k === kind ? "on" : ""}" data-instkind="${k}">${l}</button>`).join("")}</div>
      <div class="field"><span class="label">${kind === "school" ? "School" : "College"}</span>
        <button type="button" class="card nav-row" data-act="institutions" style="padding:8px 12px">${icon("cap")}<span class="txt"><span class="t">${inst ? esc(inst.name) : "Choose…"}</span></span>${icon("chevronRight", "chev")}</button></div>
      ${field({ id: "student", label: "Student ID", placeholder: "20231187", mode: "numeric" })}
      ${amountBlock(null)}`,
  });
};
PAGES.tuition.mount = () => {
  const inst = () => D.institutions.find((i) => i.id === state.flow.inst && i.kind === (state.flow.instKind || "college"));
  const update = bindAmount({
    rows: () => [["To", inst() ? inst().name : "—"], ["Student ID", $("#student").value || "—"]],
    valid: () => !!inst() && /^\d+$/.test($("#student").value),
    onGo: (a) => confirmPay({ title: "Confirm tuition", to: inst().name, amount: a, kind: "Tuition", extra: { details: `Tuition to ${inst().name} for student ${$("#student").value}` } }),
  });
  $("#student").addEventListener("input", update);
};

const CAT_ICON = { Electricity: "bolt", Water: "drop", Gas: "flame", Internet: "wifi", Mobile: "phone" };
PAGES.bill = (p) => {
  const step = state.flow.billStep || 1;
  const co = D.companies.find((c) => c.id === state.flow.company);
  const steps = `<div class="steps" aria-label="Step ${step} of 3">${[1, 2, 3].map((n) => `<i class="${n <= step ? "on" : ""}"></i>`).join("")}</div>`;
  if (step === 1) {
    return `<main class="page narrow">${backBar("Pay bill", "pay")}${steps}${eyebrow("Step 1 of 3")}${heading("Choose a biller", "Utilities and internet.")}
      <div class="card" style="padding:12px"><div class="biller-grid">${D.companies.map((c) => `<button class="nav-row" data-company="${c.id}"><span class="tile">${icon(CAT_ICON[c.category])}</span><span class="txt"><span class="t">${c.name}</span><span class="s">${c.category}</span></span>${icon("chevronRight", "chev")}</button>`).join("")}</div></div></main>`;
  }
  if (step === 2) {
    return `<main class="page narrow">${backBar("Pay bill", "bill")}${steps}${eyebrow("Step 2 of 3")}${heading(co.name, co.usesPhone ? "We look up the bill linked to your wallet number." : `Enter your ${co.idLabel.toLowerCase()}.`)}
      ${co.usesPhone ? field({ id: "billid", label: "Wallet number", value: phoneFmt(state.user.phone), disabled: true }) : field({ id: "billid", label: co.idLabel, placeholder: "22841197", mode: "numeric" })}
      <div id="billErr"></div></main>
      <div class="bottom"><button class="btn btn-primary" id="check" ${co.usesPhone ? "" : "disabled"}>${icon("search")} Find bill</button></div>`;
  }
  const paid = co.due <= 0;
  return `<main class="page narrow">${backBar("Pay bill", "bill")}${steps}${eyebrow("Step 3 of 3")}${heading(paid ? "Already paid" : "Bill found", paid ? "There is no bill to pay." : co.name)}
    ${paid ? `<div class="card empty">${icon("check")}<b>You're all set</b><span>${co.name} has no open bill for this account.</span></div>` : summary(co.due, [["Biller", co.name], ["Account", state.flow.billRef]])}
    </main><div class="bottom">${paid ? `<button class="btn btn-secondary" data-billreset>Back to billers</button>` : `<button class="btn btn-primary" id="paybill">Pay ${egp(co.due + fee(co.due))}</button>`}</div>`;
};
PAGES.bill.mount = () => {
  const step = state.flow.billStep || 1;
  const co = D.companies.find((c) => c.id === state.flow.company);
  if (step === 2) {
    const inp = $("#billid");
    if (!co.usesPhone) inp.addEventListener("input", () => { inp.value = inp.value.replace(/\D/g, ""); $("#check").disabled = !inp.value; });
    $("#check").addEventListener("click", () => {
      state.flow.billRef = co.usesPhone ? phoneFmt(state.user.phone) : inp.value;
      state.flow.billStep = 3; render();
    });
  }
  if (step === 3 && co.due > 0) {
    $("#paybill").addEventListener("click", () => confirmPay({ title: "Confirm bill payment", to: co.name, amount: co.due, kind: "Bill", extra: { details: `${co.category} bill to ${co.name} for ${state.flow.billRef}` }, onDone: () => { co.due = 0; } }));
  }
};

PAGES.changepin = () => `
  <main class="page narrow">${backBar("Change PIN", "profile")}${eyebrow("Security")}${heading("Change your PIN", "Use 4 digits you don't use anywhere else.")}
    ${pinBoxes("c0", "Current PIN")}${pinBoxes("c1", "New PIN")}${pinBoxes("c2", "Confirm new PIN")}<div id="pinErr"></div></main>
  <div class="bottom"><button class="btn btn-primary" id="savepin" disabled>Save new PIN</button></div>`;
PAGES.changepin.mount = () => {
  const check = () => {
    const [a, b, c] = ["c0", "c1", "c2"].map(pinValue);
    $("#savepin").disabled = !(a.length === 4 && b.length === 4 && b === c);
    $("#pinErr").innerHTML = c.length === 4 && b !== c ? banner("The two PINs don't match.") : "";
  };
  ["c0", "c1", "c2"].forEach((id) => bindPin(id, check));
  $("#savepin").addEventListener("click", () => {
    if (pinValue("c0") !== state.user.pin) { $("#pinErr").innerHTML = banner("Wrong PIN."); resetPin("c0"); return check(); }
    state.user.pin = pinValue("c1"); toast("PIN changed"); go("profile");
  });
};

// ----- outcome -----

PAGES.done = () => {
  const o = state.outcome;
  if (!o) return PAGES.home();
  if (o.ok) {
    return `<main class="page narrow">${backBar("Payment status", "home")}<div class="spacer"></div>
      <div class="card pad20 stack outcome">${icon("check", "outcome-icon ok")}<span class="badge">Payment complete</span><h2>Payment successful</h2>
      <p class="muted">To ${esc(o.to)}</p><div class="amount">${egp(o.amount)}</div><span class="ref">Reference&nbsp;&nbsp;${o.ref}</span></div><div class="spacer"></div></main>
      <div class="bottom"><button class="btn btn-primary" data-go="home">Done</button><button class="btn btn-secondary" data-act="share">${icon("share")} Share receipt</button></div>`;
  }
  return `<main class="page narrow">${backBar("Failure", "home")}<div class="spacer"></div>
    <div class="card pad20 stack outcome">${icon("warning", "outcome-icon bad")}<span class="badge danger">Payment failed</span><h2>Not enough balance</h2>
    <p class="muted">Add money to your wallet, then try the payment again.</p></div><div class="spacer"></div></main>
    <div class="bottom"><button class="btn btn-primary" data-go="cashin">Cash in</button></div>`;
};

// ---------- overlays (bottom sheets / dialogs) ----------

function confirmPay(req) { state.overlay = { type: "confirm", req }; drawOverlay(); }

function openFromParams(params) {
  // Screenshot/demo helpers: ?sheet=confirm, ?sheet=receipt&i=0, ?outcome=fail
  const sheet = params.get("sheet");
  if (sheet === "confirm") state.overlay = { type: "confirm", req: { title: "Confirm transfer", to: "Omar Hassan · 011 9876 5432", amount: 500, kind: "Send money", extra: { to: 2 } } };
  if (sheet === "receipt") state.overlay = { type: "receipt", i: Number(params.get("i") || 0) };
}

function drawOverlay() {
  const host = $("#overlay");
  const o = state.overlay;
  if (!o) { host.innerHTML = ""; return; }
  let inner = "";
  if (o.type === "confirm") {
    inner = `${sheetHead(o.req.title)}${summary(o.req.amount, [["To", o.req.to]])}${pinBoxes("cpin", "Enter your 4-digit PIN")}<div id="cErr"></div>
      <button class="btn btn-primary" id="cgo" disabled>${icon("lock")} Confirm payment</button>`;
  } else if (o.type === "receipt") {
    const t = state.txns[o.i];
    const i = txnInfo(t);
    const paidFee = i.incoming && t.kind === "Send money" ? 0 : t.fee;
    inner = `${sheetHead("Transaction receipt")}<span class="badge">Completed</span>
      <div><div style="font-size:18px;font-weight:700">${esc(i.title)}</div><div style="font-size:14px;color:var(--text-soft);margin-top:4px">${full(t.time)}</div></div>
      <div class="card pad14 summary"><div class="line"><span class="l">${i.label}</span><span class="v">${esc(i.other)}</span></div>
        <div class="line"><span class="l">Amount</span><span class="v">${egp(t.amount)}</span></div>
        <div class="line"><span class="l">Fee 1%</span><span class="v">${egp(paidFee)}</span></div>
        <div class="line total"><span class="l">Total</span><span class="v">${egp(t.amount + paidFee)}</span></div>
        <div class="line"><span class="l">Reference</span><span class="v">${t.ref}</span></div></div>
      <button class="btn btn-primary" data-act="share">${icon("share")} Share receipt</button>`;
  } else if (o.type === "institutions") {
    const kind = state.flow.instKind || "college";
    inner = `${sheetHead(kind === "school" ? "Choose a school" : "Choose a college")}<div class="picker">${D.institutions.filter((i) => i.kind === kind).map((i) => `<button class="nav-row" data-inst="${i.id}"><span class="tile">${icon("cap")}</span><span class="txt"><span class="t">${i.name}</span></span></button>`).join("")}</div>`;
  } else if (o.type === "logout") {
    inner = `${sheetHead("Log out?")}<p style="margin:0;color:var(--text-soft)">You'll need your phone number and PIN to log back in.</p>
      <button class="btn btn-danger" data-act="logoutYes">${icon("logout")} Log out</button><button class="btn btn-secondary" data-act="close">Cancel</button>`;
  } else if (o.type === "delete") {
    inner = `${sheetHead("Delete account")}<p style="margin:0;color:var(--text-soft)">This closes your wallet. Enter your PIN to confirm.</p>${pinBoxes("dpin", "4-digit PIN")}<div id="dErr"></div>
      <button class="btn btn-danger" id="dgo" disabled>${icon("trash")} Delete my account</button>`;
  }
  host.innerHTML = `<div class="scrim ${state.loggedIn ? "in-app" : ""}" data-scrim><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${inner}</div></div>`;

  if (o.type === "confirm") {
    bindPin("cpin", () => { $("#cgo").disabled = pinValue("cpin").length !== 4; });
    $("#cgo").addEventListener("click", () => {
      if (pinValue("cpin") !== state.user.pin) { $("#cErr").innerHTML = banner("Wrong PIN."); resetPin("cpin"); $("#cgo").disabled = true; return; }
      perform(o.req);
    });
    setTimeout(() => $("#cpin") && $("#cpin").focus({ preventScroll: true }), 50);
  }
  if (o.type === "delete") {
    bindPin("dpin", () => { $("#dgo").disabled = pinValue("dpin").length !== 4; });
    $("#dgo").addEventListener("click", () => {
      if (pinValue("dpin") !== state.user.pin) { $("#dErr").innerHTML = banner("Wrong PIN."); resetPin("dpin"); return; }
      state.overlay = null; logout(); toast("Account deleted");
    });
  }
}
const sheetHead = (t) => `<div class="sheet-head"><h2>${t}</h2><button class="icon-btn" data-act="close" aria-label="Close">${icon("close")}</button></div>`;

function perform(req) {
  const f = fee(req.amount);
  const u = state.user;
  if (req.kind === "Cash in") { u.balance += req.amount - f; }
  else {
    if (req.amount + f > u.balance) { state.overlay = null; state.outcome = { ok: false }; drawOverlay(); return go("done"); }
    u.balance -= req.amount + f;
    if (req.kind === "Mobile recharge") u.credit += Math.round(req.amount * 70) / 100;
  }
  u.balance = Math.round(u.balance * 100) / 100;
  const ref = "ZC-" + Math.floor(48300 + Math.random() * 600);
  state.txns.unshift({ kind: req.kind, amount: req.amount, fee: f, time: new Date(), ref, ...(req.extra || {}) });
  if (req.onDone) req.onDone();
  state.overlay = null;
  state.outcome = { ok: true, to: req.to, amount: req.amount, ref };
  state.flow = {};
  drawOverlay();
  go("done");
}

// ---------- PIN boxes ----------

function bindPin(id, onChange) {
  const input = $("#" + id);
  const wrap = input.parentElement;
  const draw = () => {
    const v = input.value;
    const focused = document.activeElement === input;
    wrap.querySelectorAll(".box").forEach((b, i) => {
      b.textContent = i < v.length ? "•" : "";
      b.classList.toggle("filled", i < v.length);
      b.classList.toggle("active", focused && v.length < 4 && i === v.length);
    });
  };
  input.addEventListener("input", () => {
    input.value = input.value.replace(/\D/g, "").slice(0, 4);
    draw(); onChange && onChange();
    if (input.value.length === 4) input.blur();
  });
  input.addEventListener("focus", draw);
  input.addEventListener("blur", draw);
  input._draw = draw;
}
const pinValue = (id) => ($("#" + id) ? $("#" + id).value : "");
function resetPin(id) { const i = $("#" + id); i.value = ""; i._draw && i._draw(); }

// ---------- session ----------

function login() { state.loggedIn = true; sessionStorage.setItem("zc-auth", "1"); }
function logout() { state.loggedIn = false; sessionStorage.removeItem("zc-auth"); go("welcome"); }

// ---------- events ----------

const $ = (s) => document.querySelector(s);

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-go],[data-act],[data-receipt],[data-filter],[data-company],[data-instkind],[data-inst],[data-billreset],[data-scrim]");
  if (!el) return;
  if (el.hasAttribute("data-scrim")) { if (e.target === el) { state.overlay = null; drawOverlay(); } return; }
  if (el.dataset.go) {
    const to = el.dataset.go;
    if (["bill", "tuition", "send", "cashin", "cashout", "recharge"].includes(to) && el.closest(".back-bar") == null) state.flow = {};
    if (to === "bill" && el.closest(".back-bar") && (state.flow.billStep || 1) > 1) { state.flow.billStep -= 1; return render(); }
    if (location.hash === "#/" + to) render(); else go(to);
    return;
  }
  if (el.dataset.receipt) { state.overlay = { type: "receipt", i: Number(el.dataset.receipt) }; return drawOverlay(); }
  if (el.dataset.filter) { state.historyFilter = el.dataset.filter; return render(); }
  if (el.dataset.company) { state.flow = { company: Number(el.dataset.company), billStep: 2 }; return render(); }
  if (el.hasAttribute("data-billreset")) { state.flow = {}; return render(); }
  if (el.dataset.instkind) { state.flow.instKind = el.dataset.instkind; state.flow.inst = null; return render(); }
  if (el.dataset.inst) { state.flow.inst = Number(el.dataset.inst); state.overlay = null; return render(); }
  switch (el.dataset.act) {
    case "theme": state.day = !state.day; localStorage.setItem("zc-day", state.day ? "1" : "0"); return render();
    case "hide": state.hidden = !state.hidden; return render();
    case "close": state.overlay = null; return drawOverlay();
    case "institutions": state.overlay = { type: "institutions" }; return drawOverlay();
    case "logout": state.overlay = { type: "logout" }; return drawOverlay();
    case "logoutYes": state.overlay = null; drawOverlay(); return logout();
    case "delete": state.overlay = { type: "delete" }; return drawOverlay();
    case "share": return toast("Receipt copied");
    case "demo": {
      const ph = $("#phone"), pin = $("#pin");
      ph.value = D.user.phone; pin.value = D.user.pin;
      pin.dispatchEvent(new Event("input")); ph.dispatchEvent(new Event("input"));
      return;
    }
  }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.overlay) { state.overlay = null; drawOverlay(); } });

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 1800);
  if (msg === "Receipt copied" && navigator.clipboard) navigator.clipboard.writeText("Zilo-Cash receipt").catch(() => {});
}

// ---------- stars ----------

function drawStars() {
  const c = $("#stars");
  const dpr = window.devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const count = Math.round((innerWidth * innerHeight) / 11000);
  for (let i = 0; i < count; i++) {
    const x = rnd() * innerWidth, y = rnd() * innerHeight * 0.8, r = 0.5 + rnd() * 0.9, a = 0.15 + rnd() * 0.35;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill();
  }
}

window.addEventListener("hashchange", render);
window.addEventListener("resize", drawStars);
drawStars();
render();
