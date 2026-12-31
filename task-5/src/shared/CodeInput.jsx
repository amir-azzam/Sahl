// One invisible input on top of boxes: the 4-digit PIN and the 6-digit SMS code.
import { digitsOnly } from "./phone.js";

// Keep the cursor after the last digit, so a new digit can never land before an old one.
function keepCursorAtEnd(event) {
  const { value, selectionStart, selectionEnd } = event.target;
  if (selectionStart !== value.length || selectionEnd !== value.length) {
    event.target.setSelectionRange(value.length, value.length);
  }
}

export function CodeInput({
  id, label, length, value, onChange, error = "", isSecret = false, hideLabel = false, ref, ...props
}) {
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-[14px]/[20px] font-medium text-secondary"}>{label}</label>
      <span className="group relative">
        <input id={id} ref={ref} value={value} type={isSecret ? "password" : "text"} inputMode="numeric"
          autoComplete={isSecret ? "off" : "one-time-code"} maxLength={length} onSelect={keepCursorAtEnd}
          onChange={(event) => onChange(digitsOnly(event.target.value).slice(0, length))}
          aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
          className="absolute inset-0 z-10 size-full cursor-text text-[16px] opacity-0" {...props} />
        <span aria-hidden="true" className={`grid gap-2 ${length === 4 ? "grid-cols-4" : "grid-cols-6"}`}>
          {Array.from({ length }, (_, index) => (
            <span key={index}
              className={`grid h-15 place-items-center rounded-[14px] border bg-surface font-mono text-[26px]/[32px] font-medium ${error ? "border-error" : "border-edge"} ${index === Math.min(value.length, length - 1) ? "group-focus-within:border-2 group-focus-within:border-accent" : ""}`}>
              {value[index] && (isSecret ? "•" : value[index])}
            </span>
          ))}
        </span>
      </span>
      {error && <span id={`${id}-error`} role="alert" className="text-[14px]/[20px] text-error">{error}</span>}
    </div>
  );
}
