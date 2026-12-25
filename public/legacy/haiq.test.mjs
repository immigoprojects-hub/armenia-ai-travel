import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("./app.js", import.meta.url), "utf8");

const pick = (name) =>
  source.match(new RegExp(`function ${name}\\(.*\\) \\{[\\s\\S]*?\\n\\}`))?.[0];

test("Near me measures real distance from the traveller", () => {
  const ctx = {};
  vm.runInNewContext(
    `${pick("distKm")}; a = distKm({ lat: 40.1776, lng: 44.5126 }, { lat: 40.1913, lng: 44.5153 });`,
    ctx,
  );
  // Republic Square → Cascade is roughly 1.5 km in a straight line.
  assert.ok(ctx.a > 1.4 && ctx.a < 1.7, String(ctx.a));
});

test("today's hours line maps Google's Monday-first list to the current weekday", () => {
  const fn = pick("todayHoursLine");
  const google = {
    weekdayDescriptions: ["Mon: 9–18", "Tue: 9–18", "Wed", "Thu", "Fri", "Sat", "Sunday: Closed"],
  };
  const sunday = new Date(2026, 9, 18);
  const monday = new Date(2026, 9, 19);
  const ctx = { google, sunday, monday };
  vm.runInNewContext(
    `${fn}; a = todayHoursLine(google, sunday); b = todayHoursLine(google, monday); c = todayHoursLine({}, monday);`,
    ctx,
  );
  assert.equal(ctx.a, "Sunday: Closed");
  assert.equal(ctx.b, "Mon: 9–18");
  assert.equal(ctx.c, "");
});

test("Ara actions only run for known places; open_coupon is ignored", () => {
  const calls = [];
  const ctx = {
    state: { plan: [{ stops: [] }, { stops: ["garni-temple"] }] },
    $: () => ({ close: () => calls.push("close") }),
    getEntityById: (id) =>
      ["cascade", "garni-temple"].includes(id) ? { id, name: id } : undefined,
    inPlan: (id) => id === "garni-temple",
    currentDayIndex: () => 0,
    addToDay: (id, day) => calls.push(`add:${id}:${day}`),
    showToast: () => calls.push("toast"),
    ht: (x) => x,
    showCoupon: (id) => calls.push(`coupon:${id}`),
    openScreen: (s) => calls.push(`screen:${s}`),
    selectStop: (id, d) => calls.push(`stop:${id}:${d}`),
    openEntityDetail: (id) => calls.push(`detail:${id}`),
  };
  vm.runInNewContext(
    `${pick("runAraActions")}; done = runAraActions([
      { type: "add_to_plan", placeId: "cascade", day: 2 },
      { type: "add_to_plan", placeId: "garni-temple" },
      { type: "add_to_plan", placeId: "made-up" },
      { type: "show_on_map", placeId: "garni-temple" },
      { type: "open_coupon", couponId: "fake" },
      { type: "open_coupon", couponId: "lavash" },
    ]);`,
    ctx,
  );
  assert.deepEqual(calls, [
    "add:cascade:1",
    "toast",
    "close",
    "screen:mapScreen",
    "stop:garni-temple:1",
  ]);
  assert.deepEqual([...ctx.done], ["add", "add", "map"]);
});

test("app ships no demo coupon or wallet code", () => {
  for (const word of [
    "showCoupon",
    "couponSave",
    "walletTemplate",
    "dealStory",
    "open_coupon",
    "haiq.wallet",
  ])
    assert.ok(!source.includes(word), `${word} must be gone`);
});

const consentCtx = (stored) => {
  const calls = [];
  const store = { ...stored };
  const ctx = {
    calls,
    store,
    haiq: { lang: "en" },
    ht: (en) => en,
    araHistory: [],
    readStored: (k, f) => (k in store ? store[k] : f),
    writeStored: (k, v) => (store[k] = v),
    localStorage: { removeItem: (k) => delete store[k] },
    apiUrl: (u) => u,
    tripSummary: () => "Day 1: cascade",
    livePlacesSummary: () => "",
    AbortSignal: { timeout: () => undefined },
    setTimeout: () => {},
    runAraActions: () => {},

    fetch: async (url) => {
      calls.push(url);
      return { ok: true, json: async () => ({ status: "ok", reply: "hi", actions: [] }) };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(
    `const AI_CONSENT_KEY = "gnanq-ai-consent-v1";
     const hasAiConsent = () => readStored(AI_CONSENT_KEY, null) === true;
     function setAiConsent(on) { if (on) return writeStored(AI_CONSENT_KEY, true); try { localStorage.removeItem(AI_CONSENT_KEY); } catch {} }
     ${source.match(/const noConsentReply = [\s\S]*?\n  \);/)[0]}
     ${source.match(/const aiUnavailableReply = [\s\S]*?\n  \);/)[0]}
     async ${pick("askAra")}`,
    ctx,
  );
  return ctx;
};

test("consent gate: no network request is made before the user agrees", async () => {
  const ctx = consentCtx({});
  const reply = await vm.runInContext(`askAra("Where to eat?")`, ctx);
  assert.deepEqual(ctx.calls, []);
  assert.match(reply, /permission|can’t answer/i);
});

test("consent gate: after agreeing the question is sent, and revoking stops it again", async () => {
  const ctx = consentCtx({});
  vm.runInContext(`setAiConsent(true)`, ctx);
  assert.equal(await vm.runInContext(`askAra("Where to eat?")`, ctx), "hi");
  assert.equal(ctx.calls.length, 1);
  vm.runInContext(`setAiConsent(false)`, ctx);
  await vm.runInContext(`askAra("And then?")`, ctx);
  assert.equal(ctx.calls.length, 1, "no request after consent is withdrawn");
});

test("AI unavailable: the user is told so honestly, never a canned answer", async () => {
  for (const failing of [
    async () => ({ ok: false, status: 503, json: async () => ({ status: "unavailable" }) }),
    async () => ({ ok: true, json: async () => ({ status: "provider_error" }) }),
    async () => {
      throw new Error("offline");
    },
  ]) {
    const ctx = consentCtx({});
    ctx.fetch = failing;
    vm.runInContext(`setAiConsent(true)`, ctx);
    const reply = await vm.runInContext(`askAra("Where to eat?")`, ctx);
    assert.match(reply, /not available|can’t answer/i);
    assert.doesNotMatch(reply, /lavash|Matenadaran|Deals/i);
    assert.equal(await vm.runInContext(`araHistory.length`, ctx), 0, "failed turn not stored");
  }
});
test("old-name leftovers are gone from user-visible text", () => {
  assert.doesNotMatch(source, /ПЛАН АРЫ/);
  assert.doesNotMatch(source, /welcome-mark">հ</);
  const prompt = readFileSync(new URL("../../src/lib/ara.server.ts", import.meta.url), "utf8");
  assert.doesNotMatch(prompt, /HAIQ takes/);
});

test("consent is checked in the chat form before anything is shown or sent", () => {
  assert.match(source, /if \(!text\) return;\s*if \(!hasAiConsent\(\)\) return showAiConsent\(\);/);
});

test("Privacy and Support links exist in the app, and the native build copies both pages", () => {
  assert.match(source, /data-legal="privacy"/);
  assert.match(source, /data-legal="support"/);
  const build = readFileSync(new URL("../../scripts/build-native.mjs", import.meta.url), "utf8");
  assert.match(build, /"privacy\.html", "support\.html"/);
});

test("the Near me text no longer claims the location stays on the phone", () => {
  assert.ok(!source.includes("stays on your phone"));
  assert.ok(source.includes("sent to our server and Google Places"));
});
