// How one SMS shows now. A code is masked the moment it expires, before the next poll says so.
export const CODE_MESSAGE = /^(Your Sahl ATM code) is ([0-9]{6}|•{6})\. (.*)$/;

// The time of the next code that expires, or null.
export function nextExpiry(messages, now) {
  const times = messages.map((message) => Date.parse(message.code_expires_at)).filter((time) => time > now);
  return times.length ? Math.min(...times) : null;
}

export function readSms(message, now) {
  const [, start, code, rest] = message.text.match(CODE_MESSAGE) || [];
  const isExpired = Boolean(message.code_expires_at) && new Date(message.code_expires_at) <= now;
  const isHidden = Boolean(code) && (code.startsWith("•") || isExpired);
  return {
    start,
    code: isHidden ? "••••••" : code,
    rest,
    isHidden,
    isUnread: !message.is_read && !isHidden,
    canCopy: Boolean(code) && !isHidden && Boolean(message.code_expires_at),
  };
}
