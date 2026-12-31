import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, mock, test } from "node:test";
import { createServer } from "vite";
import { nextExpiry, readSms } from "../src/sms/messages.js";

let vite, server;
before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false, appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  });
  Object.defineProperty(globalThis, "location", { value: { protocol: "http:", hostname: "localhost" }, configurable: true });
  server = await vite.ssrLoadModule("/src/shared/server.js");
});
after(() => vite.close());

const NOW = Date.parse("2026-12-31T10:00:00Z");
const sms = (patch) => ({
  text: "Your Sahl ATM code is 402370. It works for 5 minutes.",
  is_read: false,
  code_expires_at: "2026-12-31T10:05:00Z",
  ...patch,
});

test("a live code shows, can be copied and is unread", () => {
  const shown = readSms(sms(), NOW);
  assert.equal(shown.code, "402370");
  assert.equal(shown.canCopy, true);
  assert.equal(shown.isUnread, true);
});

test("an expired code is masked at once, before the server says so", () => {
  for (const now of [Date.parse("2026-12-31T10:05:00Z"), Date.parse("2026-12-31T10:05:01Z")]) {
    const shown = readSms(sms(), now);
    assert.equal(shown.code, "••••••");
    assert.equal(shown.isHidden, true);
    assert.equal(shown.canCopy, false);
    assert.equal(shown.isUnread, false);
  }
});

test("other messages stay as they are", () => {
  const shown = readSms(sms({ text: "You withdrew 500.00 EGP.", code_expires_at: null }), NOW);
  assert.equal(shown.code, undefined);
  assert.equal(shown.canCopy, false);
  assert.equal(shown.isUnread, true);
});

test("a 201 with a broken body is an error, not a success", async () => {
  await assert.rejects(server.readAnswer(new Response("{", { status: 201 })), { message: server.UNREADABLE });
});

test("an empty 2xx body is an unsure reply, not a success", async () => {
  for (const [status, body] of [[200, ""], [201, " \n\t "], [202, ""]]) {
    await assert.rejects(server.readAnswer(new Response(body, { status })), { message: server.UNREADABLE, noAnswer: true });
  }
});

test("a 204 needs no body", async () => {
  assert.equal(await server.readAnswer(new Response(null, { status: 204 })), null);
});

test("the next expiry is the earliest one still to come", () => {
  const at = (time) => sms({ code_expires_at: time });
  const messages = [at("2026-12-31T10:09:00Z"), at("2026-12-31T09:00:00Z"), at(null), at("2026-12-31T10:05:00Z")];
  assert.equal(nextExpiry(messages, NOW), Date.parse("2026-12-31T10:05:00Z"));
  assert.equal(nextExpiry([at(null)], NOW), null);
});

test("the clock masks a code at code_expires_at, between two ticks", async () => {
  const { alarmAt, clock } = await vite.ssrLoadModule("/src/shared/clock.js");
  const expiresAt = Date.parse("2026-12-31T10:05:00Z");
  // The ticks fall at .900 of each second, so without the alarm the mask would come 900 ms late.
  mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: expiresAt - 2100 });
  try {
    const stopClock = clock.subscribe(() => {});
    const stopAlarm = alarmAt(nextExpiry([sms()], clock.get()))();
    // One millisecond a step: a longer tick moves Date to its end before the timers run.
    const run = (ms) => { for (let step = 0; step < ms; step += 1) mock.timers.tick(1); };
    run(2099);
    assert.equal(readSms(sms(), clock.get()).code, "402370");
    run(1);
    assert.equal(clock.get(), expiresAt);
    assert.equal(readSms(sms(), clock.get()).code, "••••••");
    stopAlarm();
    stopClock();
  } finally {
    mock.timers.reset();
  }
});
