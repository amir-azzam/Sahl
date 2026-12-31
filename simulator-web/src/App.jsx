import { Terminal } from "./atm/Terminal.jsx";
import { BankApprovals } from "./bank/BankApprovals.jsx";
import { routeStore } from "./route.js";
import { ThemeButton } from "./shared/controls.jsx";
import { Wordmark } from "./shared/icons.jsx";
import { useStore } from "./shared/store.js";
import { themeStore, toggleTheme } from "./shared/theme.js";
import { Handset } from "./sms/Handset.jsx";

const TABS = [["bank", "Bank approvals"], ["atm", "Cardless ATM"], ["sms", "SMS"]];

export default function App() {
  const { tab } = useStore(routeStore);
  const theme = useStore(themeStore);

  return (
    <>
      <header className="flex min-h-18 flex-wrap items-center gap-x-8 gap-y-2 border-b border-line px-8 py-3 max-[941px]:px-4">
        <div className="flex items-baseline gap-3">
          <Wordmark />
          <span className="text-secondary">Bank and ATM simulator</span>
        </div>
        <nav aria-label="Simulator" className="flex gap-1">
          {TABS.map(([id, label]) => (
            <a key={id} href={`#/${id}`} aria-current={tab === id ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-control px-4 text-[14px]/[20px] font-medium text-secondary hover:bg-raised aria-[current=page]:bg-soft aria-[current=page]:font-semibold aria-[current=page]:text-ink`}>
              {label}
            </a>
          ))}
        </nav>
        <ThemeButton theme={theme} onClick={toggleTheme}
          className="ml-auto grid size-11 place-items-center rounded-full text-secondary hover:bg-raised" />
      </header>

      {/* The terminal and the phone stay in place, so an open request and the sign-in survive a tab change. */}
      <main className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)_360px] items-start gap-12 px-8 py-8 max-[1161px]:grid-cols-1 max-[941px]:px-4">
        <div className={tab === "sms" ? "hidden" : ""}>
          <div className={tab === "bank" ? "" : "hidden"}><BankApprovals isShown={tab === "bank"} /></div>
          <div className={tab === "atm" ? "mx-auto max-w-[560px]" : "hidden"}><Terminal isShown={tab === "atm"} /></div>
        </div>
        <div className={tab === "sms" ? "col-span-full justify-self-center" : "max-[1161px]:hidden"}>
          <Handset />
        </div>
      </main>
    </>
  );
}
