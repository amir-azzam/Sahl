import React, { useEffect, useRef, useState } from "react";
import * as api from "./api.js";
import { Login, Register, Welcome } from "./AuthScreens.jsx";
import { AppFrame, History, Home, Pay, Profile } from "./MainScreens.jsx";
import { Bill, CashIn, CashOut, ChangePin, Outcome, Recharge, Send, Tuition } from "./FlowScreens.jsx";
import { Sheet } from "./Sheets.jsx";
import { LoadMessage } from "./ui.jsx";
import { egp } from "./helpers.js";

const AUTH_PAGES = { welcome: Welcome, login: Login, register: Register };
const APP_PAGES = {
  home: Home,
  history: History,
  pay: Pay,
  profile: Profile,
  cashin: CashIn,
  cashout: CashOut,
  send: Send,
  bill: Bill,
  tuition: Tuition,
  recharge: Recharge,
  changepin: ChangePin,
  done: Outcome,
};

const readPage = () => location.hash.replace(/^#\/?/, ""); // "#/send" -> "send"

export default function App() {
  const [page, setPage] = useState(readPage);
  const [loggedIn, setLoggedIn] = useState(api.isLoggedIn);
  const [wallet, setWallet] = useState(null); // { user, txns } from Django
  const [loadError, setLoadError] = useState("");
  const [loadCount, setLoadCount] = useState(0); // "Try again" adds 1, which loads again
  const [day, setDay] = useState(localStorage.getItem("zc-day") === "1");
  const [hideBalance, setHideBalance] = useState(true); // the PIN shows it
  const [historyFilter, setHistoryFilter] = useState("All");
  const [outcome, setOutcome] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef();

  useEffect(() => {
    const onHashChange = () => setPage(readPage());
    const onKeyDown = (event) => event.key === "Escape" && setSheet(null);
    const onSessionEnded = () => endSession("Your session ended. Please log in again.");
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("session-ended", onSessionEnded);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("session-ended", onSessionEnded);
    };
  }, []);

  useEffect(() => {
    setSheet(null);
    window.scrollTo(0, 0);
  }, [page]);

  // Get the balance and transactions after login and every time the page changes.
  useEffect(() => {
    if (!loggedIn) return undefined;
    let isOld = false; // ignore a slow answer when a newer request already started
    setLoadError("");
    api.getWallet().then(
      (data) => !isOld && setWallet(data),
      (error) => !isOld && setLoadError(error.message),
    );
    return () => {
      isOld = true;
    };
  }, [loggedIn, page, loadCount]);

  useEffect(() => {
    document.body.classList.toggle("day", day);
    document.querySelector('meta[name="theme-color"]').content = day ? "#F2EFE7" : "#131312";
  }, [day]);

  function go(nextPage) {
    location.hash = `#/${nextPage}`;
  }

  function startSession() {
    setLoggedIn(true);
    go("home");
  }

  function endSession(message) {
    api.clearSession();
    setLoggedIn(false);
    setWallet(null);
    setOutcome(null);
    setSheet(null);
    setHistoryFilter("All");
    setHideBalance(true);
    go("welcome");
    if (message) notify(message);
  }

  function toggleTheme() {
    localStorage.setItem("zc-day", day ? "0" : "1");
    setDay(!day);
  }

  function notify(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2500);
  }

  function shareReceipt({ ref, amount }) {
    navigator.clipboard?.writeText(`Zilo-Cash receipt ${ref}: ${egp(amount)}`).then(
      () => notify("Receipt copied"),
      () => notify("Could not copy the receipt"),
    );
  }

  // Checks the PIN, then lets Django move the money. Errors go back to the confirm sheet.
  async function pay(request, pin) {
    await api.checkPin(wallet.user.phone, pin);
    try {
      const receipt = await request.send();
      // Django answers "To Omar Khaled (01234567890)", so we can show the receiver's name.
      const to = receipt.kind === "Send money" ? receipt.details.slice(3) : request.to;
      setOutcome({ ok: true, to, amount: Number(receipt.amount), ref: receipt.ref_id });
    } catch (error) {
      if (error.noAnswer) {
        throw new Error("The server did not answer. Check your History before you pay again.");
      }
      if (error.message !== "Not enough balance.") throw error;
      setOutcome({ ok: false });
    }
    go("done");
  }

  // Everything the screens can read or do, passed down as one object.
  const app = {
    user: wallet?.user, txns: wallet?.txns, outcome, day, toggleTheme,
    hideBalance, setHideBalance, historyFilter, setHistoryFilter,
    loggedIn, startSession, endSession, go, notify, shareReceipt, pay, sheet, setSheet,
  };

  const pages = loggedIn ? APP_PAGES : AUTH_PAGES;
  const fallback = loggedIn ? "home" : "welcome";
  const isMissing = !pages[page] || (page === "done" && !outcome);
  const current = isMissing ? fallback : page;
  const Page = pages[current];
  const screen = <Page key={current} app={app} />;
  const retry = () => setLoadCount(loadCount + 1);

  function content() {
    if (!loggedIn) return screen;
    if (!wallet) {
      return (
        <main className="page narrow">
          <LoadMessage error={loadError} onRetry={retry} />
          {loadError && (
            <button className="btn btn-secondary" onClick={() => endSession()}>Log out</button>
          )}
        </main>
      );
    }
    return (
      <AppFrame app={app} page={current}>
        {loadError && (
          <div className="load-error"><LoadMessage error={loadError} onRetry={retry} /></div>
        )}
        {screen}
      </AppFrame>
    );
  }

  return (
    <>
      <div className="sky" aria-hidden="true" />
      <div id="app">{content()}</div>
      {sheet && <Sheet app={app} />}
      <div id="toast" role="status" aria-live="polite" className={toast ? "show" : ""}>
        {toast}
      </div>
    </>
  );
}
