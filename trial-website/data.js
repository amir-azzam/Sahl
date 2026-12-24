// Demo data so the website works with no server. Same shapes and rules as the Django API (task-3):
// 1% fee, cash in never fails for balance, mobile recharge gives 70% credit.
window.DEMO = {
  user: { id: 1, name: "Nour Ahmed", phone: "01012345678", pin: "1234", balance: 12450.75, credit: 85.4 },
  people: {
    2: { id: 2, name: "Omar Hassan", phone: "01198765432" },
    3: { id: 3, name: "Mariam Adel", phone: "01255501234" },
  },
  // newest first; minutes ago keeps "Today / Yesterday" labels true on any day
  transactions: [
    { kind: "Cash in", amount: 2000, fee: 20, ago: 35, ref: "ZC-48213" },
    { kind: "Send money", amount: 350, fee: 3.5, ago: 180, to: 2, ref: "ZC-48190" },
    { kind: "Bill", amount: 412.6, fee: 4.13, ago: 60 * 26, details: "Electricity bill to North Cairo Electricity for 01012345678", ref: "ZC-48077" },
    { kind: "Send money", amount: 500, fee: 5, ago: 60 * 30, from: 3, ref: "ZC-48012" },
    { kind: "Mobile recharge", amount: 100, fee: 1, ago: 60 * 24 * 3, ref: "ZC-47950" },
    { kind: "Tuition", amount: 4500, fee: 45, ago: 60 * 24 * 6, details: "Tuition to Cairo University for student 20231187", ref: "ZC-47811" },
    { kind: "Cash out", amount: 800, fee: 8, ago: 60 * 24 * 9, ref: "ZC-47702" },
    { kind: "Bill", amount: 189, fee: 1.89, ago: 60 * 24 * 12, details: "Internet bill to WE Home Internet for 22841197", ref: "ZC-47655" },
  ],
  companies: [
    { id: 1, name: "North Cairo Electricity", category: "Electricity", usesPhone: true, due: 412.6 },
    { id: 2, name: "Cairo Water", category: "Water", usesPhone: true, due: 96.25 },
    { id: 3, name: "Town Gas", category: "Gas", usesPhone: true, due: 0 },
    { id: 4, name: "WE Home Internet", category: "Internet", usesPhone: false, idLabel: "Landline number", due: 189 },
    { id: 5, name: "Orange Postpaid", category: "Mobile", usesPhone: false, idLabel: "Account number", due: 245.5 },
  ],
  institutions: [
    { id: 1, name: "Cairo University", kind: "college" },
    { id: 2, name: "Ain Shams University", kind: "college" },
    { id: 3, name: "German University in Cairo", kind: "college" },
    { id: 4, name: "Manor House School", kind: "school" },
    { id: 5, name: "El Alsson School", kind: "school" },
  ],
};
