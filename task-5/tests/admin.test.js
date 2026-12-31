import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { calls, installBrowser, loadApp, onFetch, reply } from "./browser.js";

installBrowser();
let app, api, session, helpers;
const A = "http://server-a:8000";
const B = "http://server-b:8000";

before(async () => {
  app = await loadApp();
  api = await app.load("admin/api.js");
  session = await app.load("admin/session.js");
  helpers = await app.load("admin/helpers.js");
});
after(() => app.close());
beforeEach(() => {
  session.endSession();
  session.setServer(A);
  calls.length = 0;
  onFetch((url) => reply(200, url.endsWith("staff/login/") ? { token: "staff-a", username: "sara" } : {}));
});

test("changing the server logs out of the old one and never sends its token to the new one", async () => {
  await api.login("sara", "secret");
  calls.length = 0;
  await api.changeServer(`${B}/`);
  assert.deepEqual(calls, [{ url: `${A}/api/staff/logout/`, token: "staff-a" }]);
  assert.equal(session.getToken(), null);
  await api.api("companies/");
  assert.deepEqual(calls.at(-1), { url: `${B}/api/companies/`, token: null });
});

test("saving the same server keeps the login", async () => {
  await api.login("sara", "secret");
  await api.changeServer(`${A}/`);
  assert.equal(session.getToken(), "staff-a");
});

test("a server changed by another tab does not get this tab's token", async () => {
  await api.login("sara", "secret");
  calls.length = 0;
  localStorage.setItem("zc-admin-server", B);
  await assert.rejects(api.api("staff/stats/"), /session ended/i);
  assert.deepEqual(calls, []);
});

test("a late 401 of an old staff login keeps the new one", async () => {
  await api.login("sara", "secret");
  let release;
  onFetch(() => new Promise((resolve) => (release = () => resolve(reply(401, {})))));
  const late = api.api("staff/stats/");
  session.startSession("staff-new", "sara", A);
  release();
  await assert.rejects(late, /session ended/i);
  assert.equal(session.getToken(), "staff-new");
});

test("an unapproved customer without grace time is Restricted", () => {
  const day = 86400000;
  assert.equal(helpers.accountStatus({ kyc_status: "unverified", kyc_deadline: null }), "Restricted");
  assert.equal(helpers.accountStatus({ kyc_status: "pending", kyc_deadline: new Date(Date.now() - day) }), "Restricted");
  assert.match(helpers.accountStatus({ kyc_status: "rejected", kyc_deadline: new Date(Date.now() + day) }), /^Grace until/);
  assert.equal(helpers.accountStatus({ kyc_status: "approved" }), "Active");
  assert.equal(helpers.accountStatus({ kyc_status: "approved", kyc_paused: true }), "Paused");
});

test("a phone search is digits only, 11 at most", () => {
  assert.equal(helpers.readPhoneSearch("010 0000 0001"), "01000000001");
  assert.equal(helpers.readPhoneSearch("010000000019999"), "01000000001");
  assert.equal(helpers.readPhoneSearch("+201000000001"), "01000000001");
  assert.equal(helpers.readPhoneSearch("abc"), null);
  assert.equal(helpers.readPhoneSearch(""), "");
});
