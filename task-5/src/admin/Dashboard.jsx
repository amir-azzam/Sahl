import React from "react";
import { Icon } from "../shared/icons.jsx";
import { api, getList } from "./api.js";
import { byId, egp, int, useLoad } from "./helpers.js";
import { BillForm, TransactionPanel } from "./Panels.jsx";
import { ErrorBox, LoadingRows, PageTop, TransactionTable } from "./ui.jsx";

export function Dashboard({ admin }) {
  const { data, error } = useLoad(async () => {
    const [stats, latest] = await Promise.all([
      api("staff/stats/"),
      getList("transactions", {
        "include[]": ["customer.*", "receiver.*"],
        "sort[]": "-time",
        per_page: 8,
      }),
    ]);
    admin.setUnpaidBills(stats.unpaid_bills);
    return { stats, latest };
  }, [admin.reloadCount]);

  return (
    <>
      <PageTop
        eyebrow="Overview"
        title="Dashboard"
        sub="Live numbers from the Zilo-Cash database."
      >
        <button className="btn btn-ghost" onClick={admin.reload}>
          <Icon name="history" /> Refresh
        </button>
      </PageTop>
      {error && <div className="card"><ErrorBox>{error}</ErrorBox></div>}
      {!error && !data && <LoadingRows count={8} />}
      {data && <DashboardCards admin={admin} stats={data.stats} latest={data.latest} />}
    </>
  );
}

function DashboardCards({ admin, stats, latest }) {
  const people = byId(latest.customers);
  const openTransaction = (txn) =>
    admin.openPanel(<TransactionPanel admin={admin} txn={txn} people={people} />);

  return (
    <>
      <section className="kpis">
        <NumberCard
          icon="user"
          label="Customers"
          value={int(stats.customers)}
          sub={`${int(stats.active_customers)} active`}
        />
        <NumberCard
          icon="lock"
          label="Money in wallets"
          value={egp(stats.total_balance)}
          sub={`+ ${egp(stats.total_credit)} mobile credit`}
        />
        <NumberCard
          icon="shield"
          label="Zilo profit (fees)"
          value={egp(stats.zilo_profit)}
          sub={`${int(stats.transactions)} transactions in total`}
          isGold
        />
        <NumberCard
          icon="swap"
          label="Today"
          value={`${int(stats.today_transactions)} transactions`}
          sub={`${egp(stats.today_volume)} moved · ${egp(stats.today_fees)} fees`}
        />
      </section>
      <section className="grid-2">
        <div className="card">
          <div className="card-head"><h2>Money moved, last 14 days</h2><span>EGP per day</span></div>
          <DailyChart days={stats.daily} />
        </div>
        <div className="card">
          <div className="card-head"><h2>Transactions by type</h2><span>all time</span></div>
          <KindBars rows={stats.by_kind} />
        </div>
      </section>
      <section className="grid-2">
        <div className="card table-card">
          <div className="card-head" style={{ padding: "18px 18px 0" }}>
            <h2>Latest transactions</h2>
            <button
              className="btn btn-ghost"
              style={{ minHeight: 34 }}
              onClick={() => admin.go("transactions")}
            >
              See all <Icon name="chevronRight" />
            </button>
          </div>
          <TransactionTable
            rows={latest.transactions}
            people={people}
            onOpen={openTransaction}
            isShort
          />
        </div>
        <div className="card">
          <div className="card-head"><h2>Unpaid bills</h2><span>waiting for customers</span></div>
          <div className="kpi">
            <div className="val">{int(stats.unpaid_bills)}</div>
            <div className="sub">{egp(stats.unpaid_bills_amount)} in total</div>
          </div>
          <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              className="btn btn-primary"
              onClick={() => admin.openPanel(<BillForm admin={admin} />)}
            >
              <Icon name="bill" /> Add a bill
            </button>
            <button className="btn btn-ghost" onClick={() => admin.go("bills")}>Manage bills</button>
          </div>
        </div>
      </section>
    </>
  );
}

function NumberCard({ icon, label, value, sub, isGold = false }) {
  return (
    <div className="card kpi">
      <span className="lbl"><span className="tile"><Icon name={icon} /></span>{label}</span>
      <span className={isGold ? "val gold" : "val"}>{value}</span>
      <span className="sub">{sub}</span>
    </div>
  );
}

// Bar chart drawn as SVG. A bigger value means a smaller y, because y = 0 is the top.
function DailyChart({ days }) {
  const width = 640;
  const height = 220;
  const pad = { left: 56, right: 8, top: 10, bottom: 26 };
  const floor = height - pad.bottom;

  // Round the top of the chart up to a clean number, for example 4,300 -> 5,000.
  const biggest = Math.max(1, ...days.map((day) => Number(day.volume)));
  const unit = 10 ** Math.floor(Math.log10(biggest));
  const chartTop = Math.ceil(biggest / unit) * unit;

  const slot = (width - pad.left - pad.right) / days.length;
  const toY = (value) => pad.top + (floor - pad.top) * (1 - value / chartTop);

  return (
    <svg
      className="chart"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Money moved per day"
    >
      {[0, chartTop / 2, chartTop].map((value) => (
        <g key={value}>
          <line className="grid" x1={pad.left} x2={width - pad.right} y1={toY(value)} y2={toY(value)} />
          <text x={pad.left - 8} y={toY(value) + 4} textAnchor="end">{int(value)}</text>
        </g>
      ))}
      {days.map((day, index) => {
        const volume = Number(day.volume);
        const x = pad.left + index * slot + slot * 0.18;
        const barHeight = volume > 0 ? Math.max(2, floor - toY(volume)) : 0;
        const label = new Date(`${day.date}T12:00`).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
        });
        const showLabel = index % 2 === 0 || index === days.length - 1;
        return (
          <g key={day.date}>
            <rect
              className="bar"
              x={x}
              y={floor - barHeight}
              width={slot * 0.64}
              height={barHeight}
              rx="4"
            >
              <title>{`${label}: ${egp(volume)} · ${day.count} transactions`}</title>
            </rect>
            {showLabel && (
              <text x={x + slot * 0.32} y={height - 8} textAnchor="middle">{label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function KindBars({ rows }) {
  if (rows.length === 0) return <div className="empty">No transactions yet.</div>;
  const biggest = Math.max(...rows.map((row) => row.count));
  return (
    <div className="kinds">
      {rows.map((row) => (
        <div className="kind-row" key={row.kind}>
          <span>{row.kind}</span>
          <span className="track">
            <span
              className="fill"
              style={{ width: `${(row.count / biggest) * 100}%`, display: "block" }}
            />
          </span>
          <b>{int(row.count)}</b>
        </div>
      ))}
    </div>
  );
}
