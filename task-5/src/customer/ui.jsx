import React, { useState } from "react";
import { Icon, LogoMark } from "../shared/icons.jsx";
import { egp, fee, initials, txnInfo, when } from "./helpers.js";

export function Eyebrow({ children }) {
  return <p className="eyebrow">{children}</p>;
}

export function Heading({ title, sub }) {
  return (
    <div className="heading">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
  );
}

export function Banner({ children }) {
  return (
    <div className="banner">
      <Icon name="warning" />
      <span>{children}</span>
    </div>
  );
}

// Shown while data is on its way from Django, or when it could not come.
export function LoadMessage({ error, onRetry }) {
  if (!error) return <p className="muted" role="status">Loading…</p>;
  return (
    <>
      <Banner>{error}</Banner>
      {onRetry && <button className="btn btn-secondary" onClick={onRetry}>Try again</button>}
    </>
  );
}

// Text input. mode="numeric" keeps digits only.
export function Field({ id, label, value, onChange, mode = "text", hint, ...inputProps }) {
  function handleChange(event) {
    const text = event.target.value;
    onChange(mode === "numeric" ? text.replace(/\D/g, "") : text);
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        value={value}
        onChange={handleChange}
        inputMode={mode}
        autoComplete="off"
        {...inputProps}
      />
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

// One invisible input on top of four boxes.
export function PinBoxes({ id, label, value, onChange, inputRef }) {
  const [focused, setFocused] = useState(false);

  function handleChange(event) {
    const pin = event.target.value.replace(/\D/g, "").slice(0, 4);
    onChange(pin);
    if (pin.length === 4) event.target.blur();
  }

  function boxClass(index) {
    if (index < value.length) return "box filled";
    return focused && index === value.length ? "box active" : "box";
  }

  return (
    <div className="field">
      <span className="label" id={`${id}-l`}>{label}</span>
      <div className="pin">
        <input
          id={id}
          ref={inputRef}
          value={value}
          onChange={handleChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          maxLength={4}
          autoComplete="one-time-code"
          aria-labelledby={`${id}-l`}
        />
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={boxClass(index)}>
            {index < value.length ? "•" : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ThemeTile({ app }) {
  return (
    <button
      type="button"
      className="theme-tile"
      onClick={app.toggleTheme}
      aria-label={app.day ? "Switch to dark mode" : "Switch to light mode"}
    >
      <Icon name={app.day ? "moon" : "sun"} />
    </button>
  );
}

export function BackBar({ title, onBack, className = "" }) {
  return (
    <div className={`back-bar ${className}`}>
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
        <Icon name="chevronLeft" />
      </button>
      {title}
    </div>
  );
}

export function TabHeader({ app, title, desktopTitle = title, showAvatar = true }) {
  return (
    <div className="tab-header">
      <LogoMark size={32} />
      <span className="grow">
        <span className="mobile-only">{title}</span>
        <span className="desktop-only">{desktopTitle}</span>
      </span>
      {showAvatar && (
        <button className="avatar-btn" onClick={() => app.go("profile")} aria-label="Profile">
          {initials(app.user.name)}
        </button>
      )}
    </div>
  );
}

export function NavRow({ icon, title, sub, onClick, arrow = true }) {
  return (
    <button type="button" className="nav-row" onClick={onClick}>
      <span className="tile"><Icon name={icon} /></span>
      <span className="txt">
        <span className="t">{title}</span>
        {sub && <span className="s">{sub}</span>}
      </span>
      {arrow && <Icon name="chevronRight" className="chev" />}
    </button>
  );
}

export function Line({ label, value, total = false }) {
  return (
    <div className={total ? "line total" : "line"}>
      <span className="l">{label}</span>
      <span className="v">{value}</span>
    </div>
  );
}

// rows: extra [label, value] pairs above the amount. children: extra lines below the total.
export function Summary({ amount, feeValue = fee(amount), rows = [], children }) {
  return (
    <div className="card pad14 summary">
      {rows.map(([label, value]) => <Line key={label} label={label} value={value} />)}
      <Line label="Amount" value={egp(amount)} />
      <Line label="Fee 1%" value={egp(feeValue)} />
      <Line label="Total" value={egp(amount + feeValue)} total />
      {children}
    </div>
  );
}

function TxnRow({ app, txn, className }) {
  const info = txnInfo(txn);
  // Money in shows the amount. Money out shows what left the wallet: amount + fee.
  const amount = info.incoming ? `+${egp(txn.amount)}` : `−${egp(txn.amount + txn.fee)}`;
  const openReceipt = () => app.setSheet({ type: "receipt", txn });

  return (
    <button
      className={className}
      onClick={openReceipt}
      aria-label={`${info.title}, ${when(txn.time)}, ${amount}`}
    >
      <span className={info.incoming ? "tile tile-in" : "tile"}><Icon name={info.icon} /></span>
      <span className="txt">
        <span className="t">{info.title}</span>
        <span className="s">{info.sub ? `${info.sub} · ` : ""}{when(txn.time)}</span>
      </span>
      <span className={info.incoming ? "amt in" : "amt"}>{amount}</span>
    </button>
  );
}

// mobileCount: rows after this number only show on desktop.
export function TxnList({ app, list, mobileCount = list.length }) {
  if (list.length === 0) {
    return (
      <div className="card empty">
        <Icon name="history" />
        <b>No transactions yet</b>
        <span>Wallet transactions will appear here.</span>
      </div>
    );
  }
  return (
    <div className="card tight txn-list">
      {list.map((txn, index) => (
        <TxnRow
          key={txn.id}
          app={app}
          txn={txn}
          className={index < mobileCount ? "txn" : "txn desktop-only"}
        />
      ))}
    </div>
  );
}
