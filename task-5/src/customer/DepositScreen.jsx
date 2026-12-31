// Deposit. The bank either accepts it at once (receipt) or makes it wait for approval.
import { useState } from "react";
import { Avatar, Button, LoadMessage, MoneyField, Note, Rows, TextButton } from "../shared/controls.jsx";
import { clockText, longDate, whenText } from "../shared/dates.js";
import { egp, feeOf, readMoney, toPiastres } from "../shared/money.js";
import { PaperReceipt } from "../shared/PaperReceipt.jsx";
import { usePoll } from "../shared/poll.js";
import * as api from "./api.js";
import { Chip, Chips } from "./Checkout.jsx";
import { capital } from "./helpers.js";
import { depositPoll, depositsQuery } from "./queries.js";
import { BackLink, ListRow, Page, PageHead, Panel } from "./ui.jsx";
import { outcomeStore } from "./uiState.js";

const STATUS_NAMES = { pending: "Pending bank approval", approved: "Added to wallet", declined: "Declined by the bank" };
const PAGE_TITLES = { pending: "Deposit request", approved: "Deposit complete", declined: "Deposit declined" };

const depositRows = (amountP) => {
  const show = (piastres) => (amountP ? egp(piastres) : "–");
  return [
    ["Cash to deposit", show(amountP)],
    ["Fee (1%)", show(feeOf(amountP || 0))],
    ["Will be added to wallet", show(amountP - feeOf(amountP || 0)), "total"],
  ];
};

export function DepositScreen({ app }) {
  const hasPending = Boolean(app.deposits?.some((deposit) => deposit.status === "pending"));
  usePoll(depositPoll, hasPending);
  const { depositId } = app.place;
  // Only the server's list says what a request is. history.state has nothing but its id.
  const opened = depositId && app.deposits?.find((deposit) => deposit.id === depositId);
  const isLoading = Boolean(depositId) && !app.deposits;

  return (
    <Page>
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <PageHead title={opened ? PAGE_TITLES[opened.status] : "Deposit"} sub={depositId ? "" : "Add cash to your wallet."} />
      </div>
      {isLoading && <LoadMessage error={app.depositsError} onRetry={app.refresh} />}
      {!isLoading && (opened ? <Request app={app} deposit={opened} /> : <DepositForm app={app} />)}
      <YourDeposits app={app} openedId={opened?.id} />
    </Page>
  );
}

function DepositForm({ app }) {
  const [typed, setTyped] = useState("");
  const { piastres, error } = readMoney(typed);

  // 201 gives a receipt. 202 gives a request that waits for the bank.
  async function deposit(pin) {
    await api.checkPin(app.user.phone, pin);
    let answer;
    try {
      answer = await api.cashIn(piastres);
    } catch (problem) {
      if (problem.noAnswer) throw new Error("The server did not answer. Check your History before you pay again.");
      throw problem;
    }
    if (answer.deposit_status === "pending") {
      // Put the new request in the list at once, so its page can show it.
      const entry = depositsQuery.entry();
      const made = api.readDeposit(answer.request);
      entry.replace([made, ...(entry.get().data || []).filter((item) => item.id !== made.id)]);
      entry.reload();
      app.go("cashin", { depositId: made.id }, { replace: true });
      return;
    }
    const amountP = toPiastres(answer.amount);
    const feeP = toPiastres(answer.fee);
    outcomeStore.set({
      title: "Deposit complete",
      rows: [
        ["Cash deposited", egp(amountP)],
        ["Fee (1%)", egp(feeP)],
        ["Added to wallet", egp(amountP - feeP), "total"],
        ["Reference", answer.ref_id, "mono"],
        ["Time", capital(whenText(new Date(answer.time)))],
      ],
      ref: answer.ref_id,
      amountP: amountP - feeP,
    });
    app.go("done", {}, { replace: true });
  }

  function submit(event) {
    event.preventDefault();
    if (!piastres) return;
    app.setSheet({
      type: "pin",
      title: "Confirm deposit",
      rows: depositRows(piastres),
      button: `Deposit ${egp(piastres)}`,
      onPin: deposit,
    });
  }

  return (
    <form className="grid gap-5" onSubmit={submit} noValidate>
      <div className="grid gap-3">
        <MoneyField id="amount" label="Cash to deposit" value={typed} onChange={setTyped} error={error} />
        <Chips label="Quick amounts">
          {[100, 200, 500].map((chip) => <Chip key={chip} onClick={() => setTyped(String(chip))}>{chip}</Chip>)}
        </Chips>
      </div>
      <Panel className="p-5"><Rows rows={depositRows(piastres)} /></Panel>
      <Button type="submit" isReady={Boolean(piastres)}>{piastres ? "Continue to PIN" : "Enter an amount first"}</Button>
    </form>
  );
}

// One request: it updates to a receipt or to "declined" while the page is open.
function Request({ app, deposit }) {
  const time = new Date(deposit.time);

  if (deposit.status === "approved") {
    return (
      <>
        <PaperReceipt title="Added to wallet" rows={[
          ["Date and time", `${longDate(time)}, ${clockText(time)}`],
          ["Cash deposited", egp(deposit.amountP)],
          ["Fee (1%)", egp(deposit.feeP)],
          ["Added to wallet", egp(deposit.netP), "total"],
          ["Reference", deposit.ref, "cut mono"],
        ]} />
        <Button onClick={app.back}>Done</Button>
      </>
    );
  }

  const isDeclined = deposit.status === "declined";
  return (
    <div className="grid gap-5">
      <div aria-live="polite">
        {isDeclined ? (
          <Note isBad>The bank declined this deposit. Your balance did not change.</Note>
        ) : (
          <p className="text-secondary">Your balance does not change until the bank approves it.</p>
        )}
      </div>
      {app.depositsError && <Note isBad>{app.depositsError}</Note>}
      <Panel className="p-5">
        <Rows rows={[
          ["Status", STATUS_NAMES[deposit.status]],
          ["Cash to deposit", egp(deposit.amountP)],
          ["Fee (1%)", egp(deposit.feeP)],
          [isDeclined ? "Not added" : "Will be added to wallet", egp(deposit.netP), "total"],
        ]} />
      </Panel>
      <TextButton className="justify-self-start" onClick={() => app.go("cashin", {}, { replace: true })}>
        Make another deposit
      </TextButton>
    </div>
  );
}

// The request that is open above is not listed a second time.
function YourDeposits({ app, openedId }) {
  const others = app.deposits?.filter((deposit) => deposit.id !== openedId) || [];
  if (!others.length) return null;
  return (
    <section className="grid gap-2">
      <h2>Your deposits</h2>
      <ul>
        {others.map((deposit) => (
          <ListRow key={deposit.id} picture={<Avatar icon={deposit.status === "pending" ? "clock" : "deposit"} />}
            title={app.isHidden ? "Deposit" : egp(deposit.amountP)} sub={STATUS_NAMES[deposit.status]}
            subClass={deposit.status === "declined" ? "text-error!" : ""}
            end={<span className="shrink-0 text-[13px]/[20px] text-muted">{capital(whenText(new Date(deposit.time)))}</span>}
            onClick={() => app.go("cashin", { depositId: deposit.id }, { replace: true })} />
        ))}
      </ul>
    </section>
  );
}
