// The last 7 days of the wallet balance. The newest day has the champagne dot.
import { shortDate } from "../shared/dates.js";
import { signed } from "../shared/money.js";

const pounds = (piastres) => Math.round(piastres / 100).toLocaleString("en-US");
const weekday = (date) => `${date.toLocaleDateString("en-GB", { weekday: "short" })} ${date.getDate()}`;

// About five round gridlines around the values.
function scale(values) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(max, 10000);
  const rough = span / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((factor) => factor * size >= rough) * size;
  const low = Math.floor(min / step) * step;
  const high = Math.max(low + step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => low + index * step);
  return { ticks, y: (value) => 100 - ((value - low) / (high - low)) * 100 };
}

function Path({ xs, ys }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
      <polyline points={xs.map((x, index) => `${x},${ys[index]}`).join(" ")} fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const Dot = ({ x, y, isLatest }) => (
  <span aria-hidden="true" style={{ left: `${x}%`, top: `${y}%` }}
    className={`absolute -translate-1/2 rounded-full ${isLatest ? "size-3 bg-accent ring-4 ring-accent/20" : "size-2 bg-ink"}`} />
);

function Change({ days }) {
  const change = days.at(-1).balanceP - days[0].balanceP;
  return (
    <p className="text-[14px]/[20px] text-muted">
      <span className={`font-semibold ${change > 0 ? "text-credit" : "text-ink"}`}>{signed(change)}</span> since {shortDate(days[0].date)}
    </p>
  );
}

// isTight: a notice is above, so the phone line is lower and the tab bar stays clear.
export function BalanceChart({ days, isTight = false }) {
  const { ticks, y } = scale(days.map((day) => day.balanceP));
  const ys = days.map((day) => y(day.balanceP));
  const wide = days.map((_, index) => ((index + 0.5) / days.length) * 100);
  const narrow = days.map((_, index) => (index / (days.length - 1)) * 100);
  const last = days.length - 1;
  const summary = days.map((day) => `${shortDate(day.date)}: ${pounds(day.balanceP)}`).join(", ");

  return (
    <section aria-label="Balance history" className="grid gap-4 max-[941px]:gap-0">
      <div className="flex items-baseline justify-between gap-4 max-[941px]:hidden">
        <h2>Balance history</h2>
        <span className="text-[14px]/[20px] text-muted">Last 7 days</span>
      </div>
      <Change days={days} />
      <p className="sr-only">{summary}</p>

      {/* computer: gridlines and a label under each day */}
      <div aria-hidden="true" className="mt-4 ml-14 max-[941px]:hidden">
        <div className="relative h-56">
          {ticks.map((tick) => (
            <div key={tick} className="absolute inset-x-0 border-t border-line" style={{ top: `${y(tick)}%` }}>
              <span className="absolute right-full -translate-y-1/2 pr-3 text-[12px]/[16px] text-muted">{pounds(tick)}</span>
            </div>
          ))}
          <Path xs={wide} ys={ys} />
          {wide.map((x, index) => <Dot key={index} x={x} y={ys[index]} isLatest={index === last} />)}
          <span className="absolute -translate-x-1/2 -translate-y-full pb-3 text-[14px]/[20px] font-semibold"
            style={{ left: `${wide[last]}%`, top: `${ys[last]}%` }}>
            {pounds(days[last].balanceP)}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-7 text-center text-[12px]/[16px] text-muted">
          {days.map((day, index) => (
            <span key={index} className={index === last ? "font-semibold text-ink" : ""}>{weekday(day.date)}</span>
          ))}
        </div>
      </div>

      {/* phone: a small line with its first and last value */}
      <div aria-hidden="true" className="min-[941px]:hidden">
        {/* the halo of the last dot is 10px wide, so the line stops 10px before the margin */}
        <div className={`relative mr-2.5 ${isTight ? "mt-2.5 h-12" : "mt-3.5 h-15"}`}>
          <Path xs={narrow} ys={ys} />
          <Dot x={100} y={ys[last]} isLatest />
        </div>
        <div className="mt-1 flex justify-between text-[12px]/[16px] text-muted">
          <span>{shortDate(days[0].date)} <b className="ml-1.5 font-semibold text-secondary">{pounds(days[0].balanceP)}</b></span>
          <span>Today <b className="ml-1.5 font-semibold text-secondary">{pounds(days[last].balanceP)}</b></span>
        </div>
      </div>
    </section>
  );
}
