import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { calls, installBrowser, loadApp, onFetch, popTo, reply } from "./browser.js";

installBrowser();
let app, session, navigation, api, server, helpers, ui;

before(async () => {
  app = await loadApp();
  session = await app.load("customer/session.js");
  navigation = await app.load("customer/navigation.js");
  api = await app.load("customer/api.js");
  server = await app.load("shared/server.js");
  helpers = await app.load("customer/helpers.js");
  ui = await app.load("customer/uiState.js");
});
after(() => app.close());
beforeEach(() => {
  session.endSession();
  calls.length = 0;
  onFetch(() => reply(200, {}));
});

test("history.state keeps only ids, tagged with the login", () => {
  session.startSession("token-a");
  navigation.go("send", { personId: 7, person: { name: "Mona", phone: "01000000112" }, amountP: 100 });
  assert.deepEqual(Object.keys(history.state).sort(), ["from", "personId", "sessionId"]);
  assert.equal(history.state.sessionId, session.getSessionId());
  assert.doesNotMatch(JSON.stringify(history.state), /Mona|01000000112/);
});

test("a history entry of another login falls back to Home", () => {
  session.startSession("token-a");
  navigation.go("cashin", { depositId: 41 });
  const old = history.state;
  popTo(old, "#/cashin");
  assert.equal(navigation.routeStore.get().depositId, 41);

  session.endSession();
  session.startSession("token-b");
  popTo(old, "#/cashin");
  const place = navigation.routeStore.get();
  assert.equal(place.page, "home");
  assert.equal(place.depositId, undefined);
});

test("an entry saved after logout is not restored for the next login either", () => {
  session.startSession("token-a");
  session.endSession();
  navigation.go("login");
  const loggedOut = history.state;
  session.startSession("token-b");
  popTo(loggedOut, "#/login");
  assert.equal(navigation.routeStore.get().page, "home");
});

async function lateAnswer(status, body) {
  let release;
  onFetch(() => new Promise((resolve) => (release = () => resolve(reply(status, body)))));
  const request = api.getDeposits();
  return { request, release: () => release() };
}

test("a late 401 of an old login keeps the new login", async () => {
  session.startSession("token-a");
  const late = await lateAnswer(401, { detail: "Invalid token." });
  session.endSession();
  session.startSession("token-b");
  late.release();
  await assert.rejects(late.request, /session ended/i);
  assert.equal(session.getToken(), "token-b");
});

test("a 401 for the current login ends it", async () => {
  session.startSession("token-a");
  onFetch(() => reply(401, { detail: "Invalid token." }));
  await assert.rejects(api.getDeposits(), /session ended/i);
  assert.equal(session.getToken(), null);
});

test("a 201 with a broken body is an error, not a receipt", async () => {
  await assert.rejects(server.readAnswer(reply(201, '{"ref_id": "ZL1')), { message: server.UNREADABLE });
  session.startSession("token-a");
  onFetch(() => reply(201, "<html>proxy error</html>"));
  await assert.rejects(api.cashOut(10000), /unreadable reply\. Check your History/);
});

test("an empty 2xx body is an unsure reply, not a success", async () => {
  for (const [status, body] of [[200, ""], [201, " \n\t "], [202, ""]]) {
    await assert.rejects(server.readAnswer(reply(status, body)), { message: server.UNREADABLE, noAnswer: true });
  }
});

test("a 204 needs no body", async () => {
  assert.equal(await server.readAnswer(new Response(null, { status: 204 })), null);
});

test("other answers keep their meaning", async () => {
  assert.deepEqual(await server.readAnswer(reply(200, { ok: 1 })), { ok: 1 });
  await assert.rejects(server.readAnswer(reply(500, "<html>")), /error 500/);
});

test("a paused customer with an approved ID can upload again", () => {
  const paused = { kyc_status: "approved", kyc_paused: true, can_submit: true };
  assert.deepEqual(helpers.kycView(paused), { view: "form", title: "Verify your identity", banner: "paused" });
  assert.equal(helpers.kycView({ kyc_status: "approved", kyc_paused: false, can_submit: false }).view, "approved");
});

test("a new customer is asked to verify, not told the account is paused", () => {
  const view = helpers.kycView({ kyc_status: "unverified", kyc_paused: false, kyc_deadline: null, can_submit: true });
  assert.deepEqual(view, { view: "form", title: "Verify your identity", banner: null });
  assert.equal(helpers.openServices(null), "withdraw and receive money");
  assert.match(helpers.openServices({ status: "active" }), /existing card/);
});

test("a bill amount counts only for its own company and number", () => {
  const quote = { companyId: 1, accountNumber: "111", amountP: 5000, feeP: 50 };
  assert.equal(helpers.matchingQuote(quote, 1, "111"), quote);
  assert.equal(helpers.matchingQuote(quote, 1, "222"), null);
  assert.equal(helpers.matchingQuote(quote, 2, "111"), null);

  const lookups = helpers.createLatest();
  const first = lookups.next();
  const second = lookups.next();
  assert.equal(first(), false);
  assert.equal(second(), true);
  lookups.cancel();
  assert.equal(second(), false);
});

test("a card reveal is refused after leaving the Card page or logging out", () => {
  const left = ui.startReveal();
  ui.hideSecrets();
  assert.equal(left(), false);

  session.startSession("token-a");
  const loggedOut = ui.startReveal();
  session.endSession();
  assert.equal(loggedOut(), false);
});

test("typed card details empty after 30 seconds", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  ui.typeSecrets({ number: "4000123412341234" });
  mock.timers.tick(29999);
  assert.equal(ui.secretsStore.get().typed.number, "4000123412341234");
  mock.timers.tick(1);
  assert.equal(ui.secretsStore.get().typed.number, "");
  mock.timers.reset();
});

test("the person to send to comes from live lists only", () => {
  const mona = { id: 7, name: "Mona" };
  const people = { friends: [mona], received: [], sent: [], blocked: [{ id: 9, name: "Ka" }] };
  assert.equal(helpers.findSendTarget({ personId: 7 }, { people }).person, mona);
  assert.equal(helpers.findSendTarget({ personId: 8 }, { people }).person, null);
  assert.equal(helpers.findSendTarget({ personId: 9 }, { people, seen: { id: 9 } }).person, null);
  assert.equal(helpers.findSendTarget({ personId: 7, requestId: 3 }, { people, requests: [] }).person, null);
});
