import { useState } from "react";
import { Avatar, Button, Field, LoadMessage, Note } from "../shared/controls.jsx";
import { Icon } from "../shared/icons.jsx";
import { egp, feeOf } from "../shared/money.js";
import { cleanPhone, phoneText } from "../shared/phone.js";
import { useQuery } from "../shared/query.js";
import * as api from "./api.js";
import { AmountForm, Checkout, NotEnough } from "./Checkout.jsx";
import { findSendTarget, firstName, isNameHidden, moneyRows, phoneError } from "./helpers.js";
import { lookupQuery } from "./queries.js";
import { BackLink, ListRow, Page, PageHead, Panel, SendSteps } from "./ui.jsx";
import { rememberPerson, seenPerson } from "./uiState.js";

// First who, then how much. app.place has only ids. The person is looked up from them, so the name
// on the screen and the phone that gets the money are always the same person.
export function Send({ app }) {
  const { personId, requestId } = app.place;
  const { person, request, isLoading } = findSendTarget(app.place, {
    people: app.people, requests: app.requests, seen: seenPerson(personId),
  });
  if ((personId || requestId) && isLoading) {
    return (
      <Page>
        <PageHead title="Send money" />
        <LoadMessage error={app.peopleError} onRetry={app.refresh} />
      </Page>
    );
  }
  return (
    <Page>
      <div>
        {(!person || request) && <BackLink label={app.backName} onClick={app.back} />}
        {person && !request && <BackLink label="Recipient" onClick={() => app.go("send", {}, { replace: true })} />}
        <PageHead title="Send money" />
      </div>
      <SendSteps current={app.sheet?.type === "pin" ? "PIN" : person ? "Amount" : "Recipient"} />
      {!person ? <ChoosePerson app={app} /> : request
        ? <PayRequest app={app} person={person} request={request} />
        : <ChooseAmount app={app} person={person} />}
    </Page>
  );
}

const nameAndPhone = (person) => (
  <>{person.name}<br /><span className="font-mono font-normal text-secondary">{phoneText(person.phone)}</span></>
);

// ---------- 1. who ----------

function ChoosePerson({ app }) {
  const [typed, setTyped] = useState("");
  const friends = app.people?.friends || [];
  const text = typed.trim();
  const isPhone = /^[+\d٠-٩]/.test(text);
  const matches = friends.filter((friend) => friend.name.toLowerCase().includes(text.toLowerCase()));

  // Replace: Back should leave Send, not walk through its steps.
  const choose = (person) => {
    rememberPerson(person);
    app.go("send", { personId: person.id }, { replace: true });
  };

  return (
    <>
      <div className="grid gap-4">
        <Field id="who" label="Mobile number or friend’s name" placeholder="0100 000 0000" value={typed} onChange={setTyped} />
        {isPhone && <PhoneAnswer app={app} phone={cleanPhone(text)} onChoose={choose} />}
      </div>
      {!isPhone && (
        <section className="grid gap-2">
          <h2>Friends</h2>
          {app.people
            ? <FriendList friends={matches} hasFriends={friends.length > 0} onChoose={choose} />
            : <LoadMessage error={app.peopleError} onRetry={app.refresh} />}
        </section>
      )}
    </>
  );
}

function FriendList({ friends, hasFriends, onChoose }) {
  if (friends.length === 0) {
    return <p className="text-muted">{hasFriends ? "Try their mobile number instead." : "Enter a mobile number to send money."}</p>;
  }
  return (
    <ul>
      {friends.map((friend) => (
        <ListRow key={friend.id} picture={<Avatar name={friend.name} />} title={friend.name} sub={phoneText(friend.phone)}
          end={<Icon name="next" />} onClick={() => onChoose(friend)} />
      ))}
    </ul>
  );
}

function PersonBox({ person, text = phoneText(person.phone) }) {
  return (
    <Panel className="flex items-center gap-3.5 p-4">
      <Avatar name={person.name} />
      <p className="grid min-w-0">
        <span className="truncate font-semibold">{person.name}</span>
        <span className="text-[13px]/[20px] text-muted">{text}</span>
      </p>
    </Panel>
  );
}

// Asks Django for the name as soon as the number is complete.
function PhoneAnswer({ app, phone, onChoose }) {
  const problem = phoneError(phone, app.user.phone);
  const isComplete = phone.length === 11 && !problem;
  const { data: person, error } = useQuery(lookupQuery, isComplete ? [phone] : null);

  function content() {
    if (problem) return <Note isBad>{problem}</Note>;
    if (!isComplete) return <p className="text-muted">{11 - phone.length} more {phone.length === 10 ? "digit" : "digits"}</p>;
    if (error) return <Note isBad>{error}</Note>;
    if (!person) return <p className="text-muted">Checking the name…</p>;
    if (person.relation === "blocked") return <Note isBad>Unblock this person in Friends first.</Note>;
    return (
      <div className="grid gap-3">
        <PersonBox person={person} text={isNameHidden(person) ? "Check the number before sending." : "Is this the right person?"} />
        <Button onClick={() => onChoose(person)}>Continue to amount</Button>
      </div>
    );
  }

  return <div aria-live="polite">{content()}</div>;
}

// ---------- 2. how much ----------

function ChooseAmount({ app, person }) {
  const getPayment = (amountP) => ({
    title: "Confirm payment",
    rows: [["To", nameAndPhone(person)], ...moneyRows(amountP)],
    button: `Pay ${egp(amountP + feeOf(amountP))}`,
    send: () => api.sendMoney(person.phone, amountP),
    doneTitle: "Money sent",
    person,
  });

  return (
    <AmountForm app={app} chips={[50, 100, 200, 500]} getPayment={getPayment} isNested
      notPaidText={`Nothing was sent to ${person.name}.`}>
      <PersonBox person={person} />
    </AmountForm>
  );
}

// ---------- or: pay a friend who asked ----------

function PayRequest({ app, person, request }) {
  const { id, amountP, note } = request;
  const [isShort, setIsShort] = useState(false);
  const rows = [["To", nameAndPhone(person)], ...moneyRows(amountP)];

  if (isShort) {
    return (
      <NotEnough app={app} isNested text={`Nothing was sent to ${person.name}.`} totalP={amountP + feeOf(amountP)}
        button="Back to the request" onBack={() => setIsShort(false)} />
    );
  }

  const pay = () =>
    app.askToPay({
      title: "Confirm payment",
      rows,
      button: `Pay ${egp(amountP + feeOf(amountP))}`,
      checksPin: true, // this URL checks the PIN itself
      send: (pin) => api.payMoneyRequest(id, pin),
      doneTitle: "Money sent",
      person,
      onNotEnough: () => setIsShort(true),
    });

  return (
    <Checkout app={app} rows={moneyRows(amountP)} button="Continue to PIN" isReady onContinue={pay}>
      <PersonBox person={person} />
      <div>
        <p>{firstName(person.name)} asked for this payment.</p>
        {note && <p className="text-secondary">{note}</p>}
      </div>
    </Checkout>
  );
}

