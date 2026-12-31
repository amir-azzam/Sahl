import { useNow } from "../shared/clock.js";
import { Avatar } from "../shared/controls.jsx";
import { whenText } from "../shared/dates.js";
import { Icon, Wordmark } from "../shared/icons.jsx";
import { capital, HOUR, isLive, timeLeft } from "./helpers.js";
import { Seal } from "./Seal.jsx";
import { ListRow, Money } from "./ui.jsx";

const STATUS_NAMES = { active: "Active", frozen: "Frozen", expired: "Expired", ended: "Ended" };
const groupBy4 = (number) => number.replace(/(.{4})(?=.)/g, "$1 ");

// The metal card. Champagne is only on the rim and the seal.
export function CardFace({ app }) {
  const { card } = app;
  const shown = app.shownNumber;
  const isQuiet = card && card.status !== "active";

  return (
    <div className="@container">
      <div className={`relative isolate aspect-[1.586] w-full overflow-hidden rounded-[5.4cqw] bg-linear-128 from-card to-card-end to-72% text-on-card shadow-xl ${isQuiet ? "brightness-110 saturate-15" : ""}`}>
        <svg viewBox="0 0 350 220.7" aria-hidden="true" className="absolute inset-0 -z-10 size-full">
          <defs>
            <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#F0D9A4" /><stop offset=".52" stopColor="#5A4A2B" /><stop offset="1" stopColor="#EBD29A" />
            </linearGradient>
            <filter id="brushed" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency=".004 1.1" numOctaves="3" seed="8" />
              <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .9 0 0 0 -.36" />
            </filter>
          </defs>
          <rect width="350" height="220.7" filter="url(#brushed)" opacity=".16" />
          <g transform="translate(294 93) scale(1.24)" fill="none" stroke="url(#rim)" strokeWidth=".5" opacity=".45">
            <Seal />
          </g>
          <rect x=".6" y=".6" width="348.8" height="219.5" rx="18.4" fill="none" stroke="url(#rim)" strokeWidth="1.2" />
        </svg>
        <div className="absolute inset-x-[6.6cqw] top-[6.2cqw] flex items-center justify-between text-[max(13px,3.7cqw)] font-medium">
          <Wordmark className="h-[7.4cqw]" />
          <span>{card ? STATUS_NAMES[card.status] : "24 hours"}</span>
        </div>
        {card && (
          <div className="absolute bottom-[16.4cqw] left-[6.6cqw] flex items-center gap-[2cqw] font-mono text-[5.9cqw]/[1.3] font-medium whitespace-pre">
            <span>{shown ? groupBy4(shown.number) : `•••• •••• •••• ${card.last4}`}</span>
            {shown && (
              <button type="button" aria-label="Copy card number" onClick={() => app.copy(shown.number, "Card number copied")}
                className="grid size-11 place-items-center rounded-full hover:bg-on-card/10">
                <Icon name="copy" />
              </button>
            )}
          </div>
        )}
        <div className="absolute inset-x-[6.6cqw] bottom-[6cqw] flex justify-between gap-3 text-[max(13px,3.7cqw)] font-medium text-on-card/80">
          {card ? (
            <>
              <span>Expires <span className="font-mono">{card.expiry}</span></span>
              <span>CVV <span className="font-mono">{shown ? shown.cvv : "•••"}</span></span>
            </>
          ) : (
            <span>{app.user.name}</span>
          )}
        </div>
      </div>
    </div>
  );
}

// How much of the 24 hours is left: one part for each hour, the current one in champagne.
export function CardClock({ card }) {
  const live = isLive(card);
  const now = useNow(live);
  const remaining = live ? Math.max(0, card.expiresAt - now) : 0;
  // The server's clock can be ahead of this one: a new card must not give a part below 0.
  const past = Math.max(0, 24 - Math.ceil(remaining / HOUR));
  const partLook = (index) => (live && index === past ? "bg-accent" : index > past ? "bg-ink" : "bg-ink/15");

  return (
    <div className="grid gap-3">
      <div className="flex items-baseline justify-between gap-4">
        {live && <span className="text-[17px]/[24px] font-semibold">{capital(timeLeft(remaining))}</span>}
        <span className="text-[14px]/[20px] text-muted">{live ? "Ends" : "Ended"} {whenText(card.endedAt || card.expiresAt, true)}</span>
      </div>
      <div aria-hidden="true" className="grid grid-cols-24 gap-1">
        {Array.from({ length: 24 }, (_, index) => <i key={index} className={`h-2 rounded-xs ${partLook(index)}`} />)}
      </div>
    </div>
  );
}

export function Purchases({ app }) {
  const { purchases } = app.card;
  if (purchases.length === 0) return <p className="text-muted">Nothing bought with this card yet.</p>;
  return (
    <ul>
      {purchases.map((item) => (
        <ListRow key={item.id} picture={<Avatar icon="shop" />} title={item.shop} sub={capital(whenText(item.time))}
          end={(
            <span className="text-[15px]/[20px] font-semibold whitespace-nowrap">
              {!app.isHidden && "−"}<Money piastres={item.amountP} isHidden={app.isHidden} />
            </span>
          )} />
      ))}
    </ul>
  );
}
