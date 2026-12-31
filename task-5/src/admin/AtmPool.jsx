// The cash in the shared Sahl ATM pool.
import { useState } from "react";
import { Button, LoadMessage, MoneyField, Note } from "../shared/controls.jsx";
import { amountText, piastresToApi, readMoney, toPiastres } from "../shared/money.js";
import { phoneText } from "../shared/phone.js";
import { useQuery } from "../shared/query.js";
import { useAction } from "../shared/useAction.js";
import { post } from "./api.js";
import { egp, when } from "./helpers.js";
import { atmQuery, refreshAll } from "./queries.js";
import { notify } from "./uiState.js";
import { Change, Mono, PageTop, Table, TwoLines } from "./ui.jsx";

const MOVEMENT_NAMES = { refill: "Refill", deposit: "Deposit", withdrawal: "Withdrawal" };

export function AtmPool() {
  const { data, error } = useQuery(atmQuery);

  return (
    <>
      <PageTop title="ATM pool" />
      {error && <LoadMessage error={error} onRetry={() => atmQuery.reload()} />}
      {!data ? !error && <LoadMessage /> : <Pool pool={data} />}
    </>
  );
}

function Pool({ pool }) {
  const facts = [
    ["Withdrawn today", egp(pool.withdrawn_today)],
    ["Deposited today", egp(pool.deposited_today)],
    ["Last refill", pool.last_refill ? when(pool.last_refill) : "Never"],
  ];
  const columns = [
    { title: "Movement", cell: (row) => MOVEMENT_NAMES[row.kind] || row.kind },
    {
      title: "Customer or staff",
      cell: (row) => (row.customer
        ? <TwoLines main={row.customer.name} sub={<Mono>{phoneText(row.customer.phone)}</Mono>} />
        : row.staff),
    },
    { title: "Date and time", cell: (row) => when(row.time) },
    {
      title: "Amount",
      isMoney: true,
      // A withdrawal takes cash out of the pool.
      cell: (row) => <Change piastres={toPiastres(row.amount) * (row.kind === "withdrawal" ? -1 : 1)} />,
    },
    { title: "Pool after", isMoney: true, cell: (row) => egp(row.balance_after) },
  ];

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-8">
        <div className="grid gap-4">
          <div>
            <p className="text-secondary">Cash in the shared ATM pool</p>
            <p className="flex items-baseline gap-3 text-[56px]/[68px] font-semibold tracking-[-0.02em]">
              {amountText(toPiastres(pool.balance))}
              <span className="text-[20px]/[24px] font-medium tracking-normal text-secondary">EGP</span>
            </p>
          </div>
          <dl className="flex divide-x divide-line">
            {facts.map(([label, value]) => (
              <div key={label} className="px-6 first:pl-0">
                <dt className="text-[13px]/[20px] text-muted">{label}</dt>
                <dd className="text-[16px]/[24px] font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Refill />
      </div>
      <section className="grid gap-2 pt-4">
        <h2>Movements</h2>
        <div className="-mx-4">
          <Table columns={columns} rows={pool.movements} emptyText="No movements yet." />
        </div>
      </section>
    </>
  );
}

function Refill() {
  const [typed, setTyped] = useState("");
  const { piastres, error: amountError } = readMoney(typed);
  const { run, isBusy, error, setError } = useAction();

  async function refill() {
    await post("staff/atm-pool/fund/", { amount: piastresToApi(piastres) });
    notify("Pool refilled.");
    setTyped("");
    refreshAll();
  }

  function submit(event) {
    event.preventDefault();
    if (piastres) run(refill);
    else if (!typed.trim()) setError("Enter an amount first.");
  }

  function change(value) {
    setTyped(value);
    setError("");
  }

  return (
    <form className="grid gap-3 pt-1" onSubmit={submit} noValidate>
      <div className="flex items-start gap-3">
        <div className="w-60">
          <MoneyField id="refill" label="Refill amount" value={typed} onChange={change} error={amountError} />
        </div>
        {/* the space above is the label of the field */}
        <Button type="submit" className="mt-7 min-h-13" isReady={Boolean(piastres)} disabled={isBusy}>Refill pool</Button>
      </div>
      {error && <Note isBad>{error}</Note>}
    </form>
  );
}
