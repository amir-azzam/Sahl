import React, { useEffect, useRef, useState } from "react";
import { Icon } from "../shared/icons.jsx";
import { useLoad } from "../shared/useLoad.js";
import { checkPin, deleteAccount, getInstitutions, logout } from "./api.js";
import { fullDate, txnInfo } from "./helpers.js";
import { Banner, Line, LoadMessage, NavRow, PinBoxes, Summary } from "./ui.jsx";

const SHEETS = {
  confirm: ConfirmSheet,
  showBalance: ShowBalanceSheet,
  receipt: ReceiptSheet,
  places: PlacesSheet,
  logout: LogoutSheet,
  delete: DeleteSheet,
};

// The glass panel that slides over the page. app.sheet.type picks what goes inside.
export function Sheet({ app }) {
  const Content = SHEETS[app.sheet.type];
  const close = () => app.setSheet(null);

  function closeOnBackground(event) {
    if (event.target === event.currentTarget) close();
  }

  return (
    <div className={app.loggedIn ? "scrim in-app" : "scrim"} onClick={closeOnBackground}>
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="grab" />
        <Content app={app} sheet={app.sheet} close={close} />
      </div>
    </div>
  );
}

function SheetHead({ title, close }) {
  return (
    <div className="sheet-head">
      <h2>{title}</h2>
      <button className="icon-btn" onClick={close} aria-label="Close"><Icon name="close" /></button>
    </div>
  );
}

// PIN boxes plus a button. onSubmit(pin) asks Django, and its error is shown here.
function PinCheck({ label, autoFocus = false, buttonClass, buttonContent, onSubmit }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const input = useRef();

  useEffect(() => {
    if (autoFocus) input.current.focus({ preventScroll: true });
  }, []);

  function changePin(value) {
    setPin(value);
    setError("");
  }

  async function submit() {
    setIsBusy(true); // stops a second click from paying twice
    try {
      await onSubmit(pin);
    } catch (submitError) {
      setError(submitError.message);
      setPin("");
      setIsBusy(false);
    }
  }

  return (
    <>
      <PinBoxes id="sheet-pin" label={label} value={pin} onChange={changePin} inputRef={input} />
      {error && <Banner>{error}</Banner>}
      <button
        className={`btn ${buttonClass}`}
        disabled={pin.length !== 4 || isBusy}
        onClick={submit}
      >
        {isBusy ? "Please wait…" : buttonContent}
      </button>
    </>
  );
}

function ConfirmSheet({ app, sheet, close }) {
  const { request } = sheet;
  return (
    <>
      <SheetHead title={request.title} close={close} />
      <Summary amount={request.amount} feeValue={request.fee} rows={[["To", request.to]]} />
      <PinCheck
        label="Enter your 4-digit PIN"
        autoFocus
        buttonClass="btn-primary"
        buttonContent={<><Icon name="lock" /> Confirm payment</>}
        onSubmit={(pin) => app.pay(request, pin)}
      />
    </>
  );
}

function ShowBalanceSheet({ app, close }) {
  async function submit(pin) {
    await checkPin(app.user.phone, pin);
    app.setHideBalance(false);
    close();
  }

  return (
    <>
      <SheetHead title="Show balance" close={close} />
      <PinCheck
        label="Enter your 4-digit PIN"
        autoFocus
        buttonClass="btn-primary"
        buttonContent={<><Icon name="eye" /> Show balance</>}
        onSubmit={submit}
      />
    </>
  );
}

function ReceiptSheet({ app, sheet, close }) {
  const { txn } = sheet;
  const info = txnInfo(txn);
  return (
    <>
      <SheetHead title="Transaction receipt" close={close} />
      <span className="badge">Completed</span>
      <div>
        <div className="receipt-title">{info.title}</div>
        <div className="receipt-time">{fullDate(txn.time)}</div>
      </div>
      <Summary
        amount={txn.amount}
        feeValue={txn.isReceived ? 0 : txn.fee} // the sender paid the fee
        rows={[[info.label, info.other]]}
      >
        <Line label="Reference" value={txn.ref} />
      </Summary>
      <button className="btn btn-primary" onClick={() => app.shareReceipt(txn)}>
        <Icon name="share" /> Share receipt
      </button>
    </>
  );
}

function PlacesSheet({ sheet, close }) {
  const { data: places, error } = useLoad(getInstitutions, []);

  function pick(place) {
    sheet.onPick(place);
    close();
  }

  return (
    <>
      <SheetHead title={`Choose a ${sheet.kind.toLowerCase()}`} close={close} />
      <div className="picker">
        {!places && <LoadMessage error={error} />}
        {places
          ?.filter((place) => place.kind === sheet.kind)
          .map((place) => (
            <NavRow
              key={place.id}
              icon="cap"
              title={place.name}
              arrow={false}
              onClick={() => pick(place)}
            />
          ))}
      </div>
    </>
  );
}

function LogoutSheet({ app, close }) {
  async function logOut() {
    await logout().catch(() => {}); // log out here even when the server is off
    app.endSession();
  }

  return (
    <>
      <SheetHead title="Log out?" close={close} />
      <p className="sheet-text">You'll need your phone number and PIN to log back in.</p>
      <button className="btn btn-danger" onClick={logOut}>
        <Icon name="logout" /> Log out
      </button>
      <button className="btn btn-secondary" onClick={close}>Cancel</button>
    </>
  );
}

function DeleteSheet({ app, close }) {
  async function submit(pin) {
    await deleteAccount(pin);
    app.endSession("Account deleted");
  }

  return (
    <>
      <SheetHead title="Delete account" close={close} />
      <p className="sheet-text">This closes your wallet. Enter your PIN to confirm.</p>
      <PinCheck
        label="4-digit PIN"
        buttonClass="btn-danger"
        buttonContent={<><Icon name="trash" /> Delete my account</>}
        onSubmit={submit}
      />
    </>
  );
}
