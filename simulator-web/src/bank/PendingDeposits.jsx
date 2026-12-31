import { useState } from "react";
import { decide } from "../api.js";
import { afterAction, bankQuery } from "../queries.js";
import { Button, Note } from "../shared/controls.jsx";
import { whenText } from "../shared/dates.js";
import { egp, toPiastres } from "../shared/money.js";
import { phoneText } from "../shared/phone.js";
import { useAction } from "../shared/useAction.js";

const money = (text) => egp(toPiastres(text));

export function Customer({ deposit }) {
  return (
    <div className="min-w-0">
      <p className="font-semibold">{deposit.customer_name}</p>
      {deposit.customer_username !== deposit.customer_phone && (
        <p className="text-[13px]/[20px] text-muted">{deposit.customer_username}</p>
      )}
      <p className="font-mono text-[13px]/[20px] text-muted">{phoneText(deposit.customer_phone)}</p>
    </div>
  );
}

const HEADS = ["Customer", "Cash requested", "Fee 1%", "Will be added to wallet", "Actions"];

// The oldest request is first, so a new one never moves the row under the pointer.
export function PendingDeposits({ pending, isAuto }) {
  const { run, isBusy, error } = useAction();
  const [failedId, setFailedId] = useState(null);

  async function send(deposit, decision) {
    setFailedId(deposit.id);
    try {
      await decide(deposit.id, decision);
      afterAction(deposit.customer_phone);
    } finally {
      await bankQuery.reload();
    }
  }

  return (
    <section className="grid gap-3">
      <h2>Pending deposit requests{pending.length > 0 && ` (${pending.length})`}</h2>
      {/* the row of a failed request may be gone, so the error is also here */}
      {error && !pending.some((deposit) => deposit.id === failedId) && <Note isBad>{error}</Note>}
      {pending.length === 0 && (
        <p className="text-muted">{isAuto ? "No deposits are waiting. Auto-accept is on." : "No deposits are waiting."}</p>
      )}
      {pending.length > 0 && (
        <div className="overflow-x-auto rounded-panel border border-line bg-surface">
          <table className="w-full text-left text-[14px]/[20px]">
            <thead className="text-muted">
              <tr>{HEADS.map((head) => <th key={head} className="px-4 py-3 font-medium last:text-right">{head}</th>)}</tr>
            </thead>
            <tbody>
              {pending.map((deposit) => (
                <tr key={deposit.id} className="border-t border-line">
                  <td className="px-4 py-2.5">
                    <Customer deposit={deposit} />
                    <p className="text-[13px]/[20px] text-muted">{whenText(new Date(deposit.created_at))}</p>
                    {error && failedId === deposit.id && <Note isBad>{error}</Note>}
                  </td>
                  <td className="px-4 whitespace-nowrap">{money(deposit.amount)}</td>
                  <td className="px-4 whitespace-nowrap">{money(deposit.fee)}</td>
                  <td className="px-4 font-semibold whitespace-nowrap">{money(deposit.net_amount)}</td>
                  <td className="px-4">
                    <div className="flex justify-end gap-2">
                      <Button className="min-h-11! px-4!" disabled={isBusy} onClick={() => run(() => send(deposit, "approve"))}>Approve</Button>
                      <Button look="quiet" className="min-h-11! px-4!" disabled={isBusy} onClick={() => run(() => send(deposit, "decline"))}>Decline</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
