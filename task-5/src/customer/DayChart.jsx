import { useState } from "react";
import { Segmented } from "../shared/controls.jsx";
import { shortDate } from "../shared/dates.js";
import { egp } from "../shared/money.js";
import { sumMoney } from "./helpers.js";

// One { date, piastres } for each day, oldest first.
function sumDays(txns, direction, count) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (count - 1 - index));
    const nextDay = new Date(date);
    nextDay.setDate(nextDay.getDate() + 1);
    return { date, piastres: sumMoney(txns, direction, date, nextDay) };
  });
}

function Chart({ days, title }) {
  // Start on the latest day with money, or today when there is none.
  const [picked, setPicked] = useState(() => {
    const latest = days.findLastIndex((day) => day.piastres > 0);
    return latest < 0 ? days.length - 1 : latest;
  });
  const max = Math.max(1, ...days.map((day) => day.piastres));
  const value = `${shortDate(days[picked].date)}, ${egp(days[picked].piastres)}`;
  // 30 days only have room for some dates. The chosen one is always written, so its neighbours give way.
  const hasDate = (i) =>
    days.length === 7 || i === picked || ((i % 5 === 0 || i === 29) && Math.abs(i - picked) > 1);

  return (
    <div className="grid gap-2">
      <output htmlFor="day" className="font-semibold">{value}</output>
      <div className="relative">
        <input id="day" type="range" min="0" max={days.length - 1} value={picked} aria-label={`${title} by day`}
          aria-valuetext={value} onChange={(event) => setPicked(Number(event.target.value))}
          className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
        <div aria-hidden="true" className="flex h-32 items-end gap-1 border-b border-line peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent">
          {days.map((item, i) => (
            <i key={i} className={`min-h-0.5 flex-1 ${picked === i ? "bg-ink" : "bg-open"}`}
              style={{ height: `${(100 * item.piastres) / max}%` }} />
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="flex gap-1 text-center text-[12px]/[16px] text-muted">
        {days.map(({ date }, i) => (
          <span key={i} className={`w-0 flex-1 overflow-visible whitespace-nowrap ${picked === i ? "font-semibold text-ink" : ""}`}>
            {hasDate(i) ? date.getDate() : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function DayTable({ days, title }) {
  return (
    <div className="max-h-64 overflow-auto rounded-control border border-line" tabIndex={0} role="region" aria-label={`${title} by day`}>
      <table className="w-full text-left text-[14px]/[20px]">
        <thead className="text-muted">
          <tr><th className="px-4 py-2 font-medium">Day</th><th className="px-4 py-2 text-right font-medium">{title}</th></tr>
        </thead>
        <tbody>
          {[...days].reverse().map((day) => (
            <tr key={day.date.getTime()} className="border-t border-line">
              <td className="px-4 py-2">{shortDate(day.date)}</td>
              <td className="px-4 py-2 text-right">{egp(day.piastres)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Total({ app, direction, count, selected, onSelect }) {
  const days = sumDays(app.txns, direction, count * 2);
  const sum = (list) => list.reduce((total, day) => total + day.piastres, 0);

  return (
    <button type="button" aria-pressed={selected} onClick={onSelect}
      className="grid gap-1 rounded-2xl border border-line p-4 text-left aria-pressed:border-ink aria-pressed:bg-surface">
      <span className="text-[14px]/[20px] text-secondary">Money {direction}</span>
      <span className="text-[20px]/[28px] font-semibold">{egp(sum(days.slice(count)))}</span>
      <span className="text-[13px]/[20px] text-muted">Previous {count} days<br />{egp(sum(days.slice(0, count)))}</span>
    </button>
  );
}

export function DayChart({ app }) {
  const [direction, setDirection] = useState("out");
  const [count, setCount] = useState(7);
  const [view, setView] = useState("chart");
  const days = sumDays(app.txns, direction, count);
  const title = `Money ${direction}`;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-3">
        <Segmented label="Period" value={count} onChange={setCount} options={[[7, "Last 7 days"], [30, "Last 30 days"]]} />
        <Segmented label="View" value={view} onChange={setView} options={[["chart", "Chart"], ["table", "Table"]]} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {["in", "out"].map((key) => (
          <Total key={key} app={app} direction={key} count={count} selected={direction === key} onSelect={() => setDirection(key)} />
        ))}
      </div>
      {view === "table" ? <DayTable days={days} title={title} /> : <Chart key={title + count} days={days} title={title} />}
    </div>
  );
}
