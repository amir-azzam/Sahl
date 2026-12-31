const DAY = 24 * 60 * 60 * 1000;

// "10:26"
export const clockText = (date) =>
  date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

// "30 Dec"
export const shortDate = (date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// "6 January 2027", in Cairo time like the server's messages.
export const longDate = (date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Cairo" });

export function dayName(date) {
  const names = { "-1": "Yesterday", 0: "Today", 1: "Tomorrow" };
  const daysAway = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
  return names[daysAway] || shortDate(date);
}

// "Today at 10:26", "30 Dec at 10:26". isInline: inside a sentence, "Ends tomorrow at 12:51".
export function whenText(date, isInline = false) {
  const day = dayName(date);
  return `${isInline ? day.replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase()) : day} at ${clockText(date)}`;
}
