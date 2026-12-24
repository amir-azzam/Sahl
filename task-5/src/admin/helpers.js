const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const egp = (value) => `${money.format(Number(value || 0))} EGP`;
export const int = (value) => new Intl.NumberFormat("en-US").format(value || 0);

export function phoneFmt(phone) {
  if (phone?.length !== 11) return phone || "";
  return `${phone.slice(0, 3)} ${phone.slice(3, 7)} ${phone.slice(7)}`;
}

export function when(value) {
  const date = new Date(value);
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time}`;
}

// [{ id: 7, name: "Nour" }] -> { 7: { id: 7, name: "Nour" } }
export const byId = (list = []) => Object.fromEntries(list.map((item) => [item.id, item]));

export const KIND_ICONS = {
  "Cash in": "cashIn",
  "Cash out": "cashOut",
  "Send money": "send",
  Bill: "bill",
  Tuition: "cap",
  "Mobile recharge": "phone",
};

export { useLoad } from "../shared/useLoad.js";
