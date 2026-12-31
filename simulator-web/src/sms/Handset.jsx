// The customer's pretend phone.
import { useNow } from "../shared/clock.js";
import { clockText } from "../shared/dates.js";
import { useStore } from "../shared/store.js";
import { sessionStore } from "../session.js";
import { SignIn } from "./SignIn.jsx";
import { Thread } from "./Thread.jsx";

export function Handset() {
  const session = useStore(sessionStore);
  const now = useNow(true);

  return (
    <section aria-label="Customer's phone" className="w-[350px] max-w-full rounded-[52px] border-[10px] border-slot bg-page shadow-xl ring-1 ring-edge/40">
      {/* 660px and the 10px border: the same height as the ATM */}
      <div className="flex h-[660px] flex-col overflow-hidden rounded-[42px]">
        <div aria-hidden="true" className="relative flex items-center justify-between px-7 pt-4 text-[14px]/[20px] font-semibold">
          <span>{clockText(new Date(now))}</span>
          <span className="absolute top-4 left-1/2 size-3 -translate-x-1/2 rounded-full bg-slot" />
          <span className="flex items-center gap-1.5">
            {/* Wi-Fi, signal and battery */}
            <svg viewBox="0 0 16 12" className="h-3 w-4 fill-current"><path d="M8 12 0 3.6a11 11 0 0 1 16 0Z" /></svg>
            <svg viewBox="0 0 12 12" className="size-3 fill-current"><path d="M12 0v12H0Z" /></svg>
            <svg viewBox="0 0 22 12" className="h-3 w-[22px] fill-current"><rect width="19" height="12" rx="3" /><rect x="20" y="3.5" width="2" height="5" rx="1" /></svg>
          </span>
        </div>
        <h2 className="px-5 pt-5 text-[26px]/[32px]!">Messages</h2>
        <div className="flex min-h-0 flex-1 flex-col">
          {session.token ? <Thread session={session} now={now} /> : <SignIn notice={session.notice} />}
        </div>
        {/* the home indicator */}
        <span aria-hidden="true" className="mx-auto mt-1 mb-2 h-1 w-30 shrink-0 rounded-full bg-ink" />
      </div>
    </section>
  );
}
