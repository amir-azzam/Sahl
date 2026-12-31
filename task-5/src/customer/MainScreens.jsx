import { Avatar, Button, Segmented, SwitchTrack, ThemeButton } from "../shared/controls.jsx";
import { Icon, Wordmark } from "../shared/icons.jsx";
import { dayName } from "../shared/dates.js";
import { phoneText } from "../shared/phone.js";
import * as api from "./api.js";
import { DayChart } from "./DayChart.jsx";
import { BILL_KINDS, groupByDay, isLive, isMoneyIn } from "./helpers.js";
import { BackLink, Money, Page, PageHead, Panel, TxnList, Visibility } from "./ui.jsx";

// ---------- the frame around every page ----------

const MENU = [
  { page: "home", label: "Home", icon: "home" },
  { page: "card", label: "Card", icon: "card" },
  { page: "send", label: "Send", icon: "send", isDesktop: true },
  { page: "friends", label: "Friends", icon: "friends" },
  { page: "history", label: "History", icon: "history" },
  { page: "kyc", label: "Verify ID", icon: "id", isDesktop: true, isApart: true },
];
// On a phone these tabs show their title in the top line, in place of the wordmark.
const TAB_TITLES = { card: "Card", friends: "Friends", history: "History" };

const NAV_ITEM =
  "flex min-h-11 items-center gap-3 rounded-control px-4 text-[15px]/[20px] font-medium text-secondary " +
  "enabled:hover:bg-raised enabled:hover:text-ink aria-[current=page]:bg-soft aria-[current=page]:text-ink disabled:text-locked " +
  "max-[941px]:min-h-12.5 max-[941px]:flex-1 max-[941px]:flex-col max-[941px]:justify-center max-[941px]:gap-1 " +
  "max-[941px]:px-0 max-[941px]:text-[12px]/[16px] max-[941px]:aria-[current=page]:bg-transparent max-[941px]:enabled:hover:bg-transparent";

export function AppFrame({ app, page, children }) {
  const current = page === "friend" ? "friends" : page;
  const tabTitle = TAB_TITLES[page];

  function isLocked(item) {
    if (!app.isLocked) return false;
    return item === "send" || (item === "card" && !isLive(app.card));
  }

  return (
    <div className="min-[941px]:pl-57">
      <header className="z-20 flex w-57 flex-col border-line px-3 pt-9 pb-6 min-[941px]:fixed min-[941px]:inset-y-0 min-[941px]:left-0 min-[941px]:border-r max-[941px]:mx-auto max-[941px]:w-full max-[941px]:max-w-[760px] max-[941px]:flex-row max-[941px]:items-center max-[941px]:px-5 max-[941px]:py-2">
        <button type="button" aria-label="Sahl home" onClick={() => app.go("home")}
          className={`flex min-h-11 items-center self-start rounded-lg pl-4 max-[941px]:self-center max-[941px]:pl-0 ${tabTitle ? "max-[941px]:hidden" : ""}`}>
          <Wordmark />
        </button>
        {tabTitle && <p aria-hidden="true" className="text-[24px]/[44px] font-semibold min-[941px]:hidden">{tabTitle}</p>}

        <nav aria-label="Wallet" className="mt-9 grid gap-1 max-[941px]:fixed max-[941px]:inset-x-0 max-[941px]:bottom-0 max-[941px]:z-20 max-[941px]:m-0 max-[941px]:flex max-[941px]:gap-0 max-[941px]:border-t max-[941px]:border-line max-[941px]:bg-page max-[941px]:px-2 max-[941px]:pt-1.5 max-[941px]:pb-[max(8px,env(safe-area-inset-bottom))]">
          {MENU.map(({ page: item, label, icon, isDesktop, isApart }) => (
            <button key={item} type="button" disabled={isLocked(item)} onClick={() => app.go(item)}
              aria-current={item === current ? "page" : undefined}
              className={`${NAV_ITEM} ${isDesktop ? "max-[941px]:hidden" : ""} ${isApart ? "mt-5" : ""}`}>
              <Icon name={isLocked(item) ? "lock" : icon} isActive={item === current} className="size-5 max-[941px]:size-6" />
              {label}
            </button>
          ))}
        </nav>

        <div className="mt-auto grid gap-1 max-[941px]:mt-0 max-[941px]:ml-auto max-[941px]:flex max-[941px]:items-center">
          <ThemeButton theme={app.theme} onClick={app.toggleTheme} hasText
            className={`${NAV_ITEM} max-[941px]:size-11 max-[941px]:flex-none max-[941px]:flex-row max-[941px]:rounded-full`} />
          <button type="button" aria-label="Profile" onClick={() => app.go("profile")}
            className="mt-4 flex min-h-14 items-center gap-3 rounded-control px-3 text-[15px]/[20px] font-medium hover:bg-raised max-[941px]:mt-0 max-[941px]:size-11 max-[941px]:min-h-11 max-[941px]:justify-end max-[941px]:px-0 max-[941px]:hover:bg-transparent">
            <Avatar name={app.user.name} size="small" />
            <span className="truncate max-[941px]:hidden">{app.user.name}</span>
          </button>
        </div>
      </header>
      <main className="max-[941px]:pb-24">{children}</main>
    </div>
  );
}

// ---------- History ----------

const FILTERS = [
  ["All", () => true],
  ["Money in", isMoneyIn],
  ["Money out", (txn) => !isMoneyIn(txn)],
  ["Bills", (txn) => BILL_KINDS.includes(txn.kind)],
];

export function History({ app }) {
  const { historyFilter, setHistoryFilter } = app;
  const [, matches] = FILTERS.find(([label]) => label === historyFilter);
  const days = groupByDay(app.txns, app.user.balanceP)
    .map((day) => ({ ...day, txns: day.txns.filter(matches) }))
    .filter((day) => day.txns.length);

  return (
    <Page width="normal">
      <PageHead title="History" isTab />
      <section className="grid gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2>Money in and out</h2>
          <Visibility app={app} />
        </div>
        {!app.isHidden && <DayChart app={app} />}
      </section>
      <Segmented label="Filter" value={historyFilter} onChange={setHistoryFilter}
        options={FILTERS.map(([label]) => [label, label])} />
      {!days.length && <p className="text-muted">No transactions here yet.</p>}
      {days.map((day) => (
        <section key={day.key}>
          <h3 className="mb-1 text-[13px]/[20px]! font-normal! text-muted">{dayName(day.date)}</h3>
          <TxnList app={app} list={day.txns} />
        </section>
      ))}
    </Page>
  );
}

// ---------- Profile ----------

const MENU_ROW = "flex min-h-14 w-full items-center gap-3.5 px-4 text-left font-medium hover:bg-raised/60 first:rounded-t-panel last:rounded-b-panel";

function MenuRow({ icon, children, end = <Icon name="next" />, className = "", ...props }) {
  return (
    <button type="button" className={`${MENU_ROW} ${className}`} {...props}>
      <Icon name={icon} />
      <span className="flex-1">{children}</span>
      {end}
    </button>
  );
}

export function Profile({ app }) {
  const { user, isHidden } = app;

  async function logOut() {
    await api.logout().catch(() => {}); // log out here even when the server is off
    app.endSession();
  }

  async function deleteAccount(pin) {
    await api.deleteAccount(pin);
    app.endSession("Account deleted");
  }

  const askToLogOut = () =>
    app.setSheet({
      type: "question",
      title: "Log out?",
      text: "You need your phone number and PIN to log in again.",
      button: "Log out",
      look: "primary",
      no: "Stay logged in",
      onYes: logOut,
    });

  const askToDelete = () =>
    app.setSheet({
      type: "pin",
      title: "Delete account",
      text: "This closes your wallet for good. Withdraw your money first.",
      button: "Delete my account",
      isDanger: true,
      onPin: deleteAccount,
    });

  return (
    <Page>
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <PageHead title="Profile" />
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Avatar name={user.name} size="large" />
        <div className="min-w-0 flex-1">
          <h2>{user.name}</h2>
          <p className="font-mono text-secondary">{phoneText(user.phone)}</p>
        </div>
        <Button look="quiet" onClick={() => app.copy(user.phone, "Your number is copied")}>
          <Icon name="copy" /> Copy my number
        </Button>
      </div>

      <section className="grid gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2>Your money</h2>
          <Visibility app={app} />
        </div>
        <dl className="grid gap-2">
          <div className="flex justify-between gap-4"><dt className="text-secondary">Balance</dt><dd className="font-medium"><Money piastres={user.balanceP} isHidden={isHidden} /></dd></div>
          <div className="flex justify-between gap-4"><dt className="text-secondary">Mobile credit</dt><dd className="font-medium"><Money piastres={user.creditP} isHidden={isHidden} /></dd></div>
        </dl>
      </section>

      <Panel>
        <MenuRow icon="id" onClick={() => app.go("kyc")}>Verify ID</MenuRow>
        <MenuRow icon="moon" role="switch" aria-checked={app.theme === "dark"} onClick={app.toggleTheme}
          className="group" end={<SwitchTrack />}>Dark mode</MenuRow>
        <MenuRow icon="key" onClick={() => app.go("changepin")}>Change PIN</MenuRow>
        <MenuRow icon="logout" onClick={askToLogOut}>Log out</MenuRow>
      </Panel>

      <section className="grid justify-items-start gap-3">
        <h2>Close your wallet</h2>
        <p className="text-secondary">You can’t log in again after this.</p>
        <Button look="quiet" className="text-error!" onClick={askToDelete}><Icon name="trash" /> Delete account</Button>
      </section>
    </Page>
  );
}

