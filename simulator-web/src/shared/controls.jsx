// The controls that the wallet, the admin and the portal share.
import { Icon } from "./icons.jsx";

const BASE =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-control px-5 text-[15px]/[20px] font-semibold " +
  "whitespace-nowrap transition duration-150 ease-sahl enabled:active:scale-98 disabled:opacity-60";
const LOOKS = {
  primary: "bg-fill text-on-fill enabled:hover:bg-hover",
  quiet: "bg-raised text-ink enabled:hover:brightness-95 dark:enabled:hover:brightness-125",
  danger: "bg-danger text-[#FFFFFF] enabled:hover:bg-danger-hover",
};
const IDLE = "cursor-not-allowed border border-idle-line bg-idle font-medium text-on-idle active:scale-100!";
export const LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg text-[14px]/[20px] font-semibold underline " +
  "decoration-current/30 underline-offset-[5px] hover:decoration-current disabled:opacity-60";

// isReady = false: the button looks idle but still answers a tap, so it can say what is missing.
export function Button({ look = "primary", isReady = true, type = "button", className = "", ...props }) {
  return (
    <button type={type} aria-disabled={!isReady || undefined}
      className={`${BASE} ${isReady ? LOOKS[look] : IDLE} ${className}`} {...props} />
  );
}

export function TextButton({ className = "", type = "button", ...props }) {
  return <button type={type} className={`${LINK} ${className}`} {...props} />;
}

const INPUT =
  "min-h-13 w-full min-w-0 rounded-control border border-edge bg-surface px-4 text-[16px]/[24px] font-medium " +
  "text-ink placeholder:font-normal placeholder:text-muted focus-visible:border-accent focus-visible:-outline-offset-1 " +
  "disabled:opacity-70";
const LABEL = "text-[14px]/[20px] font-medium text-secondary";

export function Field({ id, label, value, onChange, error = "", hint = "", suffix = "", icon = "", inputClass = "", ref, ...props }) {
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className={LABEL}>{label}</label>
      <span className="relative">
        {icon && <Icon name={icon} className="pointer-events-none absolute top-4 left-4 size-5 text-secondary" />}
        <input id={id} ref={ref} value={value} autoComplete="off" aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? `${id}-help` : undefined}
          onChange={onChange && ((event) => onChange(event.target.value))}
          className={`${INPUT} ${suffix ? "pr-16" : ""} ${icon ? "pl-12" : ""} ${inputClass}`} {...props} />
        {suffix && <span aria-hidden="true" className="absolute top-4 right-4 text-[15px]/[20px] text-secondary">{suffix}</span>}
      </span>
      {(error || hint) && (
        <span id={`${id}-help`} role={error ? "alert" : undefined}
          className={`text-[14px]/[20px] ${error ? "text-error" : "text-muted"}`}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

export const MoneyField = (props) => <Field suffix="EGP" inputMode="decimal" placeholder="0.00" {...props} />;

export function SelectField({ id, label, value, onChange, children, ...props }) {
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className={LABEL}>{label}</label>
      <select id={id} value={value} className={INPUT}
        onChange={onChange && ((event) => onChange(event.target.value))} {...props}>
        {children}
      </select>
    </div>
  );
}

// A line of help, or an error when isBad.
export function Note({ isBad = false, icon = isBad ? "alert" : "", children }) {
  return (
    <div role={isBad ? "alert" : undefined}
      className={`flex items-start gap-2.5 text-[14px]/[20px] ${isBad ? "text-error" : "text-secondary"}`}>
      {icon && <Icon name={icon} />}
      <div>{children}</div>
    </div>
  );
}

export function Switch({ checked, onChange, disabled = false, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="group inline-flex min-h-11 items-center gap-3 rounded-lg text-[15px]/[20px] font-medium disabled:opacity-60">
      <span>{label}</span>
      <SwitchTrack />
    </button>
  );
}

// The track of a switch. It reads aria-checked from the parent with class "group".
export function SwitchTrack() {
  return (
    <span aria-hidden="true"
      className="relative h-[26px] w-11 shrink-0 rounded-full bg-edge transition group-aria-checked:bg-fill">
      <span className="absolute top-[3px] left-[3px] size-5 rounded-full bg-[#FFFFFF] transition group-aria-checked:translate-x-[18px] group-aria-checked:bg-on-fill" />
    </span>
  );
}

// A two-way (or three-way) control. options: [value, text] pairs.
export function Segmented({ label, value, options, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-2xl bg-raised p-1">
      {options.map(([option, text]) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}
          className="min-h-11 flex-1 rounded-[10px] px-3 text-[15px]/[20px] font-semibold text-secondary aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-line dark:aria-pressed:bg-[#34343B]">
          {text}
        </button>
      ))}
    </div>
  );
}

const ROW_LOOKS = { total: "font-semibold text-[16px]/[24px] border-t border-line pt-3.5", mono: "font-mono" };

// rows: [label, value, look] lines. look is "total" or "mono".
export function Rows({ rows }) {
  return (
    <dl className="grid gap-3">
      {rows.map(([label, value, look]) => (
        <div key={label} className={`flex items-baseline justify-between gap-4 ${look === "total" ? ROW_LOOKS.total : ""}`}>
          <dt className={look === "total" ? "text-ink" : "text-secondary"}>{label}</dt>
          <dd className={`min-w-0 text-right break-words ${look === "total" ? "font-semibold" : "font-medium"} ${look === "mono" ? ROW_LOOKS.mono : ""}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Shown while data is on its way from Django, or when it could not come.
export function LoadMessage({ error, onRetry }) {
  if (!error) return <p role="status" className="py-4 text-muted">Loading…</p>;
  return (
    <div className="grid justify-items-start gap-3 py-2">
      <Note isBad>{error}</Note>
      {onRetry && <Button look="quiet" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

const AVATAR_SIZES = { small: "size-9 text-[12px]", normal: "size-10 text-[13px]", large: "size-14 text-[17px]" };

export function Avatar({ name, icon, size = "normal", className = "" }) {
  const initials = (name || "").trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  return (
    <span aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-raised font-semibold text-secondary ${AVATAR_SIZES[size]} ${className}`}>
      {icon ? <Icon name={icon} /> : initials}
    </span>
  );
}

// The sun or moon button of the two themes.
export function ThemeButton({ theme, onClick, hasText = false, className = "" }) {
  const next = theme === "light" ? "dark" : "light";
  return (
    <button type="button" onClick={onClick} aria-label={`Use ${next} theme`} className={className}>
      <Icon name={theme === "light" ? "moon" : "sun"} />
      {hasText && <span className="max-[941px]:hidden">{next === "dark" ? "Dark mode" : "Light mode"}</span>}
    </button>
  );
}
