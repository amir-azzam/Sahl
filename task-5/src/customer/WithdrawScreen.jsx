// Withdraw: at a Sahl ATM with an SMS code, or with an agent.
import { useState } from "react";
import { Segmented } from "../shared/controls.jsx";
import { hasAtm } from "../shared/atm.js";
import { egp, feeOf, mostWithFee } from "../shared/money.js";
import * as api from "./api.js";
import { AtmWithdraw } from "./AtmWithdraw.jsx";
import { AmountForm } from "./Checkout.jsx";
import { moneyRows } from "./helpers.js";
import { BackLink, Page, PageHead } from "./ui.jsx";

export function WithdrawScreen({ app }) {
  const hasBoth = hasAtm(app.user);
  const [way, setWay] = useState("atm");
  const shown = hasBoth ? way : "agent";

  return (
    <Page>
      <div>
        <BackLink label={app.backName} onClick={app.back} />
        <PageHead title="Withdraw" />
      </div>
      {hasBoth && (
        <Segmented label="Where to withdraw" value={way} onChange={setWay} options={[["atm", "Sahl ATM"], ["agent", "Agent"]]} />
      )}
      {/* both stay, so a code that was sent is not lost by looking at the other one */}
      {hasBoth && <div hidden={shown !== "atm"}><AtmWithdraw app={app} /></div>}
      <div hidden={shown !== "agent"}><Agent app={app} /></div>
    </Page>
  );
}

const agentRows = (amountP) => moneyRows(amountP, "Cash to withdraw", feeOf(amountP || 0), "Total from wallet");

function Agent({ app }) {
  const { balanceP } = app.user;
  // "All" would give the balance away, so only while it is shown.
  const allP = app.isHidden ? 0 : mostWithFee(balanceP);
  const getHint = (amountP) =>
    !app.isHidden && balanceP - amountP - feeOf(amountP) === 1
      ? `${egp(1)} stays in your wallet. You can withdraw it next, without a fee.`
      : null;

  return (
    <div className="grid gap-4">
      <p className="text-secondary">Collect your cash from a Sahl agent.</p>
      <AmountForm app={app} isNested chips={[100, 200, 500]} allP={allP} getRows={agentRows} getHint={getHint}
        getPayment={(amountP) => ({
          title: "Confirm withdrawal",
          rows: agentRows(amountP),
          button: `Withdraw ${egp(amountP)}`,
          send: () => api.cashOut(amountP),
          doneTitle: "Cash withdrawn",
        })} />
    </div>
  );
}
