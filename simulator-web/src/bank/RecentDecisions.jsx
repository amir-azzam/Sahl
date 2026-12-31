import { whenText } from "../shared/dates.js";
import { egp, toPiastres } from "../shared/money.js";
import { Customer } from "./PendingDeposits.jsx";

const money = (text) => egp(toPiastres(text));
const HEADS = ["Customer", "Cash requested", "Added to wallet", "Decision", "Reference", "Time"];

export function RecentDecisions({ recent }) {
  return (
    <section className="grid gap-3">
      <h2>Recent bank decisions</h2>
      {recent.length === 0 ? <p className="text-muted">No decisions yet.</p> : (
        <div className="overflow-x-auto rounded-panel border border-line bg-surface">
          <table className="w-full text-left text-[14px]/[20px] whitespace-nowrap">
            <thead className="text-muted">
              <tr>{HEADS.map((head) => <th key={head} className="px-4 py-3 font-medium">{head}</th>)}</tr>
            </thead>
            <tbody>
              {recent.map((deposit) => {
                const isDeclined = deposit.status === "declined";
                return (
                  <tr key={deposit.id} className="border-t border-line">
                    <td className="px-4 py-2.5"><Customer deposit={deposit} /></td>
                    <td className="px-4">{money(deposit.amount)}</td>
                    <td className="px-4">{isDeclined ? "–" : money(deposit.net_amount)}</td>
                    <td className={`px-4 ${isDeclined ? "text-error" : ""}`}>{isDeclined ? "Declined" : "Approved"}</td>
                    <td className="px-4 font-mono text-[13px]">{isDeclined ? "–" : deposit.ref_id}</td>
                    <td className="px-4">{deposit.decided_at && whenText(new Date(deposit.decided_at))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
