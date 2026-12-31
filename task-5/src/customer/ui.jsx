// Pieces that several customer screens share.
import { Avatar, Button, TextButton } from "../shared/controls.jsx";
import { clockText, dayName, shortDate } from "../shared/dates.js";
import { Icon } from "../shared/icons.jsx";
import { egp, HIDDEN_MONEY, signed } from "../shared/money.js";
import { txnInfo, walletChange } from "./helpers.js";

// ---------- page frame ----------

const WIDTHS = { narrow: "max-w-[560px]", normal: "max-w-[760px]", wide: "max-w-[1100px]" };

export function Page({ width = "narrow", className = "", as: Tag = "div", ...props }) {
  return (
    <Tag className={`mx-auto grid w-full content-start gap-8 px-10 py-14 max-[941px]:gap-6 max-[941px]:px-5 max-[941px]:py-3 ${WIDTHS[width]} ${className}`} {...props} />
  );
}

export function BackLink({ label, onClick }) {
  return (
    <TextButton className="-ml-0.5 mb-2 no-underline text-secondary" onClick={onClick}>
      <Icon name="back" /> {label}
    </TextButton>
  );
}

// tabIndex lets the app move the focus to the title when the page changes.
// isTab: on a phone the top line shows this title, so the page does not repeat it.
export function PageHead({ title, sub, isTab = false }) {
  return (
    <div className={isTab ? "max-[941px]:sr-only" : ""}>
      <h1 tabIndex={-1}>{title}</h1>
      {sub && <p className="mt-2 text-secondary">{sub}</p>}
    </div>
  );
}

// ---------- money ----------

export function Money({ piastres, isHidden }) {
  if (!isHidden) return egp(piastres);
  return (
    <>
      <span aria-hidden="true">{HIDDEN_MONEY}</span>
      <span className="sr-only">hidden</span>
    </>
  );
}

// The quiet pill beside a balance: Show asks for the PIN, Hide hides at once.
export function Visibility({ app }) {
  return (
    <button type="button" onClick={app.isHidden ? app.askToShowMoney : app.hideMoney}
      className="relative isolate inline-flex h-11 shrink-0 items-center gap-1.5 pr-3.5 pl-3 text-[14px]/[20px] font-semibold text-secondary before:absolute before:inset-x-0 before:inset-y-1 before:-z-10 before:rounded-full before:bg-raised hover:text-ink max-[941px]:before:inset-y-[3px]">
      <Icon name={app.isHidden ? "eye" : "hide"} className="size-4.5" /> {app.isHidden ? "Show" : "Hide"}
    </button>
  );
}

export function Amount({ piastres, isHidden, className = "" }) {
  const look = piastres > 0 ? "text-credit" : "text-ink";
  return (
    <span className={`text-[15px]/[20px] font-semibold whitespace-nowrap ${isHidden ? "text-muted" : look} ${className}`}>
      {isHidden ? <Money isHidden /> : signed(piastres)}
    </span>
  );
}

// ---------- rows ----------

export const Panel = ({ className = "", ...props }) => (
  <div className={`rounded-panel border border-line bg-surface ${className}`} {...props} />
);

// A person or thing in a list. end: something on the right. children: buttons on the right.
export function ListRow({ picture, title, sub, subClass = "", end, onClick, children }) {
  const text = (
    <>
      {picture}
      <span className="grid min-w-0 flex-1 text-left">
        <span className="truncate text-[15px]/[20px] font-semibold">{title}</span>
        {sub && <span className={`truncate text-[13px]/[20px] text-muted ${subClass}`}>{sub}</span>}
      </span>
      {end}
    </>
  );
  return (
    <li className="flex items-center gap-3">
      {onClick ? (
        <button type="button" onClick={onClick} className="-mx-2 flex min-h-16 max-[941px]:min-h-15 min-w-0 flex-1 items-center gap-3.5 rounded-control px-2 hover:bg-raised/60">{text}</button>
      ) : (
        <div className="flex min-h-16 min-w-0 flex-1 items-center gap-3.5">{text}</div>
      )}
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </li>
  );
}

export const SmallButton = ({ look = "quiet", ...props }) => (
  <Button look={look} className="min-h-11! px-4! text-[14px]!" {...props} />
);

export function TxnList({ app, list, showDate = false }) {
  if (list.length === 0) return <p className="py-3 text-muted">No transactions yet.</p>;
  return (
    <ul>
      {list.map((txn) => <TxnRow key={txn.id} app={app} txn={txn} showDate={showDate} />)}
    </ul>
  );
}

function TxnRow({ app, txn, showDate }) {
  const { icon, title, verb } = txnInfo(txn);
  const day = showDate ? ` ${dayName(txn.time) === shortDate(txn.time) ? "on " : ""}${dayName(txn.time)}` : "";
  return (
    <ListRow
      picture={<Avatar name={title} icon={icon} />}
      title={title}
      sub={`${verb}${day} at ${clockText(txn.time)}`}
      end={<Amount piastres={walletChange(txn)} isHidden={app.isHidden} />}
      onClick={() => app.setSheet({ type: "receipt", txn })}
    />
  );
}

export function SendSteps({ current }) {
  return (
    <ol className="flex gap-6 text-[14px]/[20px] text-muted">
      {["Recipient", "Amount", "PIN"].map((label) => (
        <li key={label} aria-current={current === label ? "step" : undefined}
          className="aria-[current=step]:font-semibold aria-[current=step]:text-ink">{label}</li>
      ))}
    </ol>
  );
}

// A locked service, with the reason.
export function LockedButton({ children, className = "" }) {
  return (
    <Button look="quiet" disabled className={className}>
      <Icon name="lock" /> {children}
    </Button>
  );
}
