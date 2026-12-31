import { useState } from "react";
import { Button, Field, LoadMessage, Note, Rows, Segmented, SelectField, TextButton, Avatar } from "../shared/controls.jsx";
import { CodeInput } from "../shared/CodeInput.jsx";
import { Icon } from "../shared/icons.jsx";
import { egp, feeOf } from "../shared/money.js";
import { digitsOnly, phoneText } from "../shared/phone.js";
import { useQuery } from "../shared/query.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { AmountForm, Checkout, NotEnough } from "./Checkout.jsx";
import { createLatest, matchingQuote, moneyRows } from "./helpers.js";
import { companiesQuery, placesQuery } from "./queries.js";
import { BackLink, ListRow, Page, PageHead, Panel } from "./ui.jsx";
import { useFriendActions } from "./useFriendActions.js";

// ---------- recharge and tuition ----------

export function Recharge({ app }) {
  const line = phoneText(app.user.phone);
  const getRows = (amountP) => [
    ["Credit you get (70%)", amountP ? egp(Math.floor((amountP * 7 + 5) / 10)) : "–"],
    ...moneyRows(amountP),
  ];

  return (
    <AmountForm app={app} title="Mobile recharge" chips={[50, 100, 200]} getRows={getRows}
      getPayment={(amountP) => ({
        title: "Confirm recharge",
        rows: [["Mobile number", line], ...getRows(amountP)],
        button: `Pay ${egp(amountP + feeOf(amountP))}`,
        send: () => api.recharge(amountP),
        doneTitle: "Recharge done",
      })}>
      <Field id="line" label="Mobile number" value={line} disabled />
    </AmountForm>
  );
}

export function Tuition({ app }) {
  const { data: places, error } = useQuery(placesQuery);
  const [kind, setKind] = useState("College");
  const [placeId, setPlaceId] = useState("");
  const [studentId, setStudentId] = useState("");
  const place = places?.find((item) => item.id === Number(placeId));

  function changeKind(nextKind) {
    setKind(nextKind);
    setPlaceId("");
  }

  const getRows = (amountP) => [
    ["To", place?.name || "–"],
    ["Student ID", studentId || "–"],
    ...moneyRows(amountP),
  ];

  return (
    <AmountForm app={app} title="Tuition"
      missing={(!place && `Choose a ${kind.toLowerCase()} first`) || (!studentId && "Enter the student ID first") || ""}
      getRows={getRows}
      getPayment={(amountP) => ({
        title: "Confirm tuition",
        rows: getRows(amountP),
        button: `Pay ${egp(amountP + feeOf(amountP))}`,
        send: () => api.payTuition(place.id, studentId, amountP),
        doneTitle: "Tuition paid",
      })}>
      <Segmented label="School or college" value={kind} onChange={changeKind} options={[["College", "College"], ["School", "School"]]} />
      {places ? (
        <SelectField id="place" label={kind} value={placeId} onChange={setPlaceId}>
          <option value="">Choose…</option>
          {places.filter((item) => item.kind === kind).map((item) => (
            <option key={item.id} value={item.id}>{item.name}</option>
          ))}
        </SelectField>
      ) : (
        <LoadMessage error={error} onRetry={() => placesQuery.reload()} />
      )}
      <Field id="student" label="Student ID" placeholder="20231187" inputMode="numeric" value={studentId}
        onChange={(text) => setStudentId(digitsOnly(text).slice(0, 30))} />
    </AmountForm>
  );
}

// ---------- bills: choose a company, enter the number, pay ----------

const BILL_ICONS = { Electricity: "bolt", Water: "drop", Gas: "flame", Internet: "wifi" };

export function Bill({ app }) {
  const [company, setCompany] = useState(null);
  const [account, setAccount] = useState("");
  const [quote, setQuote] = useState(null); // { companyId, accountNumber, amountP, feeP }
  const [lookups] = useState(createLatest);
  const bill = matchingQuote(quote, company?.id, account);

  function forgetQuote() {
    lookups.cancel();
    setQuote(null);
  }

  function chooseCompany(nextCompany) {
    forgetQuote();
    setCompany(nextCompany);
    setAccount("");
  }

  function changeAccount(number) {
    forgetQuote();
    setAccount(number);
  }

  // A late answer, or a late error, is about another bill: drop it.
  async function findBill() {
    const isNewest = lookups.next();
    const asked = { companyId: company.id, accountNumber: account };
    try {
      const amounts = await api.checkBill(company, account);
      if (isNewest()) setQuote({ ...asked, ...amounts });
    } catch (error) {
      if (isNewest()) throw error;
    }
  }

  if (!company) return <ChooseCompany app={app} onChoose={chooseCompany} />;
  if (!bill) {
    return (
      <FindBill key={company.id} company={company} myPhone={app.user.phone} account={account}
        setAccount={changeAccount} onFind={findBill} onBack={() => chooseCompany(null)} />
    );
  }
  return <PayBill app={app} company={company} account={bill.accountNumber} bill={bill} onBack={forgetQuote} />;
}

function ChooseCompany({ app, onChoose }) {
  const { data: companies, error } = useQuery(companiesQuery);

  return (
    <Page>
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <PageHead title="Pay a bill" sub="Choose who sent you the bill." />
      </div>
      {companies ? (
        <ul>
          {companies.map((item) => (
            <ListRow key={item.id} picture={<Avatar name={item.name} icon={BILL_ICONS[item.category] || "bills"} />}
              title={item.name} sub={item.category} end={<Icon name="next" />} onClick={() => onChoose(item)} />
          ))}
        </ul>
      ) : (
        <LoadMessage error={error} onRetry={() => companiesQuery.reload()} />
      )}
    </Page>
  );
}

function FindBill({ company, myPhone, account, setAccount, onFind, onBack }) {
  const { run, isBusy, error } = useAction();
  const isReady = Boolean(company.uses_phone || account);

  function submit(event) {
    event.preventDefault();
    if (isReady) run(onFind);
  }

  return (
    <Page as="form" onSubmit={submit} noValidate>
      <div>
        <BackLink label="Companies" onClick={onBack} />
        <PageHead title={company.name} sub={company.uses_phone ? "We look up the bill linked to your number." : "The number is on your paper bill."} />
      </div>
      {company.uses_phone ? (
        <Field id="account" label="Your number" value={phoneText(myPhone)} disabled />
      ) : (
        <Field id="account" label={company.id_label} inputMode="numeric" value={account}
          onChange={(text) => setAccount(digitsOnly(text).slice(0, 20))} />
      )}
      {error && <Note isBad>{error}</Note>}
      <Button type="submit" isReady={isReady} disabled={isBusy}>{isBusy ? "Looking…" : "Find bill"}</Button>
    </Page>
  );
}

function PayBill({ app, company, account, bill, onBack }) {
  const [isShort, setIsShort] = useState(false);
  const { amountP, feeP } = bill;
  const number = company.uses_phone ? phoneText(app.user.phone) : account;
  const rows = [["To", company.name], ["Number", number], ...moneyRows(amountP, "Bill", feeP)];

  if (amountP === 0) {
    return (
      <Page>
        <div>
          <BackLink label={company.name} onClick={onBack} />
          <PageHead title="No bill to pay" sub={`${company.name} has no open bill for ${number}.`} />
        </div>
      </Page>
    );
  }
  if (isShort) {
    return <NotEnough app={app} text="The bill was not paid." totalP={amountP + feeP} button="Back to the bill" onBack={() => setIsShort(false)} />;
  }

  const pay = () =>
    app.askToPay({
      title: "Confirm bill",
      rows,
      button: `Pay ${egp(amountP + feeP)}`,
      send: () => api.payBill(company, account),
      doneTitle: "Bill paid",
      onNotEnough: () => setIsShort(true),
    });

  return (
    <Checkout app={{ backName: company.name, back: onBack }} title="Bill found" sub={`${company.category} bill from ${company.name}`}
      rows={rows} button={`Pay ${egp(amountP + feeP)}`} isReady onContinue={pay} />
  );
}

// ---------- change PIN ----------

export function ChangePin({ app }) {
  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [repeatPin, setRepeatPin] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const isDifferent = repeatPin.length === 4 && newPin !== repeatPin;
  const isReady = oldPin.length === 4 && newPin.length === 4 && newPin === repeatPin;

  function changeOldPin(pin) {
    setOldPin(pin);
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (!isReady) return;
    const isSaved = await run(() => api.changePin(oldPin, newPin));
    if (!isSaved) return setOldPin("");
    app.notify("PIN changed");
    app.back();
  }

  return (
    <Page as="form" onSubmit={submit} noValidate>
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <PageHead title="Change PIN" sub="Use 4 digits you don’t use anywhere else." />
      </div>
      <CodeInput id="old-pin" label="PIN you use now" length={4} isSecret value={oldPin} onChange={changeOldPin} error={error} />
      <CodeInput id="new-pin" label="New PIN" length={4} isSecret value={newPin} onChange={setNewPin} />
      <CodeInput id="repeat-pin" label="New PIN again" length={4} isSecret value={repeatPin} onChange={setRepeatPin}
        error={isDifferent ? "The two new PINs are not the same" : ""} />
      <Button type="submit" isReady={isReady} disabled={isBusy}>Save new PIN</Button>
    </Page>
  );
}

// ---------- the page after a payment ----------

export function Done({ app, inDialog = false }) {
  const { title, rows, ref, amountP, person } = app.outcome;
  const { add, isBusy, error } = useFriendActions(app);
  const [isAsked, setIsAsked] = useState(false);

  async function addFriend() {
    if (await add(person)) setIsAsked(true);
  }

  const content = (
    <>
      {inDialog ? <Rows rows={rows} /> : <Panel className="p-5"><Rows rows={rows} /></Panel>}
      {person?.relation === "none" && !isAsked && (
        <div className="grid gap-3">
          <Button look="quiet" disabled={isBusy} onClick={addFriend}>Add friend</Button>
          {error && <Note isBad>{error}</Note>}
        </div>
      )}
      <div className="grid justify-items-center gap-2">
        <Button className="w-full" onClick={inDialog ? app.finishSend : app.back}>Done</Button>
        <TextButton onClick={() => app.copyReceipt(ref, amountP)}>
          <Icon name="copy" /> Copy receipt
        </TextButton>
      </div>
    </>
  );
  if (inDialog) return content;

  return (
    <Page>
      <PageHead title={title} />
      {content}
    </Page>
  );
}
