import React, { useEffect, useRef, useState } from "react";
import { Icon, LogoMark } from "../shared/icons.jsx";
import { api, clearSession, getUsername, isLoggedIn } from "./api.js";
import { Dashboard } from "./Dashboard.jsx";
import { Bills, Companies, Customers, Institutions, Transactions } from "./Lists.jsx";
import { Login } from "./Login.jsx";
import { Settings } from "./Settings.jsx";
import { Brand } from "./ui.jsx";

const PAGES = {
  dashboard: { icon: "home", label: "Dashboard", Page: Dashboard },
  customers: { icon: "user", label: "Customers", Page: Customers },
  transactions: { icon: "swap", label: "Transactions", Page: Transactions },
  bills: { icon: "bill", label: "Bills", Page: Bills },
  companies: { icon: "bolt", label: "Companies", Page: Companies },
  institutions: { icon: "cap", label: "Schools & colleges", Page: Institutions },
  settings: { icon: "key", label: "Settings", Page: Settings },
};

// "#/bills" -> "bills". Anything unknown opens the dashboard.
function readPage() {
  const page = location.hash.replace(/^#\/?/, "").split("?")[0];
  return PAGES[page] ? page : "dashboard";
}

export default function App() {
  const [page, setPage] = useState(readPage);
  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
  const [unpaidBills, setUnpaidBills] = useState(0);
  const [panel, setPanel] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [toast, setToast] = useState("");
  const toastTimer = useRef();

  const closePanel = () => setPanel(null);
  const reload = () => setReloadCount((count) => count + 1);

  function endSession() {
    clearSession();
    setLoggedIn(false);
    setUnpaidBills(0);
    closePanel();
  }

  useEffect(() => {
    const onHashChange = () => {
      setPage(readPage());
      closePanel();
    };
    const onKeyDown = (event) => event.key === "Escape" && closePanel();
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("session-ended", endSession);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("session-ended", endSession);
    };
  }, []);

  function go(nextPage) {
    if (nextPage === page) reload();
    location.hash = `#/${nextPage}`;
  }

  function notify(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  }

  async function logout() {
    await api("staff/logout/", { method: "POST" }).catch(() => {});
    endSession();
  }

  // Everything the pages can do, passed down as one object.
  const admin = {
    go, notify, logout, reload, reloadCount, setUnpaidBills, openPanel: setPanel, closePanel,
  };
  const { Page } = PAGES[page];

  return (
    <>
      <div className="sky" aria-hidden="true" />
      <ComputerOnlyNote />
      <div id="app">
        {loggedIn ? (
          <div className="layout">
            <Sidebar admin={admin} page={page} unpaidBills={unpaidBills} />
            <main className="main"><Page key={page} admin={admin} /></main>
          </div>
        ) : (
          <Login onLogin={() => { setLoggedIn(true); go("dashboard"); }} />
        )}
      </div>
      {panel && (
        <>
          <div className="scrim" onClick={closePanel} />
          <aside className="drawer" role="dialog" aria-modal="true">{panel}</aside>
        </>
      )}
      <div id="toast" className={toast ? "show" : ""} role="status" aria-live="polite">{toast}</div>
    </>
  );
}

function Sidebar({ admin, page, unpaidBills }) {
  const username = getUsername();
  return (
    <nav className="side" aria-label="Admin">
      <Brand size={34} />
      {Object.entries(PAGES).map(([id, { icon, label }]) => (
        <button
          key={id}
          className={id === page ? "nav on" : "nav"}
          aria-current={id === page ? "page" : undefined}
          onClick={() => admin.go(id)}
        >
          <Icon name={icon} /> {label}
          {id === "bills" && unpaidBills > 0 && <span className="count">{unpaidBills}</span>}
        </button>
      ))}
      <div className="grow" />
      <div className="who">
        <div className="avatar">{username.slice(0, 1).toUpperCase()}</div>
        <div><b>{username}</b><span>Staff</span></div>
        <button
          className="icon-btn"
          style={{ marginLeft: "auto" }}
          onClick={admin.logout}
          aria-label="Log out"
        >
          <Icon name="logout" />
        </button>
      </div>
    </nav>
  );
}

// admin.css shows this instead of the panel on small screens.
function ComputerOnlyNote() {
  return (
    <div className="pc-only-note">
      <div className="card">
        <LogoMark size={44} />
        <h1>Open on a computer</h1>
        <p>
          The Zilo-Cash admin panel works on a PC or laptop browser. Customers use the Zilo-Cash
          app.
        </p>
      </div>
    </div>
  );
}
