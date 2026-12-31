import { Fragment, useState } from "react";
import { Avatar, Button, Field, LoadMessage, Note, TextButton } from "../shared/controls.jsx";
import { clockText, dayName, longDate } from "../shared/dates.js";
import { Icon } from "../shared/icons.jsx";
import { egp, feeOf } from "../shared/money.js";
import { cleanPhone, phoneText } from "../shared/phone.js";
import { useQuery } from "../shared/query.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { ToAnswer } from "./Home.jsx";
import { capital, firstName, phoneError, walletChange } from "./helpers.js";
import { friendQuery } from "./queries.js";
import { Amount, BackLink, ListRow, LockedButton, Page, PageHead, Panel, SmallButton, Visibility } from "./ui.jsx";
import { useFriendActions } from "./useFriendActions.js";

// ---------- Friends ----------

export function Friends({ app }) {
  const actions = useFriendActions(app);
  const [adding, setAdding] = useState(Boolean(app.place.add));

  return (
    <Page width="normal">
      <div className="flex items-center justify-between gap-4 max-[941px]:justify-end">
        <PageHead title="Friends" isTab />
        <SmallButton look={adding ? "quiet" : "primary"} onClick={() => setAdding(!adding)} aria-expanded={adding}>
          <Icon name={adding ? "close" : "plus"} />{adding ? "Cancel" : "Add friend"}
        </SmallButton>
      </div>
      {actions.error && <Note isBad>{actions.error}</Note>}
      {adding && <AddFriend app={app} actions={actions} onDone={() => setAdding(false)} />}
      <ToAnswer app={app} />
      {app.people
        ? <PeopleLists app={app} actions={actions} />
        : !app.peopleError && <LoadMessage />}
      <MyNumber app={app} />
    </Page>
  );
}

function PeopleLists({ app, actions }) {
  const { friends, sent, blocked } = app.people;
  const { cancel, unblock, isBusy } = actions;

  return (
    <>
      {sent.length > 0 && (
        <section>
          <h2>Sent requests</h2>
          <ul>
            {sent.map((person) => (
              <ListRow key={person.id} picture={<Avatar name={person.name} />} title={person.name} sub={phoneText(person.phone)}>
                <SmallButton disabled={isBusy} onClick={() => cancel(person)}>Cancel</SmallButton>
              </ListRow>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Your friends{friends.length > 0 && ` (${friends.length})`}</h2>
        {friends.length === 0 && <p className="mt-2 text-muted">Add a friend by mobile number.</p>}
        <ul>
          {friends.map((person) => (
            <ListRow key={person.id} picture={<Avatar name={person.name} />} title={person.name} sub={phoneText(person.phone)}
              onClick={() => app.go("friend", { friendId: person.id })}>
              <SmallButton disabled={app.isLocked} onClick={() => app.go("send", { personId: person.id })}>
                {app.isLocked && <Icon name="lock" />} Send<span className="sr-only"> to {firstName(person.name)}</span>
              </SmallButton>
            </ListRow>
          ))}
        </ul>
      </section>

      {blocked.length > 0 && (
        <section>
          <h2>Blocked</h2>
          <ul>
            {blocked.map((person) => (
              <ListRow key={person.id} picture={<Avatar name={person.name} />} title={person.name} sub="Can’t send you money or requests">
                <SmallButton disabled={isBusy} onClick={() => unblock(person)}>Unblock</SmallButton>
              </ListRow>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const RELATION_TEXTS = {
  none: "Is this the right person?",
  friend: "Already your friend",
  sent: "Request sent, waiting for an answer",
  received: "Wants to be your friend",
  blocked: "You blocked this person",
};

function AddFriend({ app, actions, onDone }) {
  const [typed, setTyped] = useState("");
  const [person, setPerson] = useState(null);
  const { run, isBusy, error, setError } = useAction();

  function changeNumber(text) {
    setTyped(text);
    setPerson(null); // the old answer is not about the new number
    setError("");
  }

  function find(event) {
    event.preventDefault();
    const phone = cleanPhone(typed);
    const problem = phoneError(phone, app.user.phone);
    if (problem) setError(problem);
    else if (phone.length < 11) setError("Type all 11 digits of the mobile number");
    else run(async () => setPerson(await api.lookupPerson(phone)));
  }

  async function finish(action) {
    if (await action(person)) onDone();
  }

  const button = (text, onClick, look) => <SmallButton look={look} disabled={actions.isBusy} onClick={onClick}>{text}</SmallButton>;
  const buttons = {
    none: () => button("Add friend", () => finish(actions.add), "primary"),
    friend: () => button("Open", () => app.go("friend", { friendId: person.id })),
    sent: () => button("Cancel request", () => finish(actions.cancel)),
    received: () => button("Accept", () => finish(actions.accept), "primary"),
    blocked: () => button("Unblock", () => finish(actions.unblock)),
  };

  return (
    <Panel className="p-5">
      <form className="grid gap-3" onSubmit={find} noValidate>
        <p className="text-secondary">The website can’t read your phone contacts.</p>
        <Field id="friend-phone" autoFocus disabled={isBusy || actions.isBusy} label="Mobile number" placeholder="0100 000 0000"
          inputMode="tel" value={typed} onChange={changeNumber} error={error} />
        {!person && <Button type="submit" look="quiet" disabled={isBusy}>{isBusy ? "Looking…" : "Find"}</Button>}
        <div aria-live="polite">
          {person && (
            <ul>
              <ListRow picture={<Avatar name={person.name} />} title={person.name} sub={RELATION_TEXTS[person.relation]}>
                {buttons[person.relation]()}
              </ListRow>
            </ul>
          )}
        </div>
      </form>
    </Panel>
  );
}

function MyNumber({ app }) {
  return (
    <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <h2>Your number</h2>
        <p className="font-mono text-[18px]/[24px]">{phoneText(app.user.phone)}</p>
      </div>
      <Button look="quiet" onClick={() => app.copy(app.user.phone, "Your number is copied")}>
        <Icon name="copy" /> Copy my number
      </Button>
    </Panel>
  );
}

// ---------- one friend ----------

export function Friend({ app }) {
  const { friendId } = app.place;
  const { data, error } = useQuery(friendQuery, [friendId]);
  const reload = () => friendQuery.entry([friendId]).reload();

  if (!data) {
    return (
      <Page>
        <div>
          <BackLink label={app.backName} onClick={app.back} />
          <PageHead title="Friend" />
        </div>
        <LoadMessage error={error} onRetry={reload} />
      </Page>
    );
  }

  const { person } = data;
  const name = firstName(person.name);
  const askForMoney = () => app.setSheet({ type: "askMoney", person, onDone: reload });

  return (
    <Page width="normal">
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <div className="flex items-center gap-4">
          <Avatar name={person.name} size="large" />
          <div>
            <PageHead title={person.name} />
            <p className="text-secondary"><span className="font-mono">{phoneText(person.phone)}</span></p>
            <p className="text-muted">Friends since {longDate(new Date(person.since)).replace(/^\d+ /, "")}</p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {app.isLocked ? (
          <>
            <LockedButton>Send money</LockedButton>
            <LockedButton>Ask for money</LockedButton>
          </>
        ) : (
          <>
            <Button onClick={() => app.go("send", { personId: person.id })}><Icon name="send" /> Send money</Button>
            <Button look="quiet" onClick={askForMoney}><Icon name="receive" /> Ask for money</Button>
          </>
        )}
      </div>
      <section className="grid gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2>Shared history</h2>
          {data.payments.length > 0 && <Visibility app={app} />}
        </div>
        <Thread app={app} data={data} name={name} onChange={reload} />
      </section>
      <FriendSettings app={app} person={person} name={name} />
    </Page>
  );
}

// Payments and requests in one list, like a chat: newest first, a new day gets its name.
function Thread({ app, data, name, onChange }) {
  const items = [...data.payments, ...data.requests].sort((a, b) => b.time - a.time);
  if (items.length === 0) return <p className="text-muted">No payments with {name} yet.</p>;

  return (
    <ul className="grid gap-3">
      {items.map((item, index) => {
        const day = dayName(item.time);
        const isNewDay = index === 0 || day !== dayName(items[index - 1].time);
        return (
          <Fragment key={item.ref || `request-${item.id}`}>
            {isNewDay && <li className="text-center text-[13px]/[20px] text-muted">{day}</li>}
            {item.status
              ? <RequestBubble app={app} request={item} name={name} onChange={onChange} />
              : <PaymentBubble app={app} payment={item} name={name} />}
          </Fragment>
        );
      })}
    </ul>
  );
}

const BUBBLE = "grid w-fit min-w-44 max-w-[80%] gap-1 rounded-panel border border-line px-4 py-3 text-[14px]/[20px]";
const side = (isMine) => (isMine ? "justify-self-end bg-raised" : "bg-surface");

function PaymentBubble({ app, payment, name }) {
  // The friend endpoint may return a transfer before the wallet finishes reloading.
  const txn = app.txns.find((row) => row.ref === payment.ref) || { ...payment, feeP: feeOf(payment.amountP) };
  return (
    <li className={`${BUBBLE} ${side(!payment.isReceived)}`}>
      <span className="text-secondary">{payment.isReceived ? `${name} sent` : "You sent"}</span>
      <Amount piastres={walletChange(txn)} isHidden={app.isHidden} />
      <span className="text-muted">{clockText(payment.time)}</span>
    </li>
  );
}

function RequestBubble({ app, request, name, onChange }) {
  const { run, isBusy, error } = useAction();
  const { id, isMine, amountP, note, status, time } = request;
  const waitingText = isMine ? `Waiting for ${name}` : "Waiting for you";

  async function close(action, message) {
    await action(id);
    app.notify(message);
    app.refresh();
    onChange();
  }

  return (
    <li className={`${BUBBLE} ${side(isMine)}`}>
      <span className="text-secondary">{isMine ? "You asked for" : `${name} asked for`}</span>
      <span className="text-[18px]/[24px] font-semibold">{egp(amountP)}</span>
      {note && <p>{note}</p>}
      <span className="text-muted">{status === "waiting" ? waitingText : capital(status)}, {clockText(time)}</span>
      {status === "waiting" && isMine && (
        <TextButton className="justify-self-start" disabled={isBusy}
          onClick={() => run(() => close(api.cancelMoneyRequest, "Request cancelled"))}>
          Cancel request
        </TextButton>
      )}
      {status === "waiting" && !isMine && (
        <div className="flex flex-wrap items-center gap-3">
          <SmallButton look="primary" disabled={app.isLocked} onClick={() => app.go("send", { personId: request.person.id, requestId: request.id })}>
            {app.isLocked && <Icon name="lock" />} Pay
          </SmallButton>
          <TextButton disabled={isBusy} onClick={() => run(() => close(api.declineMoneyRequest, `Declined. ${name} will see that.`))}>
            Decline
          </TextButton>
        </div>
      )}
      {error && <Note isBad>{error}</Note>}
    </li>
  );
}

function FriendSettings({ app, person, name }) {
  // This page is only for friends, so leave it when the friendship ends.
  async function leave(action, message) {
    await action(person.id);
    app.go("friends", {}, { replace: true });
    app.notify(message);
  }

  const askToRemove = () =>
    app.setSheet({
      type: "question",
      title: `Remove ${name}?`,
      text: "Your payments stay in History after you remove this friend.",
      button: "Remove friend",
      onYes: () => leave(api.removeFriend, `${name} removed`),
    });

  const askToBlock = () =>
    app.setSheet({
      type: "question",
      title: `Block ${name}?`,
      text: "They won’t be able to send you money or requests.",
      button: "Block",
      onYes: () => leave(api.blockPerson, `${name} blocked`),
    });

  return (
    <div className="flex flex-wrap gap-6">
      <TextButton onClick={askToRemove}>Remove friend</TextButton>
      <TextButton className="text-error" onClick={askToBlock}>Block {name}</TextButton>
    </div>
  );
}
