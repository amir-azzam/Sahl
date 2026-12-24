// Zilo-Cash admin panel. Talks to the real Django API (task-3) with a staff token.
// Pages: #/dashboard, #/customers, #/transactions, #/bills, #/companies, #/institutions, #/settings
"use strict";

const DEFAULT_SERVER = `${location.protocol === "https:" ? "https:" : "http:"}//${location.hostname || "127.0.0.1"}:8000`;
const KINDS = ["Cash in", "Cash out", "Send money", "Bill", "Tuition", "Mobile recharge"];
const KIND_ICON = { "Cash in": "cashIn", "Cash out": "cashOut", "Send money": "send", Bill: "bill", Tuition: "cap", "Mobile recharge": "phone" };

const S = {
  server: localStorage.getItem("zc-admin-server") || DEFAULT_SERVER,
  token: sessionStorage.getItem("zc-admin-token"),
  user: sessionStorage.getItem("zc-admin-user") || "",
  stats: null,
  list: { page: 1, q: "", filter: "all" },
  companies: null,
};

// ---------- helpers ----------

const $ = (s) => document.querySelector(s);
const nf = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const egp = (v) => `${nf.format(Number(v || 0))} EGP`;
const int = (v) => new Intl.NumberFormat("en-US").format(v || 0);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const phoneFmt = (p) => (p && p.length === 11 ? `${p.slice(0, 3)} ${p.slice(3, 7)} ${p.slice(7)}` : p || "");
const when = (iso) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200);
}

// ---------- API ----------

async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(S.server.replace(/\/$/, "") + "/api/" + path, {
      method,
      headers: { "Content-Type": "application/json", ...(S.token ? { Authorization: "Token " + S.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(`Can't reach the server at ${S.server}. Is Django running?`);
  }
  if (res.status === 401 || (res.status === 403 && S.token && path.startsWith("staff/stats"))) {
    logout(true);
    throw new Error("Your session ended. Please log in again.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.detail || Object.entries(data).map(([k, v]) => `${k}: ${[].concat(v).join(" ")}`).join(" · ") || `Error ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

const qs = (o) => Object.entries(o).filter(([, v]) => v !== "" && v != null).map(([k, v]) => [].concat(v).map((x) => `${encodeURIComponent(k)}=${encodeURIComponent(x)}`).join("&")).join("&");

// ---------- shell ----------

const NAV = [
  ["dashboard", "home", "Dashboard"],
  ["customers", "user", "Customers"],
  ["transactions", "swap", "Transactions"],
  ["bills", "bill", "Bills"],
  ["companies", "bolt", "Companies"],
  ["institutions", "cap", "Schools & colleges"],
  ["settings", "key", "Settings"],
];

function route() { return (location.hash.replace(/^#\/?/, "").split("?")[0]) || "dashboard"; }

function render() {
  closePanel();
  if (!S.token) return renderLogin();
  const r = NAV.some(([id]) => id === route()) ? route() : "dashboard";
  S.list = { page: 1, q: "", filter: "all" };
  const unpaid = S.stats ? S.stats.unpaid_bills : null;
  $("#app").innerHTML = `
  <div class="layout">
    <nav class="side" aria-label="Admin">
      <div class="brand">${logoMark(34)}<div><b>Zilo-Cash</b><span>Admin</span></div></div>
      ${NAV.map(([id, ic, label]) => `<button class="nav ${id === r ? "on" : ""}" data-go="${id}" ${id === r ? 'aria-current="page"' : ""}>${icon(ic)} ${label}${id === "bills" && unpaid ? `<span class="count">${unpaid}</span>` : ""}</button>`).join("")}
      <div class="grow"></div>
      <div class="who"><div class="avatar">${esc(S.user.slice(0, 1).toUpperCase())}</div><div><b>${esc(S.user)}</b><span>Staff</span></div>
        <button class="icon-btn" data-act="logout" aria-label="Log out" style="margin-left:auto">${icon("logout")}</button></div>
    </nav>
    <main class="main" id="main"></main>
  </div>`;
  PAGES[r]();
}

const pageTop = (eyebrow, title, sub, actions = "") => `<div class="top"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="actions">${actions}</div></div>`;
const loadingRows = (n = 6) => `<div class="loading">${Array.from({ length: n }, () => `<div class="skeleton" style="margin:14px 0"></div>`).join("")}</div>`;
const errorBox = (e) => `<div class="error-box">${icon("warning")} ${esc(e.message)}</div>`;

// ---------- login ----------

function renderLogin() {
  $("#app").innerHTML = `
  <div class="login"><form class="card" id="loginForm">
    <div class="brand">${logoMark(40)}<div><b>Zilo-Cash</b><span>Admin</span></div></div>
    <div><h1>Admin login</h1><p>Use your Django staff account.</p></div>
    <div class="field"><label for="u">Username</label><input id="u" autocomplete="username" required></div>
    <div class="field"><label for="p">Password</label><div class="pw"><input id="p" type="password" autocomplete="current-password" required><button type="button" class="pw-eye" id="pwEye" aria-label="Show password" aria-pressed="false">${icon("eye")}</button></div></div>
    <div id="loginErr"></div>
    <button class="btn btn-primary wide" id="loginBtn">Log in</button>
    <details><summary>Server: ${esc(S.server)}</summary>
      <div class="field"><label for="srv">Server address</label><input id="srv" value="${esc(S.server)}"><span class="hint">Where Django runs, e.g. http://127.0.0.1:8000</span></div></details>
  </form></div>`;
  $("#pwEye").addEventListener("click", () => {
    const shown = $("#p").type === "text";
    $("#p").type = shown ? "password" : "text";
    $("#pwEye").innerHTML = icon(shown ? "eye" : "eyeOff");
    $("#pwEye").setAttribute("aria-label", shown ? "Show password" : "Hide password");
    $("#pwEye").setAttribute("aria-pressed", String(!shown));
  });
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const srv = $("#srv").value.trim();
    if (srv) { S.server = srv; localStorage.setItem("zc-admin-server", srv); }
    $("#loginBtn").disabled = true; $("#loginErr").innerHTML = "";
    try {
      const d = await api("staff/login/", { method: "POST", body: { username: $("#u").value.trim(), password: $("#p").value } });
      S.token = d.token; S.user = d.username;
      sessionStorage.setItem("zc-admin-token", d.token); sessionStorage.setItem("zc-admin-user", d.username);
      if (route() !== "dashboard") location.hash = "#/dashboard"; else render();
    } catch (err) {
      $("#loginErr").innerHTML = `<div class="err">${esc(err.message)}</div>`;
      $("#loginBtn").disabled = false;
    }
  });
  $("#u").focus();
}

async function logout(silent) {
  if (!silent && S.token) { try { await api("staff/logout/", { method: "POST" }); } catch { /* ignore */ } }
  S.token = null; S.stats = null;
  sessionStorage.removeItem("zc-admin-token");
  render();
}

// ---------- pages ----------

const PAGES = {};

PAGES.dashboard = async () => {
  const main = $("#main");
  main.innerHTML = pageTop("Overview", "Dashboard", "Live numbers from the Zilo-Cash database.", `<button class="btn btn-ghost" data-act="refresh">${icon("history")} Refresh</button>`) + loadingRows(8);
  try {
    const [st, recent] = await Promise.all([
      api("staff/stats/"),
      api("transactions/?" + qs({ "include[]": ["customer.*", "receiver.*"], "sort[]": "-time", per_page: 8 })),
    ]);
    S.stats = st;
    const nb = document.querySelector('[data-go="bills"]');
    if (nb && st.unpaid_bills && !nb.querySelector(".count")) nb.insertAdjacentHTML("beforeend", `<span class="count">${st.unpaid_bills}</span>`);
    const people = Object.fromEntries((recent.customers || []).map((c) => [c.id, c]));
    main.innerHTML = pageTop("Overview", "Dashboard", "Live numbers from the Zilo-Cash database.", `<button class="btn btn-ghost" data-act="refresh">${icon("history")} Refresh</button>`) + `
    <section class="kpis">
      ${kpi("user", "Customers", int(st.customers), `${int(st.active_customers)} active`)}
      ${kpi("lock", "Money in wallets", egp(st.total_balance), `+ ${egp(st.total_credit)} mobile credit`)}
      ${kpi("shield", "Zilo profit (fees)", egp(st.zilo_profit), `${int(st.transactions)} transactions in total`, true)}
      ${kpi("swap", "Today", `${int(st.today_transactions)} transactions`, `${egp(st.today_volume)} moved · ${egp(st.today_fees)} fees`)}
    </section>
    <section class="grid-2">
      <div class="card"><div class="card-head"><h2>Money moved, last 14 days</h2><span>EGP per day</span></div>${barChart(st.daily)}</div>
      <div class="card"><div class="card-head"><h2>Transactions by type</h2><span>all time</span></div>${kindBars(st.by_kind)}</div>
    </section>
    <section class="grid-2">
      <div class="card table-card"><div class="card-head" style="padding:18px 18px 0"><h2>Latest transactions</h2><button class="btn btn-ghost" data-go="transactions" style="min-height:34px">See all ${icon("chevronRight")}</button></div>
        ${txnTable(recent.transactions, people, true)}</div>
      <div class="card"><div class="card-head"><h2>Unpaid bills</h2><span>waiting for customers</span></div>
        <div class="kpi"><div class="val">${int(st.unpaid_bills)}</div><div class="sub">${egp(st.unpaid_bills_amount)} in total</div></div>
        <div style="margin-top:16px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-primary" data-act="newBill">${icon("bill")} Add a bill</button><button class="btn btn-ghost" data-go="bills">Manage bills</button></div></div>
    </section>`;
    bindTxnRows(recent.transactions, people);
  } catch (e) { main.innerHTML = pageTop("Overview", "Dashboard") + `<div class="card">${errorBox(e)}</div>`; }
};

function kpi(ic, label, value, sub, gold) {
  return `<div class="card kpi"><span class="lbl"><span class="tile">${icon(ic)}</span>${label}</span><span class="val ${gold ? "gold" : ""}">${value}</span><span class="sub">${sub}</span></div>`;
}

function barChart(daily) {
  const W = 640, H = 220, pad = { l: 56, r: 8, t: 10, b: 26 };
  const max = Math.max(1, ...daily.map((d) => Number(d.volume)));
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  const bw = (W - pad.l - pad.r) / daily.length;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  const grid = [0, 0.5, 1].map((f) => `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(top * f)}" y2="${y(top * f)}"/><text x="${pad.l - 8}" y="${y(top * f) + 4}" text-anchor="end">${int(top * f)}</text>`).join("");
  const bars = daily.map((d, i) => {
    const v = Number(d.volume), x = pad.l + i * bw + bw * 0.18, h = Math.max(v > 0 ? 2 : 0, H - pad.b - y(v));
    const label = new Date(d.date + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return `<rect class="bar" x="${x}" y="${H - pad.b - h}" width="${bw * 0.64}" height="${h}" rx="4"><title>${label}: ${egp(v)} · ${d.count} transactions</title></rect>` +
      (i % 2 === 0 || i === daily.length - 1 ? `<text x="${x + bw * 0.32}" y="${H - 8}" text-anchor="middle">${label}</text>` : "");
  }).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Money moved per day">${grid}${bars}</svg>`;
}

function kindBars(rows) {
  if (!rows.length) return `<div class="empty">No transactions yet.</div>`;
  const max = Math.max(...rows.map((r) => r.count));
  return `<div class="kinds">${rows.map((r) => `<div class="kind-row"><span>${esc(r.kind)}</span><span class="track"><span class="fill" style="width:${(r.count / max) * 100}%;display:block"></span></span><b>${int(r.count)}</b></div>`).join("")}</div>`;
}

// ----- customers -----

PAGES.customers = () => listPage({
  eyebrow: "People", title: "Customers", sub: "Everyone with a Zilo-Cash wallet.",
  searchPh: "Search name or phone", filters: [["all", "All"], ["true", "Active"], ["false", "Off"]],
  load: ({ page, q, filter }) => api("customers/?" + qs({
    page, per_page: 15, "sort[]": "name",
    ...(q ? (/^\d+$/.test(q) ? { "filter{phone.startswith}": q } : { "filter{name.icontains}": q }) : {}),
    ...(filter !== "all" ? { "filter{is_active}": filter } : {}),
  })),
  key: "customers",
  head: `<th>Customer</th><th class="hide-sm">Phone</th><th class="num">Balance</th><th class="num hide-sm">Credit</th><th>Status</th>`,
  row: (c) => `<td><div class="main-line">${esc(c.name)}</div></td><td class="hide-sm mono">${phoneFmt(c.phone)}</td><td class="num">${egp(c.balance)}</td><td class="num hide-sm">${egp(c.credit)}</td><td>${c.is_active ? `<span class="badge ok">Active</span>` : `<span class="badge off">Off</span>`}</td>`,
  open: openCustomer,
});

async function openCustomer(c) {
  openPanel(`<div class="drawer-head"><div><h2>${esc(c.name)}</h2><p class="mono">${phoneFmt(c.phone)}</p></div>${closeBtn()}</div>
    <div class="rows"><div class="row big"><span class="l">Balance</span><span class="v">${egp(c.balance)}</span></div>
      <div class="row"><span class="l">Mobile credit</span><span class="v">${egp(c.credit)}</span></div>
      <div class="row"><span class="l">Status</span><span class="v">${c.is_active ? `<span class="badge ok">Active</span>` : `<span class="badge off">Off</span>`}</span></div>
      <div class="row"><span class="l">Customer ID</span><span class="v">#${c.id}</span></div></div>
    <h3 style="margin:4px 0 0;font-size:15px">Recent transactions</h3><div id="ctx">${loadingRows(3)}</div>
    <div class="foot"><button class="btn ${c.is_active ? "btn-danger" : "btn-success"} wide" id="toggleActive">${icon(c.is_active ? "lock" : "check")} ${c.is_active ? "Turn account off" : "Turn account on"}</button>
    <p style="margin:0;color:var(--text-mute);font-size:13px">${c.is_active ? "The customer is logged out and can't use the app until you turn it back on." : "The customer can log in again with their PIN."}</p></div>`);
  $("#toggleActive").addEventListener("click", async () => {
    if (c.is_active && !confirm(`Turn off ${c.name}'s account?`)) return;
    try {
      const d = await api(`staff/customers/${c.id}/active/`, { method: "POST", body: { is_active: !c.is_active } });
      toast(d.detail); closePanel(); reloadList();
    } catch (e) { toast(e.message); }
  });
  try {
    const opts = { "include[]": ["customer.*", "receiver.*"], "sort[]": "-time", per_page: 10 };
    const [sent, got] = await Promise.all([api("transactions/?" + qs({ ...opts, "filter{customer}": c.id })), api("transactions/?" + qs({ ...opts, "filter{receiver}": c.id }))]);
    const rows = [...new Map([...sent.transactions, ...got.transactions].map((t) => [t.id, t])).values()].sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 10);
    const people = Object.fromEntries([...(sent.customers || []), ...(got.customers || [])].map((p) => [p.id, p]));
    $("#ctx").innerHTML = rows.length ? `<div class="mini-list">${rows.map((t) => {
      const incoming = t.kind === "Cash in" || t.receiver === c.id;
      return `<div class="mini"><div><div>${esc(t.kind === "Send money" ? (incoming ? "From " + (people[t.customer]?.name || "") : "To " + (people[t.receiver]?.name || "")) : t.kind)}</div><div class="s">${when(t.time)} · ${esc(t.ref_id)}</div></div><b class="${incoming ? "in" : ""}">${incoming ? "+" : "−"}${egp(t.amount)}</b></div>`;
    }).join("")}</div>` : `<div class="empty" style="padding:16px">No transactions yet.</div>`;
  } catch (e) { $("#ctx").innerHTML = errorBox(e); }
}

// ----- transactions -----

PAGES.transactions = () => listPage({
  eyebrow: "Money", title: "Transactions", sub: "Every money movement. Read-only: money only moves through the wallet.",
  searchPh: "Sender phone or reference", filters: [["all", "All"], ...KINDS.map((k) => [k, k])], filterAsSelect: true,
  load: ({ page, q, filter }) => api("transactions/?" + qs({
    page, per_page: 15, "sort[]": "-time", "include[]": ["customer.*", "receiver.*"],
    ...(q ? (/^\d+$/.test(q) ? { "filter{customer.phone.startswith}": q } : { "filter{ref_id.icontains}": q }) : {}),
    ...(filter !== "all" ? { "filter{kind}": filter } : {}),
  })),
  key: "transactions",
  custom: (data) => {
    const people = Object.fromEntries((data.customers || []).map((c) => [c.id, c]));
    return { html: txnTable(data.transactions, people), bind: () => bindTxnRows(data.transactions, people) };
  },
});

function txnTable(rows, people, compact) {
  if (!rows.length) return `<div class="empty">No transactions found.</div>`;
  return `<table><thead><tr><th>Type</th><th>Customer</th>${compact ? "" : `<th class="hide-sm">Reference</th><th class="hide-sm">Time</th>`}<th class="num">Amount</th>${compact ? "" : `<th class="num hide-sm">Fee</th>`}</tr></thead><tbody>
    ${rows.map((t, i) => `<tr data-txn="${i}"><td><span class="badge kind">${icon(KIND_ICON[t.kind] || "swap")} ${esc(t.kind)}</span></td>
      <td><div class="main-line">${esc(people[t.customer]?.name || "#" + t.customer)}</div><div class="sub-line">${t.receiver ? "to " + esc(people[t.receiver]?.name || "#" + t.receiver) : compact ? when(t.time) : esc(phoneFmt(people[t.customer]?.phone || ""))}</div></td>
      ${compact ? "" : `<td class="hide-sm mono">${esc(t.ref_id)}</td><td class="hide-sm">${when(t.time)}</td>`}
      <td class="num">${egp(t.amount)}</td>${compact ? "" : `<td class="num hide-sm">${egp(t.fee)}</td>`}</tr>`).join("")}</tbody></table>`;
}

function bindTxnRows(rows, people) {
  document.querySelectorAll("[data-txn]").forEach((tr) => tr.addEventListener("click", () => {
    const t = rows[Number(tr.dataset.txn)];
    const from = people[t.customer], to = people[t.receiver];
    openPanel(`<div class="drawer-head"><div><h2>${esc(t.kind)}</h2><p>${when(t.time)}</p></div>${closeBtn()}</div>
      <span class="badge ok" style="align-self:flex-start">Completed</span>
      <div class="rows"><div class="row"><span class="l">Reference</span><span class="v mono">${esc(t.ref_id)}</span></div>
        <div class="row"><span class="l">Customer</span><span class="v">${esc(from?.name || "#" + t.customer)}<br><span class="mono">${phoneFmt(from?.phone)}</span></span></div>
        ${to ? `<div class="row"><span class="l">Receiver</span><span class="v">${esc(to.name)}<br><span class="mono">${phoneFmt(to.phone)}</span></span></div>` : ""}
        <div class="row"><span class="l">Details</span><span class="v">${esc(t.details)}</span></div>
        <div class="row"><span class="l">Amount</span><span class="v">${egp(t.amount)}</span></div>
        <div class="row"><span class="l">Fee (Zilo profit)</span><span class="v">${egp(t.fee)}</span></div>
        <div class="row big"><span class="l">Total</span><span class="v">${egp(Number(t.amount) + Number(t.fee))}</span></div></div>
      <p style="margin:0;color:var(--text-mute);font-size:13px">Transactions are a money record, so they can't be edited or deleted.</p>`);
  }));
}

// ----- bills -----

async function companies() {
  if (!S.companies) S.companies = (await api("companies/?per_page=100&sort[]=name")).companies || [];
  return S.companies;
}

PAGES.bills = () => listPage({
  eyebrow: "Billing", title: "Bills", sub: "Bills customers can pay. Add one per company and bill ID.",
  searchPh: "Bill ID", filters: [["all", "All"], ["false", "Unpaid"], ["true", "Paid"]],
  actions: `<button class="btn btn-primary" data-act="newBill">${icon("bill")} Add bill</button>`,
  load: ({ page, q, filter }) => api("bills/?" + qs({
    page, per_page: 15, "include[]": "company.*", "sort[]": ["is_paid", "company.name"],
    ...(q ? { "filter{bill_id.icontains}": q } : {}), ...(filter !== "all" ? { "filter{is_paid}": filter } : {}),
  })),
  key: "bills",
  head: `<th>Company</th><th>Bill ID</th><th class="num">Amount</th><th>Status</th>`,
  row: (b, data) => {
    const co = (data.companies || []).find((c) => c.id === b.company) || {};
    return `<td><div class="main-line">${esc(co.name)}</div><div class="sub-line">${esc(co.category)}</div></td><td class="mono">${esc(b.bill_id)}</td><td class="num">${egp(b.amount)}</td><td>${b.is_paid ? `<span class="badge ok">Paid</span>` : `<span class="badge warn">Unpaid</span>`}</td>`;
  },
  open: (b) => billForm(b),
});

async function billForm(b) {
  let list;
  try { list = await companies(); } catch (e) { return toast(e.message); }
  const isNew = !b;
  openPanel(`<div class="drawer-head"><div><h2>${isNew ? "Add a bill" : "Edit bill"}</h2><p>${isNew ? "The customer finds it with the company's ID (or their phone)." : "Change the amount or mark it paid / unpaid."}</p></div>${closeBtn()}</div>
    <form id="f" class="drawer-form" style="display:flex;flex-direction:column;gap:14px">
      <div class="field"><label for="co">Company</label><select id="co" style="width:100%" ${isNew ? "" : "disabled"}>${list.map((c) => `<option value="${c.id}" ${b && b.company === c.id ? "selected" : ""}>${esc(c.name)} (${esc(c.category)})</option>`).join("")}</select></div>
      <div class="field"><label for="bid">Bill ID</label><input id="bid" value="${esc(b?.bill_id || "")}" inputmode="numeric" required ${isNew ? "" : "disabled"}><span class="hint" id="bidHint"></span></div>
      <div class="field"><label for="amt">Amount (EGP)</label><input id="amt" value="${esc(b?.amount || "")}" inputmode="decimal" required></div>
      ${isNew ? "" : `<label class="check"><input type="checkbox" id="paid" ${b.is_paid ? "checked" : ""}> Paid</label>`}
      <div id="ferr"></div>
      <button class="btn btn-primary wide">${isNew ? "Add bill" : "Save changes"}</button>
      ${isNew ? "" : `<button type="button" class="btn btn-danger wide" id="del">${icon("trash")} Delete bill</button>`}
    </form>`);
  const hint = () => { const c = list.find((x) => x.id === Number($("#co").value)); $("#bidHint").textContent = c ? (c.uses_phone ? "This company uses the customer's phone number (11 digits)." : `Customer types their ${c.id_label.toLowerCase()}.`) : ""; };
  $("#co").addEventListener("change", hint); hint();
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault(); $("#ferr").innerHTML = "";
    try {
      if (isNew) await api("bills/", { method: "POST", body: { company: Number($("#co").value), bill_id: $("#bid").value.trim(), amount: $("#amt").value.trim() } });
      else await api(`bills/${b.id}/`, { method: "PATCH", body: { amount: $("#amt").value.trim(), is_paid: $("#paid").checked } });
      toast(isNew ? "Bill added" : "Bill saved"); closePanel(); if (route() === "bills") reloadList(); else render();
    } catch (err) { $("#ferr").innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  });
  if (!isNew) $("#del").addEventListener("click", async () => {
    if (!confirm("Delete this bill?")) return;
    try { await api(`bills/${b.id}/`, { method: "DELETE" }); toast("Bill deleted"); closePanel(); reloadList(); } catch (err) { toast(err.message); }
  });
}

// ----- companies & institutions (same simple editor) -----

PAGES.companies = () => listPage({
  eyebrow: "Billing", title: "Companies", sub: "Who customers can pay bills to.",
  searchPh: "Company name", filters: [["all", "All"]],
  actions: `<button class="btn btn-primary" data-act="newCompany">${icon("bolt")} Add company</button>`,
  load: ({ page, q }) => api("companies/?" + qs({ page, per_page: 15, "sort[]": "name", ...(q ? { "filter{name.icontains}": q } : {}) })),
  key: "companies",
  head: `<th>Company</th><th>Category</th><th class="hide-sm">Customer enters</th>`,
  row: (c) => `<td><div class="main-line">${esc(c.name)}</div></td><td><span class="badge kind">${esc(c.category)}</span></td><td class="hide-sm">${c.uses_phone ? "Their phone number" : esc(c.id_label)}</td>`,
  open: (c) => companyForm(c),
});

function companyForm(c) {
  const isNew = !c;
  openPanel(`<div class="drawer-head"><div><h2>${isNew ? "Add company" : esc(c.name)}</h2><p>Shown to customers in Pay bill.</p></div>${closeBtn()}</div>
    <form id="f" style="display:flex;flex-direction:column;gap:14px">
      <div class="field"><label for="n">Name</label><input id="n" value="${esc(c?.name || "")}" required></div>
      <div class="field"><label for="cat">Category</label><input id="cat" value="${esc(c?.category || "")}" placeholder="Electricity, Water, Gas, Internet…" required></div>
      <div class="field"><label for="idl">ID label</label><input id="idl" value="${esc(c?.id_label || "")}" placeholder="Landline number" required><span class="hint">What the customer types to find their bill.</span></div>
      <label class="check"><input type="checkbox" id="up" ${c?.uses_phone ? "checked" : ""}> Use the customer's phone number as the ID</label>
      <div id="ferr"></div>
      <button class="btn btn-primary wide">${isNew ? "Add company" : "Save changes"}</button>
      ${isNew ? "" : `<button type="button" class="btn btn-danger wide" id="del">${icon("trash")} Delete company</button>`}
    </form>`);
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = { name: $("#n").value.trim(), category: $("#cat").value.trim(), id_label: $("#idl").value.trim(), uses_phone: $("#up").checked };
    try {
      await api(isNew ? "companies/" : `companies/${c.id}/`, { method: isNew ? "POST" : "PATCH", body });
      S.companies = null; toast(isNew ? "Company added" : "Company saved"); closePanel(); reloadList();
    } catch (err) { $("#ferr").innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  });
  if (!isNew) $("#del").addEventListener("click", async () => {
    if (!confirm(`Delete ${c.name}?`)) return;
    try { await api(`companies/${c.id}/`, { method: "DELETE" }); S.companies = null; toast("Company deleted"); closePanel(); reloadList(); }
    catch (err) { toast(/protect|referenc/i.test(err.message) ? "Can't delete: this company has bills or payments." : err.message); }
  });
}

PAGES.institutions = () => listPage({
  eyebrow: "Education", title: "Schools & colleges", sub: "Where customers can pay tuition.",
  searchPh: "Name", filters: [["all", "All"], ["School", "Schools"], ["College", "Colleges"]],
  actions: `<button class="btn btn-primary" data-act="newInst">${icon("cap")} Add school or college</button>`,
  load: ({ page, q, filter }) => api("institutions/?" + qs({ page, per_page: 15, "sort[]": "name", ...(q ? { "filter{name.icontains}": q } : {}), ...(filter !== "all" ? { "filter{kind}": filter } : {}) })),
  key: "institutions",
  head: `<th>Name</th><th>Type</th>`,
  row: (i) => `<td><div class="main-line">${esc(i.name)}</div></td><td><span class="badge kind">${esc(i.kind)}</span></td>`,
  open: (i) => instForm(i),
});

function instForm(i) {
  const isNew = !i;
  openPanel(`<div class="drawer-head"><div><h2>${isNew ? "Add school or college" : esc(i.name)}</h2><p>Shown to customers in Tuition.</p></div>${closeBtn()}</div>
    <form id="f" style="display:flex;flex-direction:column;gap:14px">
      <div class="field"><label for="n">Name</label><input id="n" value="${esc(i?.name || "")}" required></div>
      <div class="field"><label for="k">Type</label><select id="k" style="width:100%">${["School", "College"].map((k) => `<option ${i?.kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></div>
      <div id="ferr"></div>
      <button class="btn btn-primary wide">${isNew ? "Add" : "Save changes"}</button>
      ${isNew ? "" : `<button type="button" class="btn btn-danger wide" id="del">${icon("trash")} Delete</button>`}
    </form>`);
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api(isNew ? "institutions/" : `institutions/${i.id}/`, { method: isNew ? "POST" : "PATCH", body: { name: $("#n").value.trim(), kind: $("#k").value } });
      toast("Saved"); closePanel(); reloadList();
    } catch (err) { $("#ferr").innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  });
  if (!isNew) $("#del").addEventListener("click", async () => {
    if (!confirm(`Delete ${i.name}?`)) return;
    try { await api(`institutions/${i.id}/`, { method: "DELETE" }); toast("Deleted"); closePanel(); reloadList(); }
    catch (err) { toast(/protect|referenc/i.test(err.message) ? "Can't delete: it has tuition payments." : err.message); }
  });
}

// ----- settings -----

PAGES.settings = () => {
  $("#main").innerHTML = pageTop("Account", "Settings", "Panel settings for this browser.") + `
  <div class="card" style="max-width:560px;display:flex;flex-direction:column;gap:14px">
    <div class="field"><label for="srv">Server address</label><input id="srv" value="${esc(S.server)}"><span class="hint">The Django API. Run it with: python manage.py runserver 0.0.0.0:8000</span></div>
    <div><button class="btn btn-primary" id="saveSrv">Save</button></div>
  </div>
  <div class="card" style="max-width:560px;display:flex;flex-direction:column;gap:10px">
    <h2>Need more?</h2><p style="margin:0;color:var(--text-soft)">Users, staff accounts and passwords are managed in the built-in Django admin.</p>
    <div><a class="btn btn-ghost" href="${esc(S.server)}/admin/" target="_blank" rel="noopener">Open Django admin ${icon("chevronRight")}</a></div>
  </div>
  <div style="max-width:560px"><button class="btn btn-danger" data-act="logout">${icon("logout")} Log out</button></div>`;
  $("#saveSrv").addEventListener("click", () => { S.server = $("#srv").value.trim() || DEFAULT_SERVER; localStorage.setItem("zc-admin-server", S.server); toast("Server saved"); });
};

// ---------- one list pattern for every table ----------

let current = null;

function listPage(cfg) {
  current = cfg;
  const filters = cfg.filters.length > 1
    ? (cfg.filterAsSelect
      ? `<select id="flt" aria-label="Filter">${cfg.filters.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}</select>`
      : `<div class="seg" role="tablist">${cfg.filters.map(([v, l]) => `<button role="tab" data-flt="${esc(v)}" class="${v === "all" ? "on" : ""}">${esc(l)}</button>`).join("")}</div>`)
    : "";
  $("#main").innerHTML = pageTop(cfg.eyebrow, cfg.title, cfg.sub, cfg.actions || "") + `
    <div class="toolbar"><div class="search">${icon("search")}<input id="q" placeholder="${esc(cfg.searchPh)}" aria-label="${esc(cfg.searchPh)}"></div>${filters}</div>
    <div class="card table-card" id="tbl">${loadingRows()}</div>`;
  let t;
  $("#q").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { S.list.q = e.target.value.trim(); S.list.page = 1; reloadList(); }, 300); });
  document.querySelectorAll("[data-flt]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-flt]").forEach((x) => x.classList.toggle("on", x === b));
    S.list.filter = b.dataset.flt; S.list.page = 1; reloadList();
  }));
  if ($("#flt")) $("#flt").addEventListener("change", (e) => { S.list.filter = e.target.value; S.list.page = 1; reloadList(); });
  reloadList();
}

async function reloadList() {
  const cfg = current;
  if (!cfg || !$("#tbl")) return;
  const box = $("#tbl");
  box.innerHTML = loadingRows();
  try {
    const data = await cfg.load(S.list);
    const rows = data[cfg.key] || [];
    const meta = data.meta || { page: 1, total_pages: 1, total_results: rows.length };
    let body, bind;
    if (cfg.custom) ({ html: body, bind } = cfg.custom(data));
    else body = rows.length ? `<table><thead><tr>${cfg.head}</tr></thead><tbody>${rows.map((r, i) => `<tr data-row="${i}" tabindex="0">${cfg.row(r, data)}</tr>`).join("")}</tbody></table>` : `<div class="empty">Nothing found.</div>`;
    box.innerHTML = body + `<div class="pager"><span>${int(meta.total_results)} results · page ${meta.page} of ${Math.max(1, meta.total_pages)}</span>
      <span class="btns"><button class="btn btn-ghost" id="prev" ${meta.page <= 1 ? "disabled" : ""}>${icon("chevronLeft")} Previous</button><button class="btn btn-ghost" id="next" ${meta.page >= meta.total_pages ? "disabled" : ""}>Next ${icon("chevronRight")}</button></span></div>`;
    $("#prev").addEventListener("click", () => { S.list.page--; reloadList(); });
    $("#next").addEventListener("click", () => { S.list.page++; reloadList(); });
    if (bind) bind();
    else box.querySelectorAll("[data-row]").forEach((tr) => {
      const open = () => cfg.open(rows[Number(tr.dataset.row)]);
      tr.addEventListener("click", open);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
    });
  } catch (e) { box.innerHTML = errorBox(e); }
}

// ---------- side panel ----------

const closeBtn = () => `<button class="icon-btn" data-act="close" aria-label="Close">${icon("close")}</button>`;
function openPanel(html) { $("#panel").innerHTML = `<div class="scrim" data-act="close"></div><aside class="drawer" role="dialog" aria-modal="true">${html}</aside>`; }
function closePanel() { $("#panel").innerHTML = ""; }

// ---------- events ----------

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-go],[data-act]");
  if (!el) return;
  if (el.dataset.go) { if (route() === el.dataset.go) render(); else location.hash = "#/" + el.dataset.go; return; }
  switch (el.dataset.act) {
    case "close": return closePanel();
    case "logout": return logout();
    case "refresh": return render();
    case "newBill": return billForm(null);
    case "newCompany": return companyForm(null);
    case "newInst": return instForm(null);
  }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });
window.addEventListener("hashchange", render);

(function stars() {
  const c = $("#stars"), dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const ctx = c.getContext("2d"); ctx.scale(dpr, dpr);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < (innerWidth * innerHeight) / 14000; i++) {
    ctx.beginPath(); ctx.arc(rnd() * innerWidth, rnd() * innerHeight * 0.8, 0.5 + rnd() * 0.8, 0, 7);
    ctx.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.3})`; ctx.fill();
  }
})();

render();
