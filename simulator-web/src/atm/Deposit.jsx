// Cash deposit at the ATM. The machine has counted the cash, so the bank does not approve it.
import { useState } from "react";
import { atmDeposit } from "../api.js";
import { Button, Field, MoneyField, Note, Rows } from "../shared/controls.jsx";
import { clockText, shortDate } from "../shared/dates.js";
import { Icon } from "../shared/icons.jsx";
import { egp, feeOf, piastresToApi, readMoney, toPiastres } from "../shared/money.js";
import { PaperReceipt } from "../shared/PaperReceipt.jsx";
import { cleanPhone, digitsOnly, phoneText } from "../shared/phone.js";
import { useAction } from "../shared/useAction.js";

const readPhone = (text) => digitsOnly(cleanPhone(text)).slice(0, 11);

export function receiptTime(value) {
  const time = new Date(value);
  return `${shortDate(time)} at ${clockText(time)}`;
}

// The last step of both services: the paper receipt comes out of the slot.
export function Done({ title, text, rows, button, onAgain }) {
  return (
    <div className="flex flex-1 flex-col gap-6">
      <div role="status" className="flex items-center gap-4">
        <span className="grid size-13 shrink-0 place-items-center rounded-full bg-raised"><Icon name="check" /></span>
        <div>
          <h2>{title}</h2>
          <p className="text-secondary">{text}</p>
        </div>
      </div>
      <PaperReceipt title={title} rows={rows} />
      <Button look="quiet" className="mt-auto" onClick={onAgain}>{button}</Button>
    </div>
  );
}

export function Deposit({ onDone }) {
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [receipt, setReceipt] = useState(null);
  const { run, isBusy, error, setError } = useAction();
  const { piastres, error: amountError } = readMoney(amount);
  const isReady = phone.length === 11 && Boolean(piastres);
  const show = (value) => (piastres ? egp(value) : "–");

  async function send() {
    setReceipt({ ...(await atmDeposit(phone, piastresToApi(piastres))), phone });
    onDone(phone);
  }

  function submit(event) {
    event.preventDefault();
    if (isReady) run(send);
  }

  function again() {
    setReceipt(null);
    setAmount("");
  }

  if (receipt) {
    const cashP = toPiastres(receipt.amount);
    const feeP = toPiastres(receipt.fee);
    return (
      <Done title="Cash deposited" text="Take your receipt." button="New deposit" onAgain={again}
        rows={[
          ["Phone number", phoneText(receipt.phone), "mono"],
          ["Date and time", receiptTime(receipt.time)],
          ["Cash you inserted", egp(cashP), "cut"],
          ["Fee (1%)", egp(feeP)],
          ["Added to wallet", egp(cashP - feeP), "total"],
          ["Reference", receipt.ref_id, "cut mono"],
        ]} />
    );
  }

  return (
    <form className="flex flex-1 flex-col gap-5" onSubmit={submit} noValidate>
      <Field id="deposit-phone" type="tel" label="Mobile number" placeholder="0100 000 0000" value={phone}
        onChange={(text) => { setPhone(readPhone(text)); setError(""); }} />
      <MoneyField id="deposit-amount" label="Cash you insert" value={amount} error={amountError}
        onChange={(text) => { setAmount(text); setError(""); }} />
      <Rows rows={[
        ["Cash you insert", show(piastres)],
        ["Fee (1%)", piastres ? `−${egp(feeOf(piastres))}` : "–"],
        ["Will be added to wallet", show(piastres - feeOf(piastres || 0)), "total"],
      ]} />
      {error && <Note isBad>{error}</Note>}
      <Button type="submit" className="mt-auto" isReady={isReady} disabled={isBusy}>{isBusy ? "One moment…" : "Deposit cash"}</Button>
    </form>
  );
}
