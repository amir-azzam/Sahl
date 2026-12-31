// Money is kept in whole piastres (100 piastres are one pound) so the 1% fee is always exact.
import { toLatinDigits } from "./phone.js";

export function toPiastres(text) {
  const [pounds, fraction = ""] = String(text || 0).split(".");
  const sign = pounds.startsWith("-") ? -1 : 1;
  return sign * (Math.abs(Number(pounds)) * 100 + Number(fraction.padEnd(2, "0")));
}

const cents = (value) => String(value % 100).padStart(2, "0");
export const piastresToApi = (value) => `${Math.floor(value / 100)}.${cents(value)}`;
export const amountText = (value) => `${Math.floor(value / 100).toLocaleString("en-US")}.${cents(value)}`;
export const egp = (value) => `${amountText(value)}\u00a0EGP`;
export const signed = (value) => `${value < 0 ? "−" : "+"}${egp(Math.abs(value))}`;
export const HIDDEN_MONEY = "••••••\u00a0EGP";

// Django rounds half a piastre up.
export const feeOf = (value) => Math.floor((value + 50) / 100);
// The biggest amount that still fits together with its fee: feeOf turned around.
export const mostWithFee = (value) => Math.floor((value * 100 + 49) / 101);

const BIGGEST = 999999999999; // the largest amount Django can save

// Reads what a person typed as money. Gives { piastres } when it is good, { error } when it is
// wrong, or neither while it is empty or not finished ("12.").
export function readMoney(typed, min = 1, max = BIGGEST) {
  const text = toLatinDigits(typed.trim()).replace("٫", ".");
  if (text.includes(",")) return { error: "Use a dot and no commas, like 1500.50" };
  if (text === "" || /^\d+\.$/.test(text)) return {};
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { error: "Use numbers only, like 250 or 99.50" };

  const piastres = toPiastres(text);
  if (piastres === 0) return { error: "Enter an amount above zero" };
  if (piastres < min) return { error: `The smallest amount is ${egp(min)}` };
  if (piastres > max) return { error: `The largest amount is ${egp(max)}` };
  return { piastres };
}
