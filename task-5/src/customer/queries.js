// Server data of the wallet, and what happens when it changes.
import { egp } from "../shared/money.js";
import { createPoll } from "../shared/poll.js";
import { clearQueries, createQuery } from "../shared/query.js";
import * as api from "./api.js";
import { isLive } from "./helpers.js";
import { onSessionEnd, onWalletLocked } from "./session.js";
import { notify } from "./uiState.js";

export const walletQuery = createQuery(api.getWallet); // { user, txns }
export const cardQuery = createQuery(api.getCard); // null = no card yet
export const peopleQuery = createQuery(api.getFriends);
export const requestsQuery = createQuery(api.getMoneyRequests);
export const depositsQuery = createQuery(api.getDeposits);
export const kycQuery = createQuery(api.getKyc);
export const friendQuery = createQuery(api.getFriend);
export const lookupQuery = createQuery(api.lookupPerson);
export const placesQuery = createQuery(api.getInstitutions);
export const companiesQuery = createQuery(api.getCompanies);
export const atmStatusQuery = createQuery(api.atm.status);

const WALLET_QUERIES = [walletQuery, cardQuery, peopleQuery, requestsQuery, depositsQuery, kycQuery, friendQuery, atmStatusQuery];
export const refreshAll = () => WALLET_QUERIES.forEach((query) => query.reload());

export const depositPoll = createPoll(() => depositsQuery.reload(), 3000);

onSessionEnd(clearQueries);
onWalletLocked(() => walletQuery.reload());

// Django ends the card when it is asked after the 24 hours. So ask at that moment,
// and again a little later when Django's clock is behind ours.
let cardTimer;
cardQuery.onChange(({ data }) => {
  clearTimeout(cardTimer);
  if (!isLive(data)) return;
  const msLeft = data.expiresAt - Date.now();
  cardTimer = setTimeout(refreshAll, msLeft > 0 ? msLeft + 500 : 5000);
});

// Tell the customer when the bank decides a deposit that was waiting.
let waiting = new Set();
depositsQuery.onChange(({ data }) => {
  if (!data) {
    waiting = new Set();
    return;
  }
  const decided = data.find((deposit) => waiting.has(deposit.id) && deposit.status !== "pending");
  waiting = new Set(data.filter((deposit) => deposit.status === "pending").map((deposit) => deposit.id));
  if (!decided) return;
  refreshAll();
  notify(decided.status === "approved" ? `${egp(decided.netP)} was added to your wallet.` : "The bank declined your deposit.");
});
