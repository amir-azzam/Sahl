import { useCallback } from "react";
import { Button, LoadMessage } from "../shared/controls.jsx";
import { whenText } from "../shared/dates.js";
import { egp, toPiastres } from "../shared/money.js";
import { useQuery } from "../shared/query.js";
import { useStore } from "../shared/store.js";
import { themeStore, toggleTheme } from "../shared/theme.js";
import * as api from "./api.js";
import { Login, Register, Welcome } from "./AuthScreens.jsx";
import { Card } from "./CardScreen.jsx";
import { DepositScreen } from "./DepositScreen.jsx";
import { Bill, ChangePin, Done, Recharge, Tuition } from "./FlowScreens.jsx";
import { Friend, Friends } from "./FriendsScreens.jsx";
import { capital, isLive, walletAmount } from "./helpers.js";
import { Home } from "./Home.jsx";
import { KycScreen } from "./KycScreen.jsx";
import { AppFrame, History, Profile } from "./MainScreens.jsx";
import { back, go, routeStore } from "./navigation.js";
import { cardQuery, depositsQuery, peopleQuery, refreshAll, requestsQuery, walletQuery } from "./queries.js";
import { Send } from "./SendScreen.jsx";
import { endSession, sessionStore, startSession } from "./session.js";
import { Sheet } from "./Sheets.jsx";
import {
  copy, filterStore, hiddenStore, hideSecrets, notify, outcomeStore, secretsStore, setSheet,
  sheetStore, showSecrets, startReveal, toastStore,
} from "./uiState.js";
import { WithdrawScreen } from "./WithdrawScreen.jsx";

const AUTH_PAGES = { welcome: Welcome, login: Login, register: Register };
const APP_PAGES = {
  home: Home, card: Card, send: Send, friends: Friends, friend: Friend, history: History,
  profile: Profile, kyc: KycScreen, cashin: DepositScreen, cashout: WithdrawScreen, bill: Bill,
  tuition: Tuition, recharge: Recharge, changepin: ChangePin, done: Done,
};
// These stay closed while the account can only withdraw and receive.
const LOCKED_PAGES = ["send", "cashin", "bill", "tuition", "recharge"];
// Names for the browser tab and for "back to ..." links.
const PAGE_NAMES = {
  home: "Home", card: "24-hour card", send: "Send money", friends: "Friends", friend: "Friend",
  history: "History", profile: "Profile", kyc: "Verify ID", cashin: "Deposit", cashout: "Withdraw",
  bill: "Bills", tuition: "Tuition", recharge: "Mobile recharge", changepin: "Change PIN",
  done: "Payment done", welcome: "Welcome", login: "Log in", register: "Create account",
};

const showPopover = (node) => node?.showPopover();

// The number and CVV after the PIN, but only when they belong to this card.
const shownFor = (card, shown) => (isLive(card) && shown?.cardId === card.id ? shown : null);

export default function App() {
  const place = useStore(routeStore);
  const loggedIn = useStore(sessionStore);
  const args = loggedIn ? [] : null;
  const wallet = useQuery(walletQuery, args);
  const card = useQuery(cardQuery, args);
  const people = useQuery(peopleQuery, args);
  const requests = useQuery(requestsQuery, args);
  const deposits = useQuery(depositsQuery, args);
  const theme = useStore(themeStore);
  const isHidden = useStore(hiddenStore);
  const sheet = useStore(sheetStore);
  const secrets = useStore(secretsStore);
  const historyFilter = useStore(filterStore);
  const outcome = useStore(outcomeStore);
  const toast = useStore(toastStore);

  const user = wallet.data?.user;
  const isLocked = user?.wallet_access === "withdraw_only";
  const pages = loggedIn ? APP_PAGES : AUTH_PAGES;
  const isMissing =
    !pages[place.page] ||
    (place.page === "done" && !outcome) ||
    (place.page === "friend" && !place.friendId) ||
    (isLocked && LOCKED_PAGES.includes(place.page));
  const page = isMissing ? Object.keys(pages)[0] : place.page;

  // A new page: title, top of the page, focus on its heading.
  const openPage = useCallback((node) => {
    if (!node) return;
    document.title = `${PAGE_NAMES[page]} | Sahl`;
    window.scrollTo(0, 0);
    node.querySelector("h1")?.focus({ preventScroll: true });
  }, [page]);

  const checkPin = (pin) => api.checkPin(user.phone, pin);

  function askToShowMoney() {
    setSheet({
      type: "pin",
      title: "Show your balance",
      button: "Show balance",
      async onPin(pin) {
        await checkPin(pin);
        hiddenStore.set(false);
        setSheet(null);
      },
    });
  }

  function toggleCardNumber() {
    if (shownFor(card.data, secrets.shown)) return hideSecrets();
    setSheet({
      type: "pin",
      title: "Card details",
      text: "The number and CVV hide again after 30 seconds.",
      button: "Show details",
      async onPin(pin) {
        const isStillWanted = startReveal();
        const { number, cvv } = await api.revealCard(pin);
        // The customer left the Card page or logged out while we waited.
        if (!isStillWanted()) return;
        showSecrets({ cardId: card.data.id, number, cvv });
        setSheet(null);
      },
    });
  }

  // payment: { title, rows, button, send, doneTitle, onNotEnough } and sometimes
  // person (who gets it) and checksPin (send() checks the PIN itself).
  function askToPay(payment) {
    setSheet({
      type: "pin",
      title: payment.title,
      rows: payment.rows,
      button: payment.button,
      onPin: (pin) => pay(payment, pin),
    });
  }

  // Checks the PIN, then lets Django move the money. Errors go back to the pop-up.
  async function pay(payment, pin) {
    if (!payment.checksPin) await checkPin(pin);
    try {
      const receipt = await payment.send(pin);
      outcomeStore.set({
        title: payment.doneTitle,
        rows: [...payment.rows, ["Reference", receipt.ref_id, "mono"], ["Time", capital(whenText(new Date(receipt.time)))]],
        ref: receipt.ref_id,
        amountP: walletAmount({ kind: receipt.kind, amountP: toPiastres(receipt.amount), feeP: toPiastres(receipt.fee) }),
        person: payment.person,
      });
      if (payment.person) {
        setSheet({ type: "sent", title: payment.doneTitle });
        refreshAll();
      } else {
        go("done", {}, { replace: true });
      }
    } catch (error) {
      if (error.noAnswer) throw new Error("The server did not answer. Check your History before you pay again.");
      if (error.message !== "Not enough balance.") throw error;
      setSheet(null);
      payment.onNotEnough();
    }
  }

  function finishSend() {
    setSheet(null);
    outcomeStore.set(null);
    go("home", {}, { replace: true });
  }

  // Everything the screens can read or do, passed down as one object.
  const app = {
    user, txns: wallet.data?.txns, refresh: refreshAll, isLocked,
    card: card.data, cardError: card.error, setCard: cardQuery.entry().replace,
    people: people.data, requests: requests.data, peopleError: people.error || requests.error,
    deposits: deposits.data, depositsError: deposits.error,
    place, go, back, backName: PAGE_NAMES[place.from] || "Home",
    theme, toggleTheme, isHidden, hideMoney: () => hiddenStore.set(true), askToShowMoney,
    shownNumber: shownFor(card.data, secrets.shown), typed: secrets.typed, toggleCardNumber,
    historyFilter, setHistoryFilter: filterStore.set, outcome, finishSend, askToPay, sheet, setSheet,
    notify, copy, startSession(token) { startSession(token); go("home", {}, { replace: true }); },
    endSession,
    copyReceipt: (ref, amountP) => copy(`Sahl receipt ${ref}: ${egp(amountP)}`, "Receipt copied"),
  };

  const Screen = pages[page];
  // A new key starts the page fresh, so nothing typed for one person is left for the next.
  const pageKey = [page, place.personId, place.requestId, place.friendId, place.depositId].join("-");
  const screen = <div key={pageKey} ref={openPage}><Screen app={app} /></div>;

  function content() {
    if (!loggedIn) return screen;
    if (!user) {
      return (
        <main className="mx-auto grid max-w-[560px] justify-items-start gap-4 p-5">
          <LoadMessage error={wallet.error} onRetry={refreshAll} />
          {wallet.error && <Button look="quiet" onClick={() => endSession()}>Log out</Button>}
        </main>
      );
    }
    return (
      <AppFrame app={app} page={page}>
        {wallet.error && <div className="px-5 pt-3"><LoadMessage error={wallet.error} onRetry={refreshAll} /></div>}
        {screen}
      </AppFrame>
    );
  }

  return (
    <>
      {content()}
      {sheet && loggedIn && <Sheet app={app} />}
      {toast && (
        <div key={toast.id} ref={showPopover} popover="manual" role="status"
          // At the bottom, so it never covers the button of a notice. Above a pop-up it goes to the top.
          className={`${sheet ? "top-4 bottom-auto" : "top-auto bottom-6 max-[941px]:bottom-24"} fixed inset-x-4 mx-auto w-fit max-w-[min(440px,100%-32px)] rounded-control border-0 bg-fill px-5 py-3 text-on-fill`}>
          {toast.message}
        </div>
      )}
    </>
  );
}
