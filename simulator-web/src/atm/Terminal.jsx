// The pretend Sahl ATM. The open code request lives only in this component.
import { useState } from "react";
import { atmQuery, usedCodeStore, afterAction } from "../queries.js";
import { Note, Segmented } from "../shared/controls.jsx";
import { egp, toPiastres } from "../shared/money.js";
import { useQuery } from "../shared/query.js";
import { Deposit } from "./Deposit.jsx";
import { Withdrawal } from "./Withdrawal.jsx";

export function Terminal({ isShown }) {
  const { data, error } = useQuery(atmQuery, isShown ? [] : null);
  const [mode, setMode] = useState("withdraw");

  function changed(phone) {
    afterAction(phone);
    atmQuery.reload();
  }

  function withdrawn(phone, time) {
    usedCodeStore.set([...usedCodeStore.get(), { phone, time }]);
    changed(phone);
  }

  return (
    <section className="flex min-h-[680px] flex-col gap-6 rounded-[28px] border border-line bg-surface p-8 max-[941px]:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-[20px]/[28px]!">Sahl ATM</h1>
        {data && <p className="text-[14px]/[20px] text-muted">Shared ATM pool: {egp(toPiastres(data.available_cash))}</p>}
      </div>
      {error && <Note isBad>{error}</Note>}
      <Segmented label="ATM service" value={mode} onChange={setMode}
        options={[["withdraw", "Cardless withdrawal"], ["deposit", "Cash deposit"]]} />
      {/* both stay, so a code that was sent is not lost by looking at the other one */}
      <div className="flex flex-1 flex-col" hidden={mode !== "withdraw"}><Withdrawal onSent={changed} onWithdrawn={withdrawn} /></div>
      <div className="flex flex-1 flex-col" hidden={mode !== "deposit"}><Deposit onDone={changed} /></div>
    </section>
  );
}
