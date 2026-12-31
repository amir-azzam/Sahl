import { Avatar, Button, LoadMessage, Note, TextButton } from "../shared/controls.jsx";
import { clockText, dayName, shortDate, whenText } from "../shared/dates.js";
import { Icon } from "../shared/icons.jsx";
import { amountText, egp } from "../shared/money.js";
import { phoneText } from "../shared/phone.js";
import { usePoll } from "../shared/poll.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { BalanceChart } from "./BalanceChart.jsx";
import { capital, firstName, groupByDay, isLive, weekBalances } from "./helpers.js";
import { depositPoll } from "./queries.js";
import { Seal } from "./Seal.jsx";
import { ListRow, Panel, SmallButton, TxnList, Visibility } from "./ui.jsx";
import { useFriendActions } from "./useFriendActions.js";

export function Home({ app }) {
  const pending = app.deposits?.filter((deposit) => deposit.status === "pending") || [];
  usePoll(depositPoll, pending.length > 0);

  return (
    <div className="min-[1061px]:grid min-[1061px]:min-h-screen min-[1061px]:grid-cols-[minmax(0,1fr)_340px] min-[1240px]:grid-cols-[minmax(0,1fr)_412px]">
      {/* On a phone the spaces are set one by one, so three activity rows end above the tab bar. */}
      <div className="mx-auto grid w-full max-w-[860px] content-start gap-10 px-12 py-10 max-[1240px]:px-8 max-[941px]:gap-0 max-[941px]:px-5 max-[941px]:pt-0 max-[941px]:pb-0">
        {app.user.notifications.length > 0 && <div className="grid gap-3"><Notices app={app} /></div>}
        <Balance app={app} />
        {/* on a phone the chart comes before the actions */}
        {!app.isHidden && (
          <div className="order-2 max-[941px]:order-none max-[941px]:mt-0.5">
            <BalanceChart days={weekBalances(app.txns, app.user.balanceP)} isTight={app.user.notifications.length > 0} />
          </div>
        )}
        <div className={`grid gap-4 ${app.user.notifications.length > 0 ? "max-[941px]:mt-3" : "max-[941px]:mt-4"}`}>
          <Actions app={app} />
          <Services app={app} />
        </div>
      </div>
      <Activity app={app} pending={pending} />
    </div>
  );
}

// ---------- notices about the account ----------

const NOTICE_LOOKS = {
  warning: ["border-warning-line bg-warning", "text-on-warning"],
  info: ["border-line bg-surface", "text-secondary"],
  error: ["border-error/42 bg-error/5", "text-error"],
};
const ACTION_NAMES = { view_status: "View status", upload_id: "Upload National ID" };

function Notices({ app }) {
  return app.user.notifications.map((notice) => <Notice key={notice.id} app={app} notice={notice} />);
}

function Notice({ app, notice }) {
  const [box, tone] = NOTICE_LOOKS[notice.level] || NOTICE_LOOKS.info;
  const icon = app.isLocked ? "lock" : notice.level === "error" ? "alert" : "id";

  return (
    <aside className={`flex items-center gap-4 rounded-2xl border p-4 pl-5 max-[941px]:gap-2.5 max-[941px]:rounded-[18px] max-[941px]:px-3 max-[941px]:py-[9px] ${box} ${app.isLocked ? "max-[941px]:flex-wrap" : ""}`}>
      <Icon name={icon} className={`size-5 self-center ${app.isLocked ? "max-[941px]:self-start" : ""} ${tone}`} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold max-[941px]:hidden">{notice.title}</p>
        <p className="max-w-[52ch] text-[14px]/[20px] text-secondary max-[941px]:hidden">{notice.text}</p>
        <p className="text-[14px]/[20px] font-semibold min-[941px]:hidden">{notice.short_title || notice.title}</p>
        <p className="text-[13px]/[18px] text-secondary min-[941px]:hidden">{notice.short_text || notice.text}</p>
      </div>
      {notice.actions?.map((action) => (
        <Button key={action} look={app.isLocked ? "primary" : "quiet"} onClick={() => app.go("kyc")}
          className={app.isLocked ? "max-[941px]:w-full" : "max-[941px]:min-h-11 max-[941px]:px-3 max-[941px]:text-[13px]!"}>
          {action === "upload_id" && !app.isLocked ? (
            <>
              <span className="max-[941px]:hidden">{ACTION_NAMES[action]}</span>
              <span className="min-[941px]:hidden">Upload</span>
            </>
          ) : (
            ACTION_NAMES[action] || "Open"
          )}
        </Button>
      ))}
    </aside>
  );
}

// ---------- balance ----------

function Balance({ app }) {
  const { isHidden, user } = app;
  // The seal needs clear space, so a balance of a million or more has none.
  const hasSeal = user.balanceP < 100000000;

  return (
    <section className="@container relative max-[941px]:mt-3">
      {hasSeal && (
        // The mask opens the center, where the lines meet. One firm ring frames the faint petals.
        <svg viewBox="-106 -106 212 212" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7"
          className="pointer-events-none absolute top-[11px] right-0 hidden size-26 text-rosette [mask:radial-gradient(closest-side,rgb(0_0_0/0.35)_8%,#000_32%)] min-[941px]:@min-[661px]:block">
          <Seal frameClass="stroke-accent/46 [stroke-width:1.6]" />
        </svg>
      )}
      <div className="flex min-h-9 items-center gap-3.5 max-[941px]:min-h-11 max-[941px]:gap-2">
        <h1 tabIndex={-1} className="text-[15px]/[24px]! font-medium! tracking-normal! text-secondary max-[941px]:text-[14px]/[20px]!">Wallet balance</h1>
        <Visibility app={app} />
      </div>
      <p className="mt-1 -ml-[3px] flex items-baseline gap-3 font-semibold tracking-[-0.02em] whitespace-nowrap max-[941px]:mt-0 max-[941px]:-ml-0.5 max-[941px]:gap-2">
        <span className="text-[44px]/[52px] max-[381px]:text-[38px]/[46px] min-[941px]:text-[56px]/[68px] min-[941px]:@min-[661px]:text-[72px]/[84px]">
          {isHidden ? (
            <>
              <span aria-hidden="true" className="text-[0.72em] tracking-[0.06em] max-[941px]:text-[34px] max-[381px]:text-[28px]">••••••</span>
              <span className="sr-only">hidden</span>
            </>
          ) : (
            amountText(user.balanceP)
          )}
        </span>
        <span className="text-[22px]/[28px] font-medium tracking-normal text-secondary max-[941px]:text-[18px]/[24px] max-[381px]:text-[16px]">EGP</span>
      </p>
    </section>
  );
}

// ---------- the four actions and the services ----------

// Desktop: the button is the surface. Phone: the round picture is the surface and the label is under it.
const ACTION_LOOKS = {
  filled: ["bg-fill text-on-fill hover:bg-hover max-[941px]:text-ink", "max-[941px]:bg-fill max-[941px]:text-on-fill"],
  plain: ["bg-raised", "max-[941px]:bg-raised"],
  open: ["bg-open", "max-[941px]:bg-open"],
  locked: ["border border-line text-locked max-[941px]:border-0", "max-[941px]:border max-[941px]:border-line"],
};

function Actions({ app }) {
  const lockedOr = (look) => (app.isLocked ? "locked" : look);
  const stillOpen = app.isLocked ? "open" : "plain";
  const actions = [
    ["Send", "send", lockedOr("filled"), () => app.go("send")],
    ["Receive", "receive", stillOpen, () => app.setSheet({ type: "receive" })],
    ["Deposit", "deposit", lockedOr("plain"), () => app.go("cashin")],
    ["Withdraw", "withdraw", stillOpen, () => app.go("cashout")],
  ];

  return (
    <div className="grid grid-cols-4 gap-3 max-[941px]:flex max-[941px]:justify-between">
      {actions.map(([label, icon, look, open]) => (
        <button key={label} type="button" onClick={open} disabled={look === "locked"}
          className={`flex h-13 items-center justify-center gap-2 rounded-control font-semibold transition enabled:active:scale-98 max-[941px]:h-auto max-[941px]:min-w-18 max-[941px]:flex-col max-[941px]:bg-transparent! max-[941px]:text-[13px]/[16px] max-[941px]:font-medium max-[941px]:first:-ml-2.5 max-[941px]:last:-mr-1.5 ${ACTION_LOOKS[look][0]}`}>
          <span className={`grid place-items-center max-[941px]:size-13 max-[941px]:rounded-full ${ACTION_LOOKS[look][1]}`}>
            <Icon name={look === "locked" ? "lock" : icon} />
          </span>
          {label}
        </button>
      ))}
    </div>
  );
}

const SERVICES = [
  { page: "bill", icon: "bills", label: "Bills" },
  { page: "tuition", icon: "tuition", label: "Tuition" },
  { page: "recharge", icon: "phone", label: "Recharge" },
  { page: "card", icon: "card", label: "Card" },
];

function Services({ app }) {
  return (
    <div className="grid grid-cols-4 gap-3 max-[941px]:grid-cols-3 max-[941px]:gap-2">
      {SERVICES.map(({ page, icon, label }) => {
        const isCard = page === "card";
        const isLocked = app.isLocked && (!isCard || !isLive(app.card));
        return (
          <button key={page} type="button" onClick={() => app.go(page)} disabled={isLocked}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-control font-medium enabled:hover:bg-raised max-[941px]:gap-1.5 max-[941px]:rounded-full max-[941px]:text-[13px] ${isLocked ? "border border-line text-locked min-[941px]:border-transparent" : "max-[941px]:bg-raised"} ${isCard ? "max-[941px]:hidden" : ""}`}>
            <Icon name={isLocked ? "lock" : icon} /> {label}
          </button>
        );
      })}
    </div>
  );
}

// ---------- the activity column ----------

function Activity({ app, pending }) {
  const days = groupByDay(app.txns.slice(0, 8), app.user.balanceP);

  return (
    <div className="grid content-start gap-8 border-line bg-surface px-8 py-10 max-[1240px]:px-6 min-[1061px]:border-l max-[1061px]:mx-auto max-[1061px]:w-full max-[1061px]:max-w-[860px] max-[1061px]:bg-page max-[1061px]:px-12 max-[941px]:gap-6 max-[941px]:px-5 max-[941px]:pt-4 max-[941px]:pb-4">
      <ToAnswer app={app} />
      <section className="grid gap-4 max-[941px]:gap-2">
        <div className="flex items-center justify-between gap-4">
          <h2>Recent activity</h2>
          <TextButton className="max-[941px]:-my-2.5" onClick={() => app.go("history")}>View all</TextButton>
        </div>
        {app.depositsError && <Note isBad>{app.depositsError}</Note>}
        {pending.length > 0 && (
          <ul>
            {pending.map((deposit) => (
              <ListRow key={deposit.id} picture={<Avatar icon="clock" />} title="Deposit" sub="Pending bank approval"
                end={<span className="text-[15px]/[20px] font-semibold whitespace-nowrap text-muted">{app.isHidden ? "" : egp(deposit.netP)}</span>}
                onClick={() => app.go("cashin", { depositId: deposit.id })} />
            ))}
          </ul>
        )}
        {days.length === 0 && <p className="text-muted">No transactions yet.</p>}
        {days.map((day) => (
          <div key={day.key} className="max-[941px]:[&+&]:mt-3">
            <p className="flex justify-between gap-4 text-[13px]/[20px] text-muted">
              <span>{dayName(day.date)}</span>
              {!app.isHidden && <span className="max-[941px]:hidden">Balance {egp(day.closingP)}</span>}
            </p>
            <TxnList app={app} list={day.txns} />
          </div>
        ))}
      </section>
      <QuickSend app={app} />
    </div>
  );
}

function QuickSend({ app }) {
  const friends = app.people?.friends.slice(0, 4) || [];
  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2>Send to a friend</h2>
        <TextButton onClick={() => app.go("friends")}>Friends</TextButton>
      </div>
      <div className="flex flex-wrap gap-2">
        {friends.map((friend) => (
          <button key={friend.id} type="button" disabled={app.isLocked} onClick={() => app.go("send", { personId: friend.id })}
            className="grid w-18 justify-items-center gap-1.5 rounded-control py-2 text-[13px]/[20px] font-medium enabled:hover:bg-raised disabled:text-locked">
            <Avatar name={friend.name} icon={app.isLocked ? "lock" : ""} />
            <span><span className="sr-only">Send to </span>{firstName(friend.name)}</span>
          </button>
        ))}
        {app.people && !friends.length && (
          <TextButton onClick={() => app.go("friends", { add: true })}><Icon name="plus" /> Add friend</TextButton>
        )}
      </div>
    </section>
  );
}

// ---------- requests to answer ----------

// Money requests to pay and friend requests. Only there when somebody waits for an answer.
export function ToAnswer({ app }) {
  if (app.peopleError) return <LoadMessage error={app.peopleError} onRetry={app.refresh} />;
  if (!app.people || !app.requests) return null;
  const toPay = app.requests.filter((request) => !request.isMine && request.status === "waiting");
  const asking = app.people.received;
  if (!toPay.length && !asking.length) return null;

  return (
    <section className="grid gap-3">
      <h2>Waiting for you</h2>
      {toPay.map((request) => <MoneyRequest key={request.id} app={app} request={request} />)}
      {asking.map((person) => <FriendRequest key={person.id} app={app} person={person} />)}
    </section>
  );
}

function RequestCard({ person, title, sub, error, children }) {
  return (
    <Panel className="flex gap-3.5 p-4">
      <Avatar name={person.name} />
      <div className="grid min-w-0 flex-1 gap-2">
        <div>
          <h3 className="text-[15px]/[20px]!">{title}</h3>
          <p className="text-[13px]/[20px] text-muted">{sub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">{children}</div>
        {error && <Note isBad>{error}</Note>}
      </div>
    </Panel>
  );
}

function MoneyRequest({ app, request }) {
  const { person, amountP, note, time } = request;
  const { run, isBusy, error } = useAction();

  async function decline() {
    await api.declineMoneyRequest(request.id);
    app.notify(`Declined. ${firstName(person.name)} will see that.`);
    app.refresh();
  }

  return (
    <RequestCard person={person} error={error} title={`${firstName(person.name)} asked for ${egp(amountP)}`}
      sub={note ? `${note}, ${shortDate(time)} at ${clockText(time)}` : capital(whenText(time))}>
      <SmallButton disabled={app.isLocked} onClick={() => app.go("send", { personId: person.id, requestId: request.id })}>
        {app.isLocked && <Icon name="lock" />} Pay
      </SmallButton>
      <TextButton disabled={isBusy} onClick={() => run(decline)}>Decline</TextButton>
    </RequestCard>
  );
}

function FriendRequest({ app, person }) {
  const { accept, decline, isBusy, error } = useFriendActions(app);

  return (
    <RequestCard person={person} error={error} title={`${person.name} wants to be friends`} sub={phoneText(person.phone)}>
      <SmallButton disabled={isBusy} onClick={() => accept(person)}>Accept</SmallButton>
      <TextButton disabled={isBusy} onClick={() => decline(person)}>Decline</TextButton>
    </RequestCard>
  );
}
