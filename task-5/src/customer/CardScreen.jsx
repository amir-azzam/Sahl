import { useCallback, useState } from "react";
import { Button, Field, LoadMessage, MoneyField, Note, Rows, SwitchTrack } from "../shared/controls.jsx";
import { whenText } from "../shared/dates.js";
import { Icon } from "../shared/icons.jsx";
import { egp, feeOf, readMoney } from "../shared/money.js";
import { digitsOnly } from "../shared/phone.js";
import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { CardClock, CardFace, Purchases } from "./CardParts.jsx";
import { Chip, Chips } from "./Checkout.jsx";
import { isLive, moneyRows, readExpiry } from "./helpers.js";
import { BackLink, LockedButton, Money, Page, PageHead, Panel, Visibility } from "./ui.jsx";
import { clearTyped, typeSecrets } from "./uiState.js";

const LIMITS = [20000, 50000, 100000, 200000];
const MIN_LIMIT = 5000;
const MAX_LIMIT = 500000;
const ROW = "flex min-h-16 w-full items-center gap-3.5 px-4 text-left hover:bg-raised/60";

export function Card({ app }) {
  const { card, cardError } = app;
  const [shopCardId, setShopCardId] = useState(null);
  const live = isLive(card);
  const isShopOpen = live && shopCardId === card.id;

  function openShop(cardId) {
    setShopCardId(cardId);
    clearTyped();
    window.scrollTo(0, 0);
  }

  if (card === undefined) {
    return (
      <Page>
        <PageHead title="24-hour card" isTab />
        <LoadMessage error={cardError} onRetry={app.refresh} />
      </Page>
    );
  }
  if (isShopOpen) {
    return (
      <Page>
        <div>
          <BackLink label="24-hour card" onClick={() => openShop(null)} />
          <PageHead title="Test shop" sub="Only for testing." />
        </div>
        <TestShop key={card.id} app={app} onDone={() => openShop(null)} />
      </Page>
    );
  }

  const purchases = card && (
    <section className="grid gap-2">
      <h2>{live ? "Purchases" : "Bought with this card"}</h2>
      <Purchases app={app} />
    </section>
  );

  return (
    <Page width="wide">
      <PageHead title="24-hour card" isTab />
      {cardError && <LoadMessage error={cardError} onRetry={app.refresh} />}
      <div className="grid items-start gap-12 min-[1061px]:grid-cols-[minmax(0,480px)_minmax(0,1fr)] max-[1060px]:mx-auto max-[1060px]:w-full max-[1060px]:max-w-[520px] max-[1060px]:gap-8">
        <div className="grid gap-8">
          <CardFace app={app} />
          {/* An ended card keeps its purchases by its own balance, away from the new card. */}
          {card && !live && <><CardMoney app={app} />{purchases}</>}
        </div>
        <div className="grid gap-7">
          {live ? (
            <>
              <CardClock card={card} />
              <CardMoney app={app} />
              <CardButtons app={app} openShop={() => openShop(card.id)} />
              {purchases}
            </>
          ) : (
            <>
              {card && <CardClock card={card} />}
              <LimitForm app={app} />
            </>
          )}
        </div>
      </div>
    </Page>
  );
}

function CardButtons({ app, openShop }) {
  const { card } = app;
  const { run, isBusy, error } = useAction();
  const isFrozen = card.status === "frozen";

  async function changeFreeze() {
    app.setCard(isFrozen ? await api.unfreezeCard() : await api.freezeCard());
    app.notify(isFrozen ? "Card works again" : "Card frozen until you unfreeze it or time runs out.");
  }

  async function endCard() {
    const endedCard = await api.endCard();
    app.setCard(endedCard);
    app.setSheet(null);
    app.notify(app.isHidden ? "Card ended. What was left is in your wallet." : `Card ended. ${egp(endedCard.returnedP)} went back to your wallet.`);
    app.refresh();
  }

  const askToEnd = () =>
    app.setSheet({
      type: "question",
      title: "End this card now?",
      text: `${app.isHidden ? "What is left" : egp(card.leftP)} goes back to your wallet and this number stops working.`,
      button: "End card",
      onYes: endCard,
    });

  return (
    <div className="grid gap-4">
      <Button onClick={app.toggleCardNumber}>
        <Icon name={app.shownNumber ? "hide" : "eye"} /> {app.shownNumber ? "Hide card details" : "Show card details"}
      </Button>
      <Panel className="divide-y divide-line overflow-hidden">
        <button type="button" role="switch" aria-checked={isFrozen} disabled={isBusy} onClick={() => run(changeFreeze)} className={`group ${ROW}`}>
          <Icon name="freeze" />
          <span className="grid flex-1">
            <span className="font-semibold">Freeze card</span>
            <span className="text-[13px]/[20px] text-muted">Payments stop until you unfreeze it</span>
          </span>
          <SwitchTrack />
        </button>
        <button type="button" onClick={openShop} className={ROW}>
          <Icon name="shop" />
          <span className="grid flex-1">
            <span className="font-semibold">Test shop</span>
            <span className="text-[13px]/[20px] text-muted">Only for testing</span>
          </span>
          <Icon name="next" />
        </button>
        <button type="button" onClick={askToEnd} className={ROW}>
          <Icon name="close" className="size-5 text-error" />
          <span className="grid flex-1">
            <span className="font-semibold text-error">End card</span>
            <span className="text-[13px]/[20px] text-muted">Unused balance returns to your wallet</span>
          </span>
          <Icon name="next" />
        </button>
      </Panel>
      {error && <Note isBad>{error}</Note>}
    </div>
  );
}

function CardMoney({ app }) {
  const { card, isHidden } = app;
  const parts = [
    ["Limit", card.limitP],
    ["Spent", card.spentP],
    isLive(card) ? ["Left", card.leftP] : ["Back in your wallet", card.returnedP],
  ];

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2>Card balance</h2>
        <Visibility app={app} />
      </div>
      <dl className="flex flex-wrap justify-between gap-4">
        {parts.map(([label, piastres]) => (
          <div key={label}>
            <dt className="text-[13px]/[20px] text-muted">{label}</dt>
            <dd className="text-[15px]/[20px] font-semibold"><Money piastres={piastres} isHidden={isHidden} /></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function LimitForm({ app }) {
  const [chosen, setChosen] = useState(50000);
  const [typed, setTyped] = useState("");
  const { piastres, error } = readMoney(typed, MIN_LIMIT, MAX_LIMIT);
  const limitP = typed ? piastres : chosen;

  function chooseLimit(limit) {
    setChosen(limit);
    setTyped("");
  }

  async function makeCard(pin) {
    try {
      const card = await api.createCard(limitP, pin);
      app.setCard(card);
      app.setSheet(null);
      app.notify(`Card ready. Works until ${whenText(card.expiresAt, true)}.`);
      app.refresh();
    } catch (createError) {
      if (createError.message !== "Not enough balance.") throw createError;
      app.setSheet({ type: "notEnough", text: "No card was made.", totalP: limitP + feeOf(limitP) });
    }
  }

  const askForPin = () =>
    app.setSheet({
      type: "pin",
      title: "Create 24-hour card",
      rows: moneyRows(limitP, "Spending limit"),
      text: "You don’t get the fee back.",
      button: `Create card for ${egp(limitP + feeOf(limitP))}`,
      onPin: makeCard,
    });

  if (app.isLocked) {
    return (
      <div className="grid gap-3">
        <h2>New card</h2>
        <p className="text-secondary">You can make a new card after we approve your National ID.</p>
        <LockedButton>Make a new card</LockedButton>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <h2>{app.card ? "New card" : "Choose a spending limit"}</h2>
      <p className="text-secondary">A card number that works for 24 hours. Unspent money returns to your wallet when the card ends.</p>
      <Chips label="Spending limit">
        {LIMITS.map((limit) => (
          <Chip key={limit} isPressed={!typed && chosen === limit} onClick={() => chooseLimit(limit)}>
            {egp(limit).replace(".00", "")}
          </Chip>
        ))}
      </Chips>
      <MoneyField id="limit" label="Custom limit" placeholder="50 to 5,000" value={typed} onChange={setTyped} error={error} />
      <Panel className="p-5"><Rows rows={moneyRows(limitP, "Spending limit")} /></Panel>
      <Button isReady={Boolean(limitP)} onClick={() => limitP && askForPin()}>
        {limitP ? "Create card" : "Choose a limit first"}
      </Button>
    </div>
  );
}

// There is no real bank behind the card, so this small shop lets us try it.
function TestShop({ app, onDone }) {
  // The card details live in a store that empties them when the 30-second reveal ends.
  const { number, expiry, cvv } = app.typed;
  const [shop, setShop] = useState("");
  const [amount, setAmount] = useState("");
  const { run, isBusy, error, setError } = useAction();
  const shown = app.shownNumber;
  const { piastres, error: amountError } = readMoney(amount);
  // Leaving the shop, in any way, empties the card fields.
  const emptyOnLeave = useCallback((node) => (node ? clearTyped : undefined), []);
  const isReady = Boolean(number.length === 16 && expiry.length === 5 && cvv.length === 3 && shop.trim() && piastres);

  async function buy() {
    app.setCard(await api.buyWithCard(number, expiry, cvv, shop.trim(), piastres));
    onDone();
    app.notify(`Bought for ${egp(piastres)}`);
  }

  function submit(event) {
    event.preventDefault();
    if (isReady) run(buy);
  }

  function fillIn() {
    setError("");
    typeSecrets({ number: shown.number, expiry: app.card.expiry, cvv: shown.cvv });
  }

  return (
    <form ref={emptyOnLeave} className="grid gap-4" onSubmit={submit} onChange={() => setError("")} noValidate>
      <Button look="quiet" onClick={shown ? fillIn : app.toggleCardNumber}>
        {shown ? "Fill in this card" : "Unlock card with PIN"}
      </Button>
      <Field id="shop-number" label="Card number" placeholder="16 digits" inputMode="numeric" value={number}
        onChange={(text) => typeSecrets({ number: digitsOnly(text).slice(0, 16) })} />
      <div className="grid grid-cols-2 gap-4">
        <Field id="shop-expiry" label="Expiry date" placeholder="MM/YY" inputMode="numeric" value={expiry}
          onChange={(text) => typeSecrets({ expiry: readExpiry(text) })} />
        <Field id="shop-cvv" label="CVV" placeholder="3 digits" inputMode="numeric" value={cvv}
          onChange={(text) => typeSecrets({ cvv: digitsOnly(text).slice(0, 3) })} />
      </div>
      <Field id="shop-name" label="Shop name" placeholder="Online book shop" maxLength={60} value={shop} onChange={setShop} />
      <MoneyField id="shop-amount" label="Amount" placeholder="99.50" value={amount} onChange={setAmount} error={amountError} />
      {error && <Note isBad>{error}</Note>}
      <Button type="submit" isReady={isReady} disabled={isBusy}>{isBusy ? "One moment…" : "Buy"}</Button>
    </form>
  );
}
