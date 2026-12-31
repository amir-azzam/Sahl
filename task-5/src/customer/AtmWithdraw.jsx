// The cardless ATM: amount, then the 6-digit code from the SMS, then the receipt.
import { useState } from "react";
import { useNow } from "../shared/clock.js";
import { CodeInput } from "../shared/CodeInput.jsx";
import { Button, Field, MoneyField, Note, Rows, TextButton } from "../shared/controls.jsx";
import { clockText, longDate } from "../shared/dates.js";
import { egp, feeOf, piastresToApi, readMoney, toPiastres } from "../shared/money.js";
import { PaperReceipt } from "../shared/PaperReceipt.jsx";
import { phoneText } from "../shared/phone.js";
import { useQuery } from "../shared/query.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { Chip, Chips } from "./Checkout.jsx";
import { moneyRows, timeLeft } from "./helpers.js";
import { atmStatusQuery } from "./queries.js";
import { Panel } from "./ui.jsx";

const atmRows = (amountP, feeP = feeOf(amountP || 0)) => moneyRows(amountP, "Cash to withdraw", feeP, "Total from wallet");

export function AtmWithdraw({ app }) {
  const [typed, setTyped] = useState("");
  const [request, setRequest] = useState(null); // the code that was sent
  const [receipt, setReceipt] = useState(null);
  const { piastres, error } = readMoney(typed);

  if (receipt) return <Receipt app={app} receipt={receipt} />;
  if (request) {
    return <CodeStep app={app} request={request} onBack={() => setRequest(null)} onDone={setReceipt} />;
  }
  return <AmountStep app={app} typed={typed} setTyped={setTyped} piastres={piastres} error={error} onSent={setRequest} />;
}

function AmountStep({ app, typed, setTyped, piastres, error: amountError, onSent }) {
  const status = useQuery(atmStatusQuery);
  const { run, isBusy, error } = useAction();

  async function sendCode() {
    const answer = await api.atm.requestCode(app.user.phone, piastresToApi(piastres));
    onSent({
      id: answer.request_id,
      amountP: toPiastres(answer.amount),
      feeP: toPiastres(answer.fee),
      expiresAt: new Date(answer.expires_at).getTime(),
    });
  }

  function submit(event) {
    event.preventDefault();
    if (piastres) run(sendCode);
  }

  return (
    <form className="grid gap-5" onSubmit={submit} noValidate>
      <Field id="atm-phone" label="Your mobile number" value={phoneText(app.user.phone)} disabled />
      {status.data && (
        <p className="flex justify-between gap-4 text-secondary">
          <span>Cash available in Sahl ATMs</span>
          <span className="font-semibold text-ink">{egp(toPiastres(status.data.available_cash))}</span>
        </p>
      )}
      {status.error && <Note isBad>{status.error}</Note>}
      <div className="grid gap-3">
        <MoneyField id="atm-amount" label="Cash to withdraw" value={typed} onChange={setTyped} error={amountError} />
        <Chips label="Quick amounts">
          {[100, 200, 500, 1000].map((chip) => <Chip key={chip} onClick={() => setTyped(String(chip))}>{chip}</Chip>)}
        </Chips>
      </div>
      <Panel className="p-5"><Rows rows={atmRows(piastres)} /></Panel>
      {error && <Note isBad>{error}</Note>}
      <Button type="submit" isReady={Boolean(piastres)} disabled={isBusy}>
        {isBusy ? "One moment…" : piastres ? "Send SMS code" : "Enter an amount first"}
      </Button>
    </form>
  );
}

function CodeStep({ app, request, onBack, onDone }) {
  const [code, setCode] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const now = useNow(true);
  const msLeft = request.expiresAt - now;
  const isExpired = msLeft <= 0;

  async function withdraw() {
    const receipt = await api.atm.withdraw(request.id, code);
    onDone(receipt);
    app.refresh();
  }

  function submit(event) {
    event.preventDefault();
    if (isExpired) return;
    if (code.length < 6) setError("Enter the 6 digits of the code.");
    else run(withdraw);
  }

  function changeCode(value) {
    setCode(value);
    setError("");
  }

  return (
    <form className="grid gap-5" onSubmit={submit} noValidate>
      <div>
        <p className="font-semibold">Stand at a Sahl ATM. Cash dispenses after you tap Withdraw cash.</p>
        <p className="mt-2 text-secondary">Code sent to <span className="font-mono">{phoneText(app.user.phone)}</span></p>
      </div>
      <CodeInput id="atm-code" label="6-digit code" length={6} value={code} onChange={changeCode} error={error} />
      <p className="text-[14px]/[20px] text-muted tabular-nums">{isExpired ? "The code expired. Change the amount to get a new one." : timeLeft(msLeft)}</p>
      <Panel className="p-5"><Rows rows={atmRows(request.amountP, request.feeP)} /></Panel>
      <Button type="submit" isReady={code.length === 6 && !isExpired} disabled={isBusy}>
        {isBusy ? "One moment…" : "Withdraw cash"}
      </Button>
      <TextButton className="justify-self-center" onClick={onBack}>Change amount</TextButton>
    </form>
  );
}

function Receipt({ app, receipt }) {
  const time = new Date(receipt.time);
  return (
    <div className="grid gap-6">
      <PaperReceipt title="Cash withdrawn" rows={[
        ["Phone number", phoneText(app.user.phone), "mono"],
        ["Date and time", `${longDate(time)}, ${clockText(time)}`],
        ["Cash withdrawn", egp(toPiastres(receipt.amount))],
        ["Fee (1%)", egp(toPiastres(receipt.fee))],
        ["Total from wallet", egp(toPiastres(receipt.total)), "total"],
        ["Reference", receipt.ref_id, "cut mono"],
      ]} />
      <Button onClick={app.back}>Done</Button>
    </div>
  );
}
