import { useCallback } from "react";
import { Icon, Wordmark } from "../shared/icons.jsx";
import { useQuery } from "../shared/query.js";
import { useStore } from "../shared/store.js";
import { logout } from "./api.js";
import { AtmPool } from "./AtmPool.jsx";
import { Dashboard } from "./Dashboard.jsx";
import { KycQueue } from "./KycQueue.jsx";
import { Bills, Companies, Customers, Institutions } from "./Lists.jsx";
import { Login } from "./Login.jsx";
import { Drawer } from "./Panels.jsx";
import { statsQuery } from "./queries.js";
import { go, routeStore } from "./route.js";
import { getUsername, sessionStore } from "./session.js";
import { Settings } from "./Settings.jsx";
import { Transactions } from "./Transactions.jsx";
import { panelStore, toastStore } from "./uiState.js";

const PAGES = {
  overview: { icon: "overview", label: "Overview", Page: Dashboard },
  customers: { icon: "friends", label: "Customers", Page: Customers },
  transactions: { icon: "transactions", label: "Transactions", Page: Transactions },
  kyc: { icon: "id", label: "ID checks", Page: KycQueue, stat: "kyc_pending", isFull: true },
  atm: { icon: "withdraw", label: "ATM pool", Page: AtmPool },
  bills: { icon: "bills", label: "Bills", Page: Bills, stat: "unpaid_bills" },
  companies: { icon: "company", label: "Companies", Page: Companies },
  institutions: { icon: "tuition", label: "Schools", Page: Institutions },
  settings: { icon: "key", label: "Settings", Page: Settings },
};

const showPopover = (node) => node?.showPopover();

export default function App() {
  const { page, params, visit } = useStore(routeStore);
  const loggedIn = useStore(sessionStore);
  const panel = useStore(panelStore);
  const toast = useStore(toastStore);
  const { Page, label, isFull } = PAGES[page];

  const openPage = useCallback((node) => {
    if (!node) return;
    document.title = `${label} | Sahl admin`;
    window.scrollTo(0, 0);
    node.querySelector("h1")?.focus({ preventScroll: true });
  }, [label]);

  return (
    <>
      <ComputerOnlyNote />
      <div className="max-[941px]:hidden">
        {loggedIn ? (
          <div className="pl-[228px]">
            <Sidebar page={page} />
            <main key={`${page}-${visit}`} ref={openPage} className={isFull ? "" : "mx-auto grid max-w-[1200px] content-start gap-6 p-10 max-[1240px]:p-6"}>
              <Page params={params} />
            </main>
          </div>
        ) : (
          <Login />
        )}
      </div>
      {panel && loggedIn && <Drawer panel={panel} />}
      {toast && (
        <div key={toast.id} ref={showPopover} popover="manual" role="status"
          className="fixed inset-x-4 top-4 bottom-auto mx-auto w-fit max-w-[440px] rounded-control border-0 bg-fill px-5 py-3 text-on-fill">
          {toast.message}
        </div>
      )}
    </>
  );
}

function Sidebar({ page }) {
  const { data: stats } = useQuery(statsQuery);
  const username = getUsername();

  return (
    <nav aria-label="Admin" className="fixed inset-y-0 left-0 flex w-[228px] flex-col gap-1 overflow-y-auto border-r border-line px-3 pt-8 pb-5">
      <div className="mb-7 flex items-baseline gap-3 px-4">
        <Wordmark className="h-6" />
        <span className="text-[14px]/[20px] text-muted">Admin</span>
      </div>
      {Object.entries(PAGES).map(([id, { icon, label, stat }]) => (
        <button key={id} type="button" aria-current={id === page ? "page" : undefined} onClick={() => go(id)}
          className="flex min-h-11 items-center gap-3 rounded-control px-4 text-[14px]/[20px] font-medium text-secondary hover:bg-raised hover:text-ink aria-[current=page]:bg-soft aria-[current=page]:text-ink">
          <Icon name={icon} />
          {label}
          {stat && stats?.[stat] > 0 && <span className="ml-auto text-muted tabular-nums">{stats[stat]}</span>}
        </button>
      ))}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-4 pl-4">
        <div className="min-w-0">
          <p className="truncate text-[14px]/[20px] font-semibold">{username}</p>
          <p className="text-[13px]/[20px] text-muted">Staff</p>
        </div>
        <button type="button" aria-label="Log out" onClick={logout}
          className="grid size-11 shrink-0 place-items-center rounded-full text-secondary hover:bg-raised">
          <Icon name="logout" />
        </button>
      </div>
    </nav>
  );
}

// Small screens get this instead of the panel.
function ComputerOnlyNote() {
  return (
    <main className="grid min-h-screen place-content-center gap-3 p-8 text-center min-[941px]:hidden">
      <Wordmark className="mx-auto h-7" />
      <h1>Open on a computer</h1>
      <p className="text-secondary">The Sahl admin panel works on a PC or laptop browser. Customers use the Sahl app.</p>
    </main>
  );
}
