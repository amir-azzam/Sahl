// The 1% fee, only to show it before paying. Django works out the real one.
// Counted in piasters, so 178.50 gives 1.79 exactly like Django.
export const fee = (amount) => Math.round(Math.round(amount * 100) / 100) / 100;
export const withFee = (amount) => Math.round((amount + fee(amount)) * 100) / 100;
export const egp = (amount) =>
  `${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)} EGP`;

export function phoneFmt(phone) {
  if (!phone) return "";
  return phone.length === 11
    ? `${phone.slice(0, 3)} ${phone.slice(3, 7)} ${phone.slice(7)}`
    : phone;
}

export function parseAmount(value) {
  const amount = Number.parseFloat(String(value || "").replace(/,/g, ""));
  return Number.isFinite(amount) && amount > 0
    ? Math.round(amount * 100) / 100
    : null;
}

export function when(date) {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  if (date.toDateString() === now.toDateString()) return `Today, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function fullDate(date) {
  const day = date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day}, ${time}`;
}

export function txnInfo(transaction) {
  const received = transaction.isReceived;
  const incoming = transaction.kind === "Cash in" || received;
  const label = received ? "From" : "To";
  const other = (transaction.details || "")
    .split(" to ")
    .slice(1)
    .join(" to ")
    .split(" for ")[0];

  if (transaction.kind === "Cash in") {
    return {
      icon: "cashIn",
      title: "Cash in",
      incoming,
      label,
      other: "Your Zilo-Cash wallet",
    };
  }
  if (transaction.kind === "Cash out") {
    return { icon: "cashOut", title: "Cash out", incoming, label, other: "Cash" };
  }
  if (transaction.kind === "Send money") {
    const { person } = transaction;
    return {
      icon: received ? "receive" : "send",
      title: person ? person.name : "Money sent",
      sub: received ? "Received" : "Sent",
      incoming,
      label,
      other: person ? `${person.name} · ${phoneFmt(person.phone)}` : "",
    };
  }
  if (transaction.kind === "Bill") {
    return {
      icon: "bill",
      title: transaction.details.split(" to ")[0],
      incoming,
      label,
      other,
    };
  }
  if (transaction.kind === "Tuition") {
    return { icon: "cap", title: "Tuition payment", incoming, label, other };
  }
  if (transaction.kind === "Mobile recharge") {
    return {
      icon: "phone",
      title: "Mobile recharge",
      incoming,
      label,
      other: "Your mobile credit",
    };
  }
  return {
    icon: "swap",
    title: transaction.kind,
    incoming,
    label,
    other: transaction.details || "",
  };
}

export const initials = (name) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "Z";

export const BILL_KINDS = ["Bill", "Tuition", "Mobile recharge"];
