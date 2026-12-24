import React, { useState } from "react";
import { Icon } from "../shared/icons.jsx";
import { useLoad } from "../shared/useLoad.js";
import * as api from "./api.js";
import { egp, parseAmount, phoneFmt, withFee } from "./helpers.js";
import { BackBar, Banner, Eyebrow, Field, Heading, LoadMessage, NavRow, PinBoxes, Summary } from "./ui.jsx";

const BILL_ICONS = {
  Electricity: "bolt",
  Water: "drop",
  Gas: "flame",
  Internet: "wifi",
};

// request: { title, to, amount, send }. send() is the API call that runs after the PIN is checked.
const askToConfirm = (app, request) => app.setSheet({ type: "confirm", request });

// The page every payment shares: heading, its own fields (children), amount, total, Continue.
function PaymentPage({
  app, title, sub, back, area = "EGP", children,
  chips = [100, 200, 500], checkBalance = true, isReady = true,
  getRows = () => [], onContinue,
}) {
  const [text, setText] = useState("");
  const amount = parseAmount(text);
  const isTooMuch = checkBalance && amount !== null && withFee(amount) > app.user.balance;

  return (
    <>
      <main className="page narrow">
        <BackBar title={title} onBack={() => app.go(back)} />
        <Eyebrow>Wallet services&nbsp;&nbsp;/&nbsp;&nbsp;{area}</Eyebrow>
        <Heading title={title} sub={sub} />
        {children}
        <Field
          id="amount"
          label="Amount (EGP)"
          placeholder="0.00"
          mode="decimal"
          value={text}
          onChange={setText}
        />
        {chips && (
          <div className="chips">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                className={amount === chip ? "chip on" : "chip"}
                aria-label={`${chip} EGP`}
                onClick={() => setText(`${chip}.00`)}
              >
                {chip}
              </button>
            ))}
          </div>
        )}
        {amount !== null && <Summary amount={amount} rows={getRows(amount)} />}
        {isTooMuch && (
          <Banner>
            That's more than your balance{!app.hideBalance && ` (${egp(app.user.balance)})`}.
          </Banner>
        )}
      </main>
      <div className="bottom">
        <button
          className="btn btn-primary"
          disabled={amount === null || isTooMuch || !isReady}
          onClick={() => onContinue(amount)}
        >
          Continue
        </button>
      </div>
    </>
  );
}

export function CashIn({ app }) {
  return (
    <PaymentPage
      app={app}
      title="Cash in"
      sub="Add money to your wallet at any Zilo-Cash agent."
      back="home"
      checkBalance={false}
      onContinue={(amount) =>
        askToConfirm(app, {
          title: "Confirm cash in",
          to: "Your Zilo-Cash wallet",
          amount,
          send: () => api.cashIn(amount),
        })
      }
    />
  );
}

export function CashOut({ app }) {
  return (
    <PaymentPage
      app={app}
      title="Cash out"
      sub="Take cash from your wallet at any agent."
      back="home"
      onContinue={(amount) =>
        askToConfirm(app, {
          title: "Confirm cash out",
          to: "Cash",
          amount,
          send: () => api.cashOut(amount),
        })
      }
    />
  );
}

export function Send({ app }) {
  const [phone, setPhone] = useState("");
  const isOwnPhone = phone === app.user.phone;

  return (
    <PaymentPage
      app={app}
      title="Send money"
      sub="Send to any Zilo-Cash wallet by phone number."
      back="home"
      isReady={phone.length === 11 && !isOwnPhone}
      getRows={() => [["To", phoneFmt(phone) || "—"]]}
      onContinue={(amount) =>
        askToConfirm(app, {
          title: "Confirm transfer",
          to: phoneFmt(phone),
          amount,
          send: () => api.sendMoney(phone, amount),
        })
      }
    >
      <Field
        id="to"
        label="Receiver's mobile number"
        placeholder="011 9876 5432"
        mode="numeric"
        maxLength={11}
        value={phone}
        onChange={setPhone}
      />
      {isOwnPhone && <Banner>You cannot send money to yourself.</Banner>}
    </PaymentPage>
  );
}

export function Recharge({ app }) {
  return (
    <PaymentPage
      app={app}
      title="Mobile recharge"
      sub="Top up your own line from your wallet."
      back="pay"
      chips={[50, 100, 200]}
      getRows={(amount) => [["Credit you get (70%)", egp(Math.round(amount * 70) / 100)]]}
      onContinue={(amount) =>
        askToConfirm(app, {
          title: "Confirm recharge",
          to: "Your mobile credit",
          amount,
          send: () => api.recharge(amount),
        })
      }
    >
      <Field
        id="line"
        label="Mobile number"
        hint="Recharge works for your own number."
        value={phoneFmt(app.user.phone)}
        disabled
      />
    </PaymentPage>
  );
}

export function Tuition({ app }) {
  const [kind, setKind] = useState("College");
  const [place, setPlace] = useState(null);
  const [studentId, setStudentId] = useState("");

  function changeKind(nextKind) {
    setKind(nextKind);
    setPlace(null);
  }

  return (
    <PaymentPage
      app={app}
      title="Tuition"
      sub="Pay school or college fees from your wallet."
      back="pay"
      area="Education"
      chips={null}
      isReady={Boolean(place && studentId)}
      getRows={() => [["To", place ? place.name : "—"], ["Student ID", studentId || "—"]]}
      onContinue={(amount) =>
        askToConfirm(app, {
          title: "Confirm tuition",
          to: place.name,
          amount,
          send: () => api.payTuition(place.id, studentId, amount),
        })
      }
    >
      <div className="segments">
        {[["School", "Schools"], ["College", "Colleges"]].map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={value === kind ? "chip on" : "chip"}
            onClick={() => changeKind(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="field">
        <span className="label">{kind}</span>
        <button
          type="button"
          className="card nav-row"
          style={{ padding: "8px 12px" }}
          onClick={() => app.setSheet({ type: "places", kind, onPick: setPlace })}
        >
          <Icon name="cap" />
          <span className="txt"><span className="t">{place ? place.name : "Choose…"}</span></span>
          <Icon name="chevronRight" className="chev" />
        </button>
      </div>
      <Field
        id="student"
        label="Student ID"
        placeholder="20231187"
        mode="numeric"
        maxLength={30}
        value={studentId}
        onChange={setStudentId}
      />
    </PaymentPage>
  );
}

function BillStep({ step, title, sub, onBack, children, button }) {
  return (
    <>
      <main className="page narrow">
        <BackBar title="Pay bill" onBack={onBack} />
        <div className="steps" aria-label={`Step ${step} of 3`}>
          {[1, 2, 3].map((number) => <i key={number} className={number <= step ? "on" : ""} />)}
        </div>
        <Eyebrow>Step {step} of 3</Eyebrow>
        <Heading title={title} sub={sub} />
        {children}
      </main>
      {button && <div className="bottom">{button}</div>}
    </>
  );
}

// Step 1: choose a company. Step 2: enter the account. Step 3: see the bill and pay.
export function Bill({ app }) {
  const { data: companies, error: loadError } = useLoad(api.getCompanies, []);
  const [step, setStep] = useState(1);
  const [company, setCompany] = useState(null);
  const [typedAccount, setTypedAccount] = useState("");
  const [bill, setBill] = useState(null); // { amount, fee } from Django
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  function chooseCompany(nextCompany) {
    setCompany(nextCompany);
    setTypedAccount("");
    setError("");
    setStep(2);
  }

  async function findBill() {
    setIsBusy(true);
    setError("");
    try {
      setBill(await api.checkBill(company, typedAccount));
      setStep(3);
    } catch (billError) {
      setError(billError.message);
    }
    setIsBusy(false);
  }

  if (step === 1) {
    return (
      <BillStep
        step={1}
        title="Choose a biller"
        sub="Utilities and internet."
        onBack={() => app.go("pay")}
      >
        {companies ? (
          <div className="card menu">
            {companies.map((item) => (
              <NavRow
                key={item.id}
                icon={BILL_ICONS[item.category] || "bill"}
                title={item.name}
                sub={item.category}
                onClick={() => chooseCompany(item)}
              />
            ))}
          </div>
        ) : (
          <LoadMessage error={loadError} />
        )}
      </BillStep>
    );
  }

  const account = company.uses_phone ? phoneFmt(app.user.phone) : typedAccount;

  if (step === 2) {
    const sub = company.uses_phone
      ? "We look up the bill linked to your wallet number."
      : `Enter your ${company.id_label.toLowerCase()}.`;
    return (
      <BillStep
        step={2}
        title={company.name}
        sub={sub}
        onBack={() => setStep(1)}
        button={
          <button className="btn btn-primary" disabled={!account || isBusy} onClick={findBill}>
            <Icon name="search" /> Find bill
          </button>
        }
      >
        <Field
          id="account"
          label={company.uses_phone ? "Wallet number" : company.id_label}
          placeholder="0223456789"
          mode="numeric"
          maxLength={20}
          value={account}
          onChange={setTypedAccount}
          disabled={company.uses_phone}
        />
        {error && <Banner>{error}</Banner>}
      </BillStep>
    );
  }

  if (bill.amount === 0) {
    return (
      <BillStep
        step={3}
        title="No bill to pay"
        sub={company.name}
        onBack={() => setStep(2)}
        button={
          <button className="btn btn-secondary" onClick={() => setStep(1)}>Back to billers</button>
        }
      >
        <div className="card empty">
          <Icon name="check" />
          <b>You're all set</b>
          <span>{company.name} has no open bill for this account.</span>
        </div>
      </BillStep>
    );
  }

  const request = {
    title: "Confirm bill payment",
    to: company.name,
    amount: bill.amount,
    fee: bill.fee,
    send: () => api.payBill(company, typedAccount),
  };
  return (
    <BillStep
      step={3}
      title="Bill found"
      sub={company.name}
      onBack={() => setStep(2)}
      button={
        <button className="btn btn-primary" onClick={() => askToConfirm(app, request)}>
          Pay {egp(bill.amount + bill.fee)}
        </button>
      }
    >
      <Summary
        amount={bill.amount}
        feeValue={bill.fee}
        rows={[["Biller", company.name], ["Account", account]]}
      />
    </BillStep>
  );
}

export function ChangePin({ app }) {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [repeatPin, setRepeatPin] = useState("");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const isReady =
    currentPin.length === 4 && newPin.length === 4 && newPin === repeatPin && !isBusy;

  function changeCurrentPin(pin) {
    setCurrentPin(pin);
    setError("");
  }

  async function save() {
    setIsBusy(true);
    try {
      await api.changePin(currentPin, newPin);
      app.notify("PIN changed");
      app.go("profile");
    } catch (saveError) {
      setError(saveError.message);
      setCurrentPin("");
      setIsBusy(false);
    }
  }

  return (
    <>
      <main className="page narrow">
        <BackBar title="Change PIN" onBack={() => app.go("profile")} />
        <Eyebrow>Security</Eyebrow>
        <Heading title="Change your PIN" sub="Use 4 digits you don't use anywhere else." />
        <PinBoxes id="pin" label="Current PIN" value={currentPin} onChange={changeCurrentPin} />
        <PinBoxes id="pin1" label="New PIN" value={newPin} onChange={setNewPin} />
        <PinBoxes id="pin2" label="Confirm new PIN" value={repeatPin} onChange={setRepeatPin} />
        {repeatPin.length === 4 && newPin !== repeatPin && (
          <Banner>The two PINs don't match.</Banner>
        )}
        {error && <Banner>{error}</Banner>}
      </main>
      <div className="bottom">
        <button className="btn btn-primary" disabled={!isReady} onClick={save}>Save new PIN</button>
      </div>
    </>
  );
}

// The result page after a payment.
export function Outcome({ app }) {
  const { ok, to, amount, ref } = app.outcome;

  return (
    <>
      <main className="page narrow">
        <BackBar title="Payment status" onBack={() => app.go("home")} />
        <div className="spacer" />
        <div className="card pad20 stack outcome">
          <Icon name={ok ? "check" : "warning"} className={`outcome-icon ${ok ? "ok" : "bad"}`} />
          <span className={ok ? "badge" : "badge danger"}>
            {ok ? "Payment complete" : "Payment failed"}
          </span>
          <h2>{ok ? "Payment successful" : "Not enough balance"}</h2>
          <p className="muted">
            {ok ? `To ${to}` : "Add money to your wallet, then try the payment again."}
          </p>
          {ok && <div className="amount">{egp(amount)}</div>}
          {ok && <span className="ref">Reference&nbsp;&nbsp;{ref}</span>}
        </div>
        <div className="spacer" />
      </main>
      <div className="bottom">
        {ok ? (
          <>
            <button className="btn btn-primary" onClick={() => app.go("home")}>Done</button>
            <button className="btn btn-secondary" onClick={() => app.shareReceipt({ ref, amount })}>
              <Icon name="share" /> Share receipt
            </button>
          </>
        ) : (
          <button className="btn btn-primary" onClick={() => app.go("cashin")}>Cash in</button>
        )}
      </div>
    </>
  );
}
