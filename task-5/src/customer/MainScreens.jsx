import React from "react";
import { Icon, LogoMark } from "../shared/icons.jsx";
import { BILL_KINDS, egp, initials, phoneFmt, txnInfo } from "./helpers.js";
import { Eyebrow, Heading, Line, NavRow, TabHeader, TxnList } from "./ui.jsx";

const TABS = [
  { page: "home", icon: "home", label: "Home", covers: ["cashin", "cashout", "send", "done"] },
  { page: "history", icon: "history", label: "History", covers: [] },
  { page: "pay", icon: "bolt", label: "Pay", covers: ["bill", "tuition", "recharge"] },
  { page: "profile", icon: "user", label: "Profile", covers: ["changepin"] },
];

const ACTIONS = [
  ["Cash in", "cashIn", "cashin"],
  ["Cash out", "cashOut", "cashout"],
  ["Send money", "send", "send"],
  ["Pay bill", "bill", "bill"],
  ["Tuition", "cap", "tuition"],
  ["Recharge", "phone", "recharge"],
];

const FILTERS = {
  All: () => true,
  "Money in": (txn) => txnInfo(txn).incoming,
  "Money out": (txn) => !txnInfo(txn).incoming,
  Bills: (txn) => BILL_KINDS.includes(txn.kind),
};

const HIDDEN = "•••••• EGP";

const sum = (list, getValue) => list.reduce((total, item) => total + getValue(item), 0);

// Sidebar on desktop, glass tab bar on phones. CSS decides which one is visible.
export function AppFrame({ app, page, children }) {
  const activeTab = TABS.find((tab) => tab.page === page || tab.covers.includes(page));
  const isTabPage = TABS.some((tab) => tab.page === page);
  const tabProps = (tab) => ({
    onClick: () => app.go(tab.page),
    "aria-current": tab === activeTab ? "page" : undefined,
  });

  return (
    <>
      <div className="app-desktop">
        <nav className="sidebar" aria-label="Main">
          <div className="brand"><LogoMark size={34} /> Zilo-Cash</div>
          {TABS.map((tab) => (
            <button
              key={tab.page}
              className={tab === activeTab ? "navbtn on" : "navbtn"}
              {...tabProps(tab)}
            >
              <Icon name={tab.icon} /> {tab.label}
            </button>
          ))}
          <div className="grow" />
          <button className="navbtn" onClick={app.toggleTheme}>
            <Icon name={app.day ? "moon" : "sun"} /> {app.day ? "Dark mode" : "Light mode"}
          </button>
          <Person user={app.user} className="who" />
        </nav>
        <div className="shell">{children}</div>
      </div>
      {isTabPage && (
        <nav className="tabbar" aria-label="Main">
          {TABS.map((tab) => (
            <button key={tab.page} className={tab === activeTab ? "on" : ""} {...tabProps(tab)}>
              <span className="pillic"><Icon name={tab.icon} /></span>
              {tab.label}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}

function Person({ user, className }) {
  return (
    <div className={className}>
      <div className="avatar">{initials(user.name)}</div>
      <div>
        <b>{user.name}</b>
        <span>{phoneFmt(user.phone)}</span>
      </div>
    </div>
  );
}

export function Home({ app }) {
  return (
    <main className="page with-tabs">
      <TabHeader app={app} title="Zilo-Cash" desktopTitle="Home" />
      <div className="greet"><h1>Hey, {app.user.name.split(" ")[0]}</h1></div>
      <BalanceCard app={app} />
      <div className="actions">
        {ACTIONS.map(([label, icon, page]) => (
          <button key={page} className="action" onClick={() => app.go(page)}>
            <Icon name={icon} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <MonthCard txns={app.txns} />
      <div className="section-title">
        <h2>Recent activity</h2>
        <button className="link" onClick={() => app.go("history")}>
          See all <Icon name="chevronRight" />
        </button>
      </div>
      <TxnList app={app} list={app.txns.slice(0, 8)} mobileCount={5} />
    </main>
  );
}

// Hidden after every login. Showing it needs the PIN, hiding it does not.
function BalanceCard({ app }) {
  const { user, hideBalance, setHideBalance, setSheet } = app;
  const action = hideBalance ? "Show" : "Hide";
  const onToggle = () => (hideBalance ? setSheet({ type: "showBalance" }) : setHideBalance(true));

  return (
    <section className="balance" aria-label="Balance">
      <div className="row">
        <span>Available balance</span>
        <button onClick={onToggle} aria-label={`${action} balance`}>
          <Icon name={hideBalance ? "eyeOff" : "eye"} /> {action}
        </button>
      </div>
      <div className="big">{hideBalance ? HIDDEN : egp(user.balance)}</div>
      <div className="credit">
        <Icon name="phone" />
        <span>Mobile credit</span>
        <b>{hideBalance ? HIDDEN : egp(user.credit)}</b>
      </div>
    </section>
  );
}

function MonthCard({ txns }) {
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  const recent = txns.filter((txn) => Date.now() - txn.time < thirtyDays);
  const moneyIn = recent.filter(FILTERS["Money in"]);
  const moneyOut = recent.filter(FILTERS["Money out"]);
  const feesPaid = sum(recent.filter((txn) => !txn.isReceived), (txn) => txn.fee); // the sender pays

  return (
    <section className="card month" aria-label="Last 30 days">
      <div className="month-head">
        <h2>Last 30 days</h2>
        <span className="s">{recent.length} transactions</span>
      </div>
      <div className="month-row">
        <div>
          <span className="s">Money in</span>
          <b className="in">+{egp(sum(moneyIn, (txn) => txn.amount))}</b>
        </div>
        <div>
          <span className="s">Money out</span>
          <b>−{egp(sum(moneyOut, (txn) => txn.amount + txn.fee))}</b>
        </div>
        <div>
          <span className="s">Fees paid</span>
          <b>{egp(feesPaid)}</b>
        </div>
      </div>
    </section>
  );
}

export function History({ app }) {
  const { historyFilter, setHistoryFilter } = app;

  return (
    <main className="page with-tabs">
      <TabHeader app={app} title="History" />
      <Eyebrow>Wallet activity</Eyebrow>
      <Heading title="Your transactions" sub="All amounts are in Egyptian pounds." />
      <div className="segments" role="tablist">
        {Object.keys(FILTERS).map((name) => (
          <button
            key={name}
            role="tab"
            aria-selected={name === historyFilter}
            className={name === historyFilter ? "chip on" : "chip"}
            onClick={() => setHistoryFilter(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <TxnList app={app} list={app.txns.filter(FILTERS[historyFilter])} />
    </main>
  );
}

export function Pay({ app }) {
  const { go } = app;

  return (
    <main className="page with-tabs narrow">
      <TabHeader app={app} title="Pay" />
      <Eyebrow>Wallet services</Eyebrow>
      <Heading title="What are you paying for?" sub="Choose a service to get started." />
      <div className="card menu">
        <NavRow icon="send" title="Send money" sub="To any Zilo-Cash wallet" onClick={() => go("send")} />
        <NavRow icon="bill" title="Pay bill" sub="Utilities and internet" onClick={() => go("bill")} />
        <NavRow icon="cap" title="Tuition" sub="Schools and colleges" onClick={() => go("tuition")} />
        <NavRow
          icon="phone"
          title="Mobile recharge"
          sub="Top up your mobile credit"
          onClick={() => go("recharge")}
        />
      </div>
      <div className="note">
        <Icon name="shield" />
        <span>
          Every payment costs a <b>1% fee</b>, shown before you confirm. Mobile recharge gives{" "}
          <b>70%</b> of the amount as credit.
        </span>
      </div>
      <div className="section-title"><h2>Recent payments</h2></div>
      <TxnList app={app} list={app.txns.filter(FILTERS.Bills).slice(0, 4)} />
    </main>
  );
}

export function Profile({ app }) {
  const { user, day, hideBalance } = app;

  return (
    <main className="page with-tabs narrow">
      <TabHeader app={app} title="Profile" showAvatar={false} />
      <Person user={user} className="card profile-card" />
      <div className="card pad14 summary">
        <Line label="Wallet balance" value={hideBalance ? HIDDEN : egp(user.balance)} />
        <Line label="Mobile credit" value={hideBalance ? HIDDEN : egp(user.credit)} />
        <Line label="Transactions" value={app.txns.length} />
      </div>
      <div className="card menu">
        <button className="nav-row" onClick={app.toggleTheme} role="switch" aria-checked={!day}>
          <span className="tile"><Icon name="moon" /></span>
          <span className="txt">
            <span className="t">Dark mode</span>
            <span className="s">{day ? "Off" : "On"}</span>
          </span>
          <span className={day ? "switch" : "switch on"} aria-hidden="true"><i /></span>
        </button>
        <NavRow
          icon="key"
          title="Change PIN"
          sub="Keep your wallet safe"
          onClick={() => app.go("changepin")}
        />
        <NavRow
          icon="logout"
          title="Log out"
          arrow={false}
          onClick={() => app.setSheet({ type: "logout" })}
        />
      </div>
      <button className="text-danger" onClick={() => app.setSheet({ type: "delete" })}>
        <Icon name="trash" /> Delete account
      </button>
    </main>
  );
}
