import { Button, LoadMessage, TextButton } from "../shared/controls.jsx";
import { shortDate } from "../shared/dates.js";
import { toPiastres } from "../shared/money.js";
import { useQuery } from "../shared/query.js";
import { queryText } from "./api.js";
import { byId, count, egp } from "./helpers.js";
import { statsQuery } from "./queries.js";
import { go } from "./route.js";
import { openPanel } from "./uiState.js";
import { generalColumns, Loaded, PageTop, Table } from "./ui.jsx";

const LATEST = queryText({ "include[]": ["customer.*", "receiver.*"], "sort[]": "-time", per_page: 8 });

export function Dashboard() {
  const { data: stats, error } = useQuery(statsQuery);

  return (
    <>
      <PageTop title="Overview">
        <Button look="quiet" onClick={() => statsQuery.reload()}>Refresh</Button>
      </PageTop>
      {!stats ? <LoadMessage error={error} onRetry={() => statsQuery.reload()} /> : <Numbers stats={stats} />}
      <Latest />
    </>
  );
}

// Open sections on the dark page: a line above each one, and no boxes.
const SECTION = "grid content-start gap-4 border-t border-line pt-6";

function Numbers({ stats }) {
  const facts = [
    ["Customers", count(stats.customers), [`${count(stats.active_customers)} active`]],
    ["Money in wallets", egp(stats.total_balance), [`Mobile credit ${egp(stats.total_credit)}`]],
    ["Sahl profit", egp(stats.zilo_profit), [`${count(stats.transactions)} transactions in total`]],
    ["Today", `${count(stats.today_transactions)} transactions`, [`Moved ${egp(stats.today_volume)}`, `Fees ${egp(stats.today_fees)}`]],
  ];

  return (
    <>
      <div className="grid grid-cols-4 divide-x divide-line max-[1240px]:grid-cols-2 max-[1240px]:gap-y-6">
        {facts.map(([label, value, lines]) => (
          <div key={label} className="grid content-start gap-1 px-5 first:pl-0">
            <span className="text-[14px]/[20px] text-muted">{label}</span>
            <span className="text-[24px]/[32px] font-semibold">{value}</span>
            {lines.map((line) => <span key={line} className="text-[13px]/[20px] text-muted">{line}</span>)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-10 max-[1240px]:grid-cols-1">
        <section className={SECTION}>
          <h2>Money moved in the last 14 days, EGP</h2>
          <DailyChart days={stats.daily} />
        </section>
        <section className={SECTION}>
          <h2>Transactions by type</h2>
          <KindBars rows={stats.by_kind} />
        </section>
      </div>
      {/* the number of unpaid bills is already beside Bills in the sidebar */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        <p className="text-secondary">
          <span className="font-semibold text-ink">{egp(stats.unpaid_bills_amount)}</span> in unpaid bills
        </p>
        <div className="flex gap-3">
          <Button look="quiet" onClick={() => openPanel({ type: "bill" })}>Add a bill</Button>
          <Button look="quiet" onClick={() => go("bills")}>Manage bills</Button>
        </div>
      </section>
    </>
  );
}

// The next round number at or above a value: 1, 2, 5 or 10 times a power of ten. Whole piastres.
function roundUp(piastres) {
  const size = 10 ** (String(piastres).length - 1);
  return [1, 2, 5, 10].find((factor) => factor * size >= piastres) * size;
}

function DailyChart({ days }) {
  const volumes = days.map((day) => toPiastres(day.volume));
  const top = roundUp(Math.max(10000, ...volumes));

  return (
    <div role="img" aria-label="Money moved per day, in EGP" className="grid gap-2 pt-2">
      <div className="relative ml-16 h-44">
        {[top, top / 2, 0].map((tick) => (
          <div key={tick} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(tick / top) * 100}%` }}>
            <span className="absolute right-full -translate-y-1/2 pr-3 text-[12px]/[16px] text-muted tabular-nums">{count(tick / 100)}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-2">
          {days.map((day, index) => (
            <i key={day.date} title={`${day.date}: ${egp(day.volume)}, ${day.count} transactions`}
              className="min-h-0.5 flex-1 rounded-t-xs bg-ink/80" style={{ height: `${(volumes[index] / top) * 100}%` }} />
          ))}
        </div>
      </div>
      <div className="ml-16 flex gap-2 text-center text-[12px]/[16px] text-muted">
        {days.map((day, index) => (
          <span key={day.date} className="w-0 flex-1 overflow-visible whitespace-nowrap">
            {index % 2 === 1 ? shortDate(new Date(`${day.date}T12:00`)) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function KindBars({ rows }) {
  if (rows.length === 0) return <p className="text-muted">No transactions yet.</p>;
  const biggest = Math.max(...rows.map((row) => row.count));
  return (
    <div className="grid gap-3">
      {rows.map((row) => (
        <div key={row.kind} className="grid grid-cols-[130px_minmax(0,1fr)_48px] items-center gap-3 text-[14px]/[20px]">
          <span>{row.kind}</span>
          <span className="h-2 bg-raised"><span className="block h-full bg-ink/80" style={{ width: `${(row.count / biggest) * 100}%` }} /></span>
          <span className="text-right">{count(row.count)}</span>
        </div>
      ))}
    </div>
  );
}

function Latest() {
  return (
    <section className="grid gap-2 border-t border-line pt-4">
      <div className="flex items-center justify-between gap-4">
        <h2>Latest transactions</h2>
        <TextButton onClick={() => go("transactions")}>See all</TextButton>
      </div>
      <div className="-mx-4">
        <Loaded name="transactions" query={LATEST}>
          {(data) => {
            const people = byId(data.customers);
            const columns = generalColumns(people).filter((column) => ["From", "To", "Type", "Amount"].includes(column.title));
            return (
              <Table columns={columns} rows={data.transactions} emptyText="No transactions yet."
                onOpen={(record) => openPanel({ type: "txn", record, people })} />
            );
          }}
        </Loaded>
      </div>
    </section>
  );
}
