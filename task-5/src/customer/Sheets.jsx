import { useRef, useState } from "react";
import { Button, Field, MoneyField, Note, Rows, Avatar } from "../shared/controls.jsx";
import { CodeInput } from "../shared/CodeInput.jsx";
import { whenText } from "../shared/dates.js";
import { focusContent, openDialog } from "../shared/dialog.js";
import { Icon } from "../shared/icons.jsx";
import { egp, readMoney } from "../shared/money.js";
import { phoneText } from "../shared/phone.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { Done } from "./FlowScreens.jsx";
import { capital, firstName, txnInfo, walletAmount, walletChange } from "./helpers.js";
import { Amount, Money, SendSteps } from "./ui.jsx";

const SHEETS = {
  sent: ({ app }) => <Done app={app} inDialog />,
  pin: PinSheet,
  question: QuestionSheet,
  notEnough: NotEnoughSheet,
  receive: ReceiveSheet,
  askMoney: AskMoneySheet,
  receipt: ReceiptSheet,
};

function getTitle(sheet) {
  if (sheet.type === "notEnough") return "Not enough money";
  if (sheet.type === "receive") return "Receive money";
  if (sheet.type === "askMoney") return `Ask ${firstName(sheet.person.name)} for money`;
  if (sheet.type === "receipt") return "Receipt";
  return sheet.title;
}

// The pop-up over the page. app.sheet.type picks what goes inside.
// <dialog> keeps the Tab key inside, and openDialog gives the focus back when it closes.
export function Sheet({ app }) {
  const { sheet } = app;
  const isBusy = useRef(false);

  // Stay open while money is moving, so the customer sees how it ended.
  function close() {
    if (isBusy.current) return;
    if (sheet.type === "sent") app.finishSend();
    else app.setSheet(null);
  }

  function closeWithKey(event) {
    event.preventDefault();
    close();
  }

  return (
    <dialog ref={openDialog} aria-labelledby="sheet-title" onCancel={closeWithKey} onClose={close}
      onMouseDown={(event) => event.target === event.currentTarget && close()}
      className="m-auto max-h-[calc(100%-32px)] w-[min(440px,calc(100%-32px))] rounded-panel border border-line bg-surface p-0 text-ink backdrop:bg-shade max-[941px]:mb-0 max-[941px]:w-full max-[941px]:max-w-full max-[941px]:rounded-b-none">
      <SheetBody key={sheet.id} app={app} sheet={sheet} busy={isBusy} close={close} />
    </dialog>
  );
}

function SheetBody({ app, sheet, busy, close }) {
  const Content = SHEETS[sheet.type];
  const action = useAction();

  async function run(task) {
    busy.current = true;
    try {
      return await action.run(task);
    } finally {
      busy.current = false;
    }
  }

  return (
    <div ref={focusContent} className="grid gap-5 p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="sheet-title" tabIndex={-1}>{getTitle(sheet)}</h2>
        <button type="button" aria-label="Close" onClick={close}
          className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-secondary hover:bg-raised">
          <Icon name="close" />
        </button>
      </div>
      {sheet.type === "pin" && app.place.page === "send" && <SendSteps current="PIN" />}
      <Content app={app} sheet={sheet} action={{ ...action, run }} close={close} />
    </div>
  );
}

// Every PIN question. sheet.onPin(pin) asks Django, and its error is shown here.
function PinSheet({ sheet, action }) {
  const { rows, text, button, isDanger, onPin } = sheet;
  const { run, isBusy, error, setError } = action;
  const [pin, setPin] = useState("");

  function changePin(value) {
    if (isBusy) return;
    setPin(value);
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    if (pin.length === 4 && !(await run(() => onPin(pin)))) {
      setPin("");
      document.getElementById("pin")?.focus();
    }
  }

  return (
    <form className="grid gap-5" onSubmit={submit} noValidate>
      {rows && <Rows rows={rows} />}
      {text && <p className="text-secondary">{text}</p>}
      <CodeInput id="pin" label="Enter your 4-digit PIN" length={4} isSecret value={pin} onChange={changePin} error={error} />
      <Button type="submit" look={isDanger ? "danger" : "primary"} isReady={pin.length === 4} disabled={isBusy}>
        {isBusy ? "One moment…" : button}
      </Button>
    </form>
  );
}

function QuestionSheet({ sheet, action, close }) {
  const { run, isBusy, error } = action;
  return (
    <>
      <p>{sheet.text}</p>
      {error && <Note isBad>{error}</Note>}
      <div className="grid gap-3">
        <Button look={sheet.look || "danger"} disabled={isBusy} onClick={() => run(sheet.onYes)}>
          {isBusy ? "One moment…" : sheet.button}
        </Button>
        <Button look="quiet" disabled={isBusy} onClick={close}>{sheet.no || "Keep as it is"}</Button>
      </div>
    </>
  );
}

function NotEnoughSheet({ app, sheet, close }) {
  return (
    <>
      <p>{sheet.text} Your wallet doesn’t have enough for {egp(sheet.totalP)}, which includes the 1% fee.</p>
      <div className="grid gap-3">
        {!app.isLocked && <Button onClick={() => app.go("cashin")}>Deposit</Button>}
        <Button look="quiet" onClick={close}>Close</Button>
      </div>
    </>
  );
}

function ReceiveSheet({ app }) {
  const friends = app.isLocked ? [] : app.people?.friends || [];
  return (
    <>
      <p>Share your wallet number with the sender.</p>
      <p className="font-mono text-[28px]/[36px] font-medium">{phoneText(app.user.phone)}</p>
      <Button onClick={() => app.copy(app.user.phone, "Your number is copied")}>
        <Icon name="copy" /> Copy my number
      </Button>
      {friends.length > 0 && (
        <div className="grid gap-3">
          <h3>Or ask a friend for money</h3>
          <div className="flex flex-wrap gap-2">
            {friends.map((person) => (
              <button key={person.id} type="button" onClick={() => app.setSheet({ type: "askMoney", person })}
                className="grid w-18 justify-items-center gap-1.5 rounded-control py-2 text-[13px]/[20px] font-medium hover:bg-raised">
                <Avatar name={person.name} />
                {firstName(person.name)}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function AskMoneySheet({ app, sheet, action }) {
  const { person, onDone } = sheet;
  const { run, isBusy, error } = action;
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const name = firstName(person.name);
  const { piastres, error: amountError } = readMoney(typed);

  async function ask() {
    await api.askForMoney(person.phone, piastres, note.trim());
    app.notify(`You asked ${name} for ${egp(piastres)}`);
    app.refresh();
    app.setSheet(null);
    if (onDone) onDone();
    else app.go("friend", { friendId: person.id });
  }

  function submit(event) {
    event.preventDefault();
    if (piastres) run(ask);
  }

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <MoneyField id="ask-amount" label="Amount" value={typed} onChange={setTyped} error={amountError} />
      <Field id="ask-note" label="Note (optional)" placeholder="What is it for?" maxLength={60} value={note} onChange={setNote} />
      <p className="text-secondary">{name} pays the fee if they accept.</p>
      {error && <Note isBad>{error}</Note>}
      <Button type="submit" isReady={Boolean(piastres)} disabled={isBusy}>{isBusy ? "One moment…" : "Ask for money"}</Button>
    </form>
  );
}

function ReceiptSheet({ app, sheet }) {
  const { txn } = sheet;
  const { title, label, other } = txnInfo(txn);

  return (
    <>
      <p><Amount piastres={walletChange(txn)} isHidden={app.isHidden} className="text-[28px]/[36px]!" /></p>
      <Rows
        rows={[
          ...(!txn.person ? [["What", title]] : []),
          [label, other],
          ...(!txn.isReceived && txn.feeP > 0
            ? [["Amount before fee", <Money piastres={txn.amountP} isHidden={app.isHidden} />]]
            : []),
          ["Time", capital(whenText(txn.time))],
          ["Reference", txn.ref, "mono"],
        ]}
      />
      {/* the copied text has the amount in it */}
      {!app.isHidden && (
        <Button look="quiet" onClick={() => app.copyReceipt(txn.ref, walletAmount(txn))}>
          <Icon name="copy" /> Copy receipt
        </Button>
      )}
    </>
  );
}
