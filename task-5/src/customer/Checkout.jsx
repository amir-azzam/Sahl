// The two pages every payment shares: a form with its total, and "not enough money".
import { useState } from "react";
import { Button, MoneyField, Rows } from "../shared/controls.jsx";
import { egp, feeOf, piastresToApi, readMoney } from "../shared/money.js";
import { moneyRows } from "./helpers.js";
import { BackLink, Page, PageHead, Panel, SmallButton } from "./ui.jsx";

// children: the fields. The total and the button are below them.
// With no title it sits inside a page that already has one.
export function Checkout({ app, title, sub, children, rows, button, isReady, onContinue }) {
  function submit(event) {
    event.preventDefault();
    if (isReady) onContinue();
  }

  const form = (
    <form className="grid gap-5" onSubmit={submit} noValidate>
      {children}
      <Panel className="p-5"><Rows rows={rows} /></Panel>
      <Button type="submit" isReady={isReady}>{button}</Button>
    </form>
  );
  if (!title) return form;

  return (
    <Page>
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <PageHead title={title} sub={sub} />
      </div>
      {form}
    </Page>
  );
}

// Said only after the right PIN. Before that, the amount field must not give the balance away.
export function NotEnough({ app, text, totalP, button, onBack, isNested = false }) {
  const content = (
    <>
      <div>
        {isNested ? <h2>Not enough money</h2> : <PageHead title="Not enough money" />}
        <p className="mt-2 text-secondary">{text}</p>
      </div>
      <p>You need {egp(totalP)} including the fee.</p>
      <div className="grid gap-3">
        <Button onClick={onBack}>{button}</Button>
        {!app.isLocked && <Button look="quiet" onClick={() => app.go("cashin")}>Deposit</Button>}
      </div>
    </>
  );
  return isNested ? <div className="grid gap-5">{content}</div> : <Page>{content}</Page>;
}

export const Chips = ({ label, children }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">{children}</div>
);

export const Chip = ({ isPressed, ...props }) => (
  <SmallButton aria-pressed={isPressed} className="rounded-full! aria-pressed:bg-fill aria-pressed:text-on-fill" {...props} />
);

// A payment where the customer types the amount.
// allP: adds an "All" quick amount. missing: what still has to be filled in, or "".
// getPayment(amountP): see app.askToPay in App.jsx. isNested: inside a page with its own title.
export function AmountForm({
  app, title, sub, children, chips = [], allP = 0, missing = "", getRows = moneyRows, getPayment,
  getHint, notPaidText = "Nothing was paid.", isNested = false,
}) {
  const [typed, setTyped] = useState("");
  const [isShort, setIsShort] = useState(false);
  const { piastres, error } = readMoney(typed);

  if (isShort) {
    return (
      <NotEnough app={app} text={notPaidText} totalP={piastres + feeOf(piastres)} button="Change the amount"
        onBack={() => setIsShort(false)} isNested={isNested} />
    );
  }

  function getButton() {
    if (error) return "Fix the amount first";
    if (missing) return missing;
    return piastres ? "Continue to PIN" : "Enter an amount first";
  }

  const hint = piastres ? getHint?.(piastres) : null;

  return (
    <Checkout app={app} title={title} sub={sub} rows={getRows(piastres)} button={getButton()}
      isReady={Boolean(piastres && !missing)}
      onContinue={() => app.askToPay({ ...getPayment(piastres), onNotEnough: () => setIsShort(true) })}>
      {children}
      <div className="grid gap-3">
        <MoneyField id="amount" label="Amount" value={typed} onChange={setTyped} error={error} />
        {chips.length > 0 && (
          <Chips label="Quick amounts">
            {chips.map((chip) => <Chip key={chip} onClick={() => setTyped(String(chip))}>{chip}</Chip>)}
            {allP > 0 && <Chip onClick={() => setTyped(piastresToApi(allP))}>All</Chip>}
          </Chips>
        )}
        {hint && <p className="text-[14px]/[20px] text-muted">{hint}</p>}
      </div>
    </Checkout>
  );
}
