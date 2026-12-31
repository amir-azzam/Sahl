import { useState } from "react";
import { atm } from "../api.js";
import { useNow } from "../shared/clock.js";
import { CodeInput } from "../shared/CodeInput.jsx";
import { Button, Field, MoneyField, Note, Rows, TextButton } from "../shared/controls.jsx";
import { egp, feeOf, piastresToApi, readMoney, toPiastres } from "../shared/money.js";
import { cleanPhone, digitsOnly, phoneText } from "../shared/phone.js";
import { useAction } from "../shared/useAction.js";
import { Done, receiptTime } from "./Deposit.jsx";

const readPhone = (text) => digitsOnly(cleanPhone(text)).slice(0, 11);

const rows = (amountP, feeP = feeOf(amountP || 0)) => {
  const show = (piastres) => (amountP ? egp(piastres) : "–");
  return [
    ["Cash to withdraw", show(amountP)],
    ["Fee (1%)", show(feeP)],
    ["Total from wallet", show(amountP + feeP), "total"],
  ];
};

// 1. phone and amount, 2. the SMS code, 3. the receipt.
export function Withdrawal({ onSent, onWithdrawn }) {
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [request, setRequest] = useState(null);
  const [receipt, setReceipt] = useState(null);

  if (receipt) {
    function again() {
      setReceipt(null);
      setAmount("");
    }
    return (
      <Done title="Cash withdrawn" text="Take your cash and your receipt." button="New withdrawal" onAgain={again}
        rows={[
          ["Phone number", phoneText(receipt.phone), "mono"],
          ["Date and time", receiptTime(receipt.time)],
          ["Cash withdrawn", egp(toPiastres(receipt.amount)), "cut"],
          ["Fee (1%)", egp(toPiastres(receipt.fee))],
          ["Total from wallet", egp(toPiastres(receipt.total)), "total"],
          ["Reference", receipt.ref_id, "cut mono"],
        ]} />
    );
  }

  if (request) {
    function done(answer) {
      setRequest(null);
      setReceipt({ ...answer, phone: request.phone });
      onWithdrawn(request.phone, answer.time);
    }
    return <CodeStep key={request.id} request={request} onBack={() => setRequest(null)} onDone={done} />;
  }

  function sent(next) {
    setRequest(next);
    onSent(next.phone);
  }

  return <AmountStep phone={phone} setPhone={setPhone} amount={amount} setAmount={setAmount} onSent={sent} />;
}

function AmountStep({ phone, setPhone, amount, setAmount, onSent }) {
  const { run, isBusy, error, setError } = useAction();
  const { piastres, error: amountError } = readMoney(amount);
  const isReady = phone.length === 11 && Boolean(piastres);

  async function sendCode() {
    const answer = await atm.requestCode(phone, piastresToApi(piastres));
    onSent({
      id: answer.request_id,
      phone,
      amountP: toPiastres(answer.amount),
      feeP: toPiastres(answer.fee),
      expiresAt: new Date(answer.expires_at).getTime(),
    });
  }

  function submit(event) {
    event.preventDefault();
    if (isReady) run(sendCode);
  }

  return (
    <form className="flex flex-1 flex-col gap-5" onSubmit={submit} noValidate>
      <Field id="atm-phone" type="tel" label="Mobile number" placeholder="0100 000 0000" value={phone}
        onChange={(text) => { setPhone(readPhone(text)); setError(""); }} />
      <MoneyField id="atm-amount" label="Cash to withdraw" value={amount} error={amountError}
        onChange={(text) => { setAmount(text); setError(""); }} />
      <Rows rows={rows(piastres)} />
      {error && <Note isBad>{error}</Note>}
      <Button type="submit" className="mt-auto" isReady={isReady} disabled={isBusy}>{isBusy ? "One moment…" : "Send SMS code"}</Button>
    </form>
  );
}

function CodeStep({ request, onBack, onDone }) {
  const [code, setCode] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const msLeft = request.expiresAt - useNow(true);
  const isExpired = msLeft <= 0;
  const seconds = Math.max(0, Math.ceil(msLeft / 1000));
  const isReady = code.length === 6 && !isExpired;

  function submit(event) {
    event.preventDefault();
    if (isExpired) return;
    if (code.length < 6) setError("Enter the 6 digits of the code.");
    else run(async () => onDone(await atm.withdraw(request.id, code)));
  }

  return (
    <form className="flex flex-1 flex-col gap-5" onSubmit={submit} noValidate>
      <div>
        {/* "Change amount" is up here, so the main button stays where it was */}
        <div className="flex items-center justify-between gap-4">
          <h2>Enter the SMS code</h2>
          <TextButton onClick={onBack}>Change amount</TextButton>
        </div>
        <p className="mt-1 text-secondary">Code sent to <span className="font-mono">{phoneText(request.phone)}</span></p>
        <p className="text-[14px]/[20px] text-muted tabular-nums">
          {isExpired ? "The code expired. Change the amount to get a new one." : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} left`}
        </p>
      </div>
      <CodeInput id="atm-code" label="6-digit code" length={6} value={code} error={error}
        onChange={(value) => { setCode(value); setError(""); }} />
      <Rows rows={rows(request.amountP, request.feeP)} />
      <Button type="submit" className="mt-auto" isReady={isReady} disabled={isBusy}>{isBusy ? "One moment…" : "Withdraw cash"}</Button>
    </form>
  );
}
