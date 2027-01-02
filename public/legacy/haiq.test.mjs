import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { ico, ico3d } from "./icons.js";

const source = readFileSync(new URL("./app.js", import.meta.url), "utf8");

const pickConst = (name) =>
  source.match(new RegExp(`const ${name} = [\\s\\S]*?\\n\\];|const ${name} = \\[[^\\n]*\\];`))?.[0];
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

test("bottom bar has 4 tabs and Tours is merged into Book", () => {
  const shell = readFileSync(new URL("../../src/legacy/app-shell.html", import.meta.url), "utf8");
  assert.equal((shell.match(/class="nav-item/g) || []).length, 4);
  assert.ok(!shell.includes("toursScreen"));
  assert.ok(!source.includes("toursScreen"));
});

test("six tours each link to their own partner pages, not the city front page", () => {
  const block = source.slice(
    source.indexOf("const TOUR_ROUTES"),
    source.indexOf("function tourPhoto"),
  );
  const urls = [
    ...block.matchAll(/"(https:\/\/(?:www\.getyourguide\.com|experience\.tripster\.ru)[^"]+)"/g),
  ].map((m) => m[1]);
  assert.equal(urls.length, 12 + 2 * 12 - 1); // 18 cards, Cascade has no EN link
  assert.equal(new Set(urls).size, urls.length);
  for (const u of urls) assert.ok(!/\/(?:yerevan-l1406|Yerevan)\/$/.test(u), u);
});

test("Near me shows 8 main categories plus More; eSIM and car hire are not categories", () => {
  const ctx = { ico3d };
  vm.runInNewContext(
    `${source.slice(source.indexOf("const EXPLORE = ["), source.indexOf("const groupOf"))}; main = MAIN_EXPLORE.map(c => c[0]); more = MORE_EXPLORE.map(c => c[0]);`,
    ctx,
  );
  assert.ok(ctx.main.length >= 6 && ctx.main.length <= 8, String(ctx.main.length));
  assert.ok(ctx.main.includes("money"));
  for (const id of ["carrental", "tours", "daytrips"])
    assert.ok(![...ctx.main, ...ctx.more].includes(id), id);
});

test("Arev greeting does not say the route is ready when the user has no plan", () => {
  for (const [lang, built] of [
    ["en", false],
    ["ru", false],
    ["en", true],
    ["ru", true],
  ]) {
    const ctx = { state: { userBuilt: built }, haiq: { lang } };
    vm.runInNewContext(
      `const ht = (en, ru) => (haiq.lang === "ru" ? ru : en); ${pick("araGreeting")}; out = araGreeting();`,
      ctx,
    );
    const claims = /route is ready|маршрут готов/i.test(ctx.out);
    assert.equal(claims, built, `${lang} built=${built}: ${ctx.out}`);
  }
});

test("consent text says the last chat messages are sent; policy matches", () => {
  assert.match(source, /last messages of this chat \(up to 8/);
  assert.match(source, /последние сообщения чата \(до 8/);
  assert.match(source, /history: araHistory\.slice\(-8\)/);
  const privacy = readFileSync(new URL("../privacy.html", import.meta.url), "utf8");
  assert.match(privacy, /last messages of this chat \(up to 8/);
  assert.match(privacy, /последние сообщения чата \(до 8/);
  assert.match(privacy, /Last updated: 2 January 2027/);
  assert.match(privacy, /Обновлено: 2 января 2027/);
});

test("Privacy and Support open in the app language", () => {
  assert.match(source, /\.html\?lang=\$\{haiq\.lang === "ru" \? "ru" : "en"\}/);
  for (const page of ["privacy", "support"]) {
    const html = readFileSync(new URL(`../${page}.html`, import.meta.url), "utf8");
    assert.match(html, /data-l="en"/);
    assert.match(html, /data-l="ru"/);
    assert.match(html, /haiq-lang/);
  }
});

test("Book tour card is ONE link: Tripster in RU, GetYourGuide in EN; no buttons, prices or ratings", () => {
  const t = [
    "id",
    ["Tour", "Тур"],
    ["~2 h", "~2 ч"],
    "https://gyg.example/x",
    "https://tripster.example/y",
  ];
  const run = (ru) => {
    const ctx = { t, ru, tourPhoto: () => "<img>", escapeHtml: (x) => x };
    vm.runInNewContext(`${pick("tourCardHtml")}; out = tourCardHtml(t, ru);`, ctx);
    return ctx.out;
  };
  for (const [ru, url, cta, meta] of [
    [true, "https://tripster.example/y", "Смотреть варианты ↗", "~2 ч"],
    [false, "https://gyg.example/x", "See options ↗", "~2 h"],
  ]) {
    const html = run(ru);
    assert.equal((html.match(/<a /g) || []).length, 1);
    assert.match(html, new RegExp(`^<a class="tour-card" href="${url}"`));
    assert.doesNotMatch(html, /bk-btn|tour-alt|button/);
    assert.ok(html.includes(cta) && html.includes(`<p>${meta}</p>`));
    assert.doesNotMatch(html, /[$€₽]|★|reviews/);
  }
});

test("Book rail order, 'Stay, eSIM, car' rows and card CSS follow the brief", () => {
  const app = source;
  const ctx = {};
  vm.runInNewContext(
    `${pickConst("TOUR_ROUTES")}; out = TOUR_ROUTES.map(t => t[1][0]); ${pickConst("BOOK_TOUR_ORDER")}; ord = BOOK_TOUR_ORDER;`,
    ctx,
  );
  const order = ctx.ord.map((i) => ctx.out[i]);
  assert.match(order[0], /^Garni/);
  assert.match(order[1], /^Khor Virap/);
  assert.match(order[2], /walking/);
  assert.match(order[3], /Sevan/);
  assert.match(order[4], /^Tatev/);
  assert.match(order[5], /^Echmiadzin/);
  assert.equal(new Set(ctx.ord).size, 9);
  assert.match(app, /Поездки из Еревана/);
  assert.match(app, /Trips from Yerevan/);
  assert.equal((app.match(/bookRowHtml\(/g) || []).length, 4); // definition + 3 rows
  const row = { pic: "<i>", title: "T", hint: "H", url: "https://u.example" };
  const c2 = { row };
  vm.runInNewContext(
    `${pick("bookRowHtml")}; out = bookRowHtml(row.pic, row.title, row.hint, row.url);`,
    c2,
  );
  assert.equal((c2.out.match(/<a /g) || []).length, 1);
  assert.match(c2.out, /^<a class="bk-row" href="https:\/\/u\.example"/);
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
  assert.match(
    css,
    /\.tour-card \{\s*flex: 0 0 232px;\s*width: 232px;\s*scroll-snap-align: start;/,
  );
  assert.match(css, /width: 232px;\s*height: 270px;\s*border-radius: 18px;/);
  assert.match(css, /scroll-snap-type: x mandatory;/);
  assert.match(css, /\.bk-row-pic \{\s*flex: 0 0 64px;\s*width: 64px;\s*height: 64px;/);
});

test("Near me row: compact content, whole row is a Google Maps link, Google photo credit stays", () => {
  const run = (p) => {
    const ctx = {
      p,
      ht: (en) => en,
      ico3d,
      fmtDist: () => "10 m",
      todayHoursText: () => "12:00-23:00",
      escapeHtml: (x) => String(x),
      apiUrl: (x) => x,
    };
    vm.runInNewContext(`${pick("nearRowHtml")}; out = nearRowHtml(p);`, ctx);
    return ctx.out;
  };
  const base = {
    name: "Cafe",
    km: 0.01,
    rating: 4.4,
    reviews: 207,
    openNow: true,
    hours: [],
    mapsUrl: "https://maps.example/x",
  };
  const html = run({
    ...base,
    photo: "/p.jpg",
    photoAuthor: "Ann",
    website: "https://site.example",
    address: "Street 1",
  });
  assert.match(html, /^<a class="near-row" href="https:\/\/maps\.example\/x"/);
  assert.equal((html.match(/<a /g) || []).length, 1);
  assert.match(html, /<h3>Cafe<\/h3>/);
  assert.match(html, /10 m · ~1 min · ★ 4\.4 \(207\)/);
  assert.match(html, /Open<\/b> · 12:00-23:00/);
  assert.match(html, /Photo: Ann · Google Maps/);
  assert.doesNotMatch(html, /site\.example|Street 1|Website/);
  assert.doesNotMatch(run({ ...base, photo: "", photoAuthor: "Ann" }), /photo-credit/);
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
  assert.match(css, /\.near-row \{[^}]*grid-template-columns: minmax\(0, 1fr\) 72px/);
});

test("Today block order: plan, quick buttons, Armenia highlights, events", () => {
  const body = pick("renderHaiqToday");
  assert.ok(body.includes("${plan}${tools}${armeniaHighlightsHtml()}${events}"));
  assert.ok(body.indexOf("t2-top") < body.indexOf("${plan}"));
});

test("Armenia highlights: 6 existing places with local photos, tap opens place card", () => {
  const entitiesSrc = readFileSync(new URL("./entities.js", import.meta.url), "utf8").replace(
    "export const armeniaEntities",
    "const armeniaEntities",
  );
  const list = pick("armeniaHighlightsHtml");
  const arr = source.slice(
    source.indexOf("const ARMENIA_HIGHLIGHTS"),
    source.indexOf("function armeniaHighlightsHtml"),
  );
  for (const lang of ["en", "ru"]) {
    const ctx = { haiq: { lang } };
    vm.runInNewContext(
      `${entitiesSrc}; const ht = (en, ru) => (haiq.lang === "ru" ? ru : en);
       const getEntityById = (id) => armeniaEntities.find((e) => e.id === id);
       const entityImage = () => "https://google.example/photo.jpg"; const escapeHtml = (x) => x; const imageFallbackAttr = () => "";
       ${arr}; ${list}; out = armeniaHighlightsHtml();`,
      ctx,
    );
    assert.equal((ctx.out.match(/data-id="/g) || []).length, 6);
    assert.equal((ctx.out.match(/detail-button/g) || []).length, 6);
    assert.ok(!ctx.out.includes("google.example"));
    assert.ok(!/src="https?:/.test(ctx.out));
    assert.match(ctx.out, lang === "ru" ? /Главное в Армении/ : /Armenia highlights/);
    for (const id of [
      "garni-temple",
      "geghard-monastery",
      "khor-virap",
      "noravank",
      "matenadaran",
      "cascade-complex",
    ])
      assert.ok(ctx.out.includes(`data-id="${id}"`), id);
  }
});

test("My plan opens on All days when the trip has >1 day and keeps the chosen day in the session", () => {
  const fn = pick("planViewMode");
  const run = (planTab, n) => {
    const ctx = { haiq: { planTab }, state: { plan: new Array(n) } };
    vm.runInNewContext(`${fn}; out = planViewMode();`, ctx);
    return ctx.out;
  };
  assert.equal(run(undefined, 3), "overview");
  assert.equal(run(undefined, 1), "day");
  assert.equal(run("day", 3), "day"); // day chosen earlier: coming back keeps it
  assert.equal(run("overview", 3), "overview");
  assert.ok(pick("renderHaiqPlan").includes('planViewMode(n) === "overview"'));
  assert.ok(pick("renderPlanMapOnly").includes('planViewMode(n) === "overview"'));
});

test("My plan day card: 220px photo block, 1 big + 2 small, no map on top", () => {
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
  assert.match(css, /\.lp-ov \.lp-ov-ph \{[^}]*height: 220px/);
  assert.ok(!pick("renderHaiqPlan").includes("pp-map-wrap"));
  assert.ok(pick("renderHaiqPlan").includes("data-map-open"));
});

test("Near me: never shows 'Open' together with 'Closed' hours", () => {
  const src = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const fn = src.match(/function todayHoursText[\s\S]*?\n}/)[0];
  const f = new Function("armeniaToday", `${fn}; return todayHoursText;`)(
    () => new Date("2026-12-27T00:00:00Z"), // Sunday
  );
  const week = [...Array(6).fill("День: 10:00–20:00"), "воскресенье: Закрыто"];
  assert.equal(f(week, true), "");
  assert.equal(f(week, false), "Закрыто");
  assert.equal(f([...Array(6).fill("x: y"), "Sunday: 9:00–18:00"], true), "9:00–18:00");
});

test("Book: a tour photo given as a local file is drawn, not replaced with the placeholder", () => {
  const fn = source.match(/function tourPhoto[\s\S]*?\n}/)[0];
  const f = new Function("getEntityById", "ico3d", `${fn}; return tourPhoto;`)(() => null, ico3d);
  assert.match(
    f("/assets/echmiadzin-cathedral.jpg"),
    /^<img src="\/assets\/echmiadzin-cathedral\.jpg"/,
  );
  assert.match(f("no-such-place"), /tour-ph/);
});

test("Places enrichment: nothing at launch, one request on first card open, none on reopen", async () => {
  // Launch: no top-level call and no other caller than openEntityDetail.
  assert.ok(!/^loadGooglePlacesEnrichment\(/m.test(source));
  assert.equal(source.match(/loadPlaceEnrichment\(/g).length, 2); // definition + openEntityDetail
  assert.equal(source.match(/places-enrichment/g).length, 1); // only the one URL
  let calls = 0;
  const entity = { id: "p1", name: "Cascade", category: "attractions", coordinates: null };
  const ctx = {
    state: { googleAsked: {}, googlePlaces: {}, detailId: null },
    apiUrl: (p) => p,
    $: () => null,
    console,
    entity,
    esim: { id: "e1", category: "esim" },
    fetch: async () => {
      calls += 1;
      return {
        ok: true,
        json: async () => ({
          status: "ok",
          results: [{ id: "p1", status: "matched", google: { rating: 4.7 } }],
        }),
      };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(
    `${source.match(/async function loadPlaceEnrichment\(.*\) \{[\s\S]*?\n\}/)[0]}`,
    ctx,
  );
  assert.equal(calls, 0);
  await vm.runInContext("loadPlaceEnrichment(entity)", ctx);
  assert.equal(calls, 1);
  assert.equal(ctx.state.googlePlaces.p1.google.rating, 4.7);
  await vm.runInContext("loadPlaceEnrichment(entity)", ctx);
  assert.equal(calls, 1);
  await vm.runInContext("loadPlaceEnrichment(esim)", ctx);
  assert.equal(calls, 1);
});

test("All days: a day's photo block is 1 big + up to 2 small, places without a photo are skipped", () => {
  const ctx = {
    googleFor: () => null,
    places: [
      { id: "a", image: "/assets/a.jpg" },
      { id: "r1" }, // restaurant without a photo
      { id: "r3", image: "https://images.unsplash.com/x" }, // stock picture, not this place
      { id: "b", image: "/assets/b.jpg" },
      { id: "c", image: "/assets/c.jpg" },
      { id: "d", image: "/assets/d.jpg" },
    ],
    none: [{ id: "r2" }],
  };
  vm.runInNewContext(
    `${pick("hasRealPhoto")}; ${pick("dayPhotoStops")};
     x = dayPhotoStops(places).map((e) => e.id); y = dayPhotoStops(none);`,
    ctx,
  );
  assert.deepEqual([...ctx.x], ["a", "b", "c"]);
  assert.equal(ctx.y.length, 0);
});

test("All days: the day block has date line, 20px title and a timed place list; no photo block without photos", () => {
  assert.match(source, /<ul class="lp-ov-list">/);
  assert.match(source, /<span>\$\{clock\(st\.arrive\)\}<\/span>/);
  const ctx = {};
  vm.runInNewContext(
    `${pick("dayPhotoBlock")}; e = dayPhotoBlock([]);`,
    Object.assign(ctx, { dayPhotoStops: () => [], img: () => "" }),
  );
  assert.equal(ctx.e, "");
});

test("a finished trip: «Эта поездка уже прошла» + «Выбрать новые даты», not shown as today", () => {
  const run = (start, days) => {
    const ctx = {
      state: { plan: new Array(days).fill({}), startDate: start },
      armeniaToday: () => new Date("2026-12-27T00:00:00Z"),
      haiq: { lang: "ru" },
    };
    ctx.tripStart = () =>
      ctx.state.startDate ? new Date(`${ctx.state.startDate}T00:00:00Z`) : null;
    ctx.ht = (en, ru) => (ctx.haiq.lang === "ru" ? ru : en);
    vm.runInNewContext(
      `${pick("tripPhase")}; ${pick("isTripComplete")}; ${pick("pastTripCardHtml")};
       phase = tripPhase(); over = isTripComplete(); html = pastTripCardHtml();`,
      ctx,
    );
    return ctx;
  };
  const past = run("2026-12-10", 3);
  assert.equal(past.over, true);
  assert.match(past.html, /Эта поездка уже прошла/);
  assert.match(past.html, /Выбрать новые даты/);
  assert.match(past.html, /data-wiz-start/);
  assert.equal(run("2026-12-26", 3).over, false); // still live
  assert.equal(run("2026-12-29", 3).over, false); // starts in the future
  // Today shows the card instead of the past day; My plan shows it under the header
  assert.match(source, /const plan = isTripComplete\(\)\s*\? pastTripCardHtml\(\)/);
  assert.match(source, /\$\{isTripComplete\(\) \? pastTripCardHtml\(\) : ""\}/);
});

test("choosing new dates moves the same plan and rebuilds nothing", () => {
  const plan = [{ stops: ["mine", "garni-temple"] }, { stops: ["geghard-monastery"] }];
  const ctx = {
    state: { plan, startDate: "2026-12-10" },
    haiq: { newDates: true },
    saved: 0,
    persistTrip: () => ctx.saved++,
    renderAll() {},
    openScreen() {},
  };
  vm.runInNewContext(`${pick("movePlanTo")}; movePlanTo("2027-01-10");`, ctx);
  assert.equal(ctx.state.startDate, "2027-01-10");
  assert.equal(ctx.state.plan, plan);
  assert.deepEqual(plan[0].stops, ["mine", "garni-temple"]);
  assert.equal(ctx.saved, 1);
  assert.equal(ctx.haiq.newDates, false);
});

test("map tiles failing: fallback shows text and Google/Yandex links, only after 3 errors with no tile loaded", () => {
  const handlers = {};
  const host = {
    html: "",
    querySelector(sel) {
      return this.html.includes(sel.slice(1)) ? {} : null;
    },
    insertAdjacentHTML(_w, h) {
      this.html += h;
    },
  };
  const layer = {
    on: (n, f) => (handlers[n] = f),
    _map: { getContainer: () => host, getCenter: () => ({ lat: 40.18, lng: 44.51 }) },
  };
  const ctx = { layer, ht: (en) => en, out: null };
  vm.runInNewContext(
    `${pick("tileFallbackHtml")}; ${pick("watchTiles")}; out = watchTiles(layer);`,
    ctx,
  );
  handlers.tileerror();
  handlers.tileerror();
  assert.equal(host.html, "");
  handlers.tileerror();
  handlers.tileerror();
  assert.equal(host.html.match(/tile-fallback"/g).length, 1);
  assert.ok(host.html.includes("google.com/maps/search/?api=1&query=40.18,44.51"));
  assert.ok(host.html.includes("yandex.com/maps/?ll=44.51,40.18"));
  // once a tile loaded, errors do not trigger it
  const h2 = {};
  const host2 = {
    html: "",
    querySelector: () => null,
    insertAdjacentHTML() {
      this.html = "x";
    },
  };
  ctx.layer = {
    on: (n, f) => (h2[n] = f),
    _map: { getContainer: () => host2, getCenter: () => ({ lat: 1, lng: 2 }) },
  };
  vm.runInNewContext("watchTiles(layer)", ctx);
  h2.tileload();
  for (let i = 0; i < 5; i++) h2.tileerror();
  assert.equal(host2.html, "");
});

test("Book has three tour rows in the agreed order, links per language, local photos, no prices or ratings", () => {
  const ctx = {};
  vm.runInNewContext(
    `${pickConst("TOUR_ROUTES")}; ${pickConst("BOOK_TOUR_ORDER")}; routes = TOUR_ROUTES; rows = BOOK_ROWS;`,
    ctx,
  );
  const names = (r) => [...ctx.rows[r][1]].map((i) => ctx.routes[i][1][0]).map(String);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.rows.map((r) => r[0]))), [
    ["Trips from Yerevan", "Поездки из Еревана"],
    ["In Yerevan", "В Ереване"],
    ["Nature & unusual", "Природа и необычное"],
  ]);
  assert.deepEqual([names(0).length, names(1).length, names(2).length], [9, 5, 4]);
  assert.match(names(0)[6], /Gyumri/);
  assert.match(names(0)[7], /Jermuk/);
  assert.match(names(0)[8], /Goshavank/);
  assert.deepEqual(names(1), [
    "Food & markets",
    "Brandy factory",
    "Cascade & art",
    "Evening & bars",
    "With kids",
  ]);
  assert.deepEqual(names(2), [
    "ROT-54 telescope",
    "Horse riding",
    "Hiking & nature",
    "Winter, Tsaghkadzor",
  ]);
  const all = ctx.rows.flatMap((r) => r[1]);
  assert.equal(new Set(all).size, 18);
  for (const i of all) {
    const [photo, , meta, gyg, tripster] = ctx.routes[i];
    assert.match(tripster, /^https:\/\/experience\.tripster\.ru\/experience\//);
    if (gyg) assert.match(gyg, /^https:\/\/www\.getyourguide\.com\//);
    assert.ok(/^\/assets\/|^[a-z-]+$/.test(photo), photo);
    assert.doesNotMatch(
      meta.join(" "),
      /[$€₽֏]|★|рейтинг|rating|review|отзыв|цен|price|from \d|от \d/i,
    );
  }
  // only the Cascade card has no English link: it is hidden in EN, shown in RU
  assert.equal(
    all
      .filter((i) => !ctx.routes[i][3])
      .map((i) => ctx.routes[i][1][0])
      .join("|"),
    "Cascade & art",
  );
  assert.equal(
    ctx.routes[all.find((i) => /Brandy/.test(ctx.routes[i][1][0]))][4].endsWith(
      "/9688-zavod-ararat/",
    ),
    true,
  );
  assert.ok(!source.includes("experience/40734"));
  // card for a missing link renders nothing
  const c = {
    t: ["id", ["a", "б"], ["m", "м"], null, "https://experience.tripster.ru/x/"],
    tourPhoto: () => "",
    escapeHtml: (x) => x,
  };
  vm.runInNewContext(
    `${pick("tourCardHtml")}; en = tourCardHtml(t, false); ru = tourCardHtml(t, true);`,
    c,
  );
  assert.equal(c.en, "");
  assert.match(c.ru, /tripster\.ru/);
  // every row photo is a local file that exists and is <= 250 KB
  for (const i of all) {
    const photo = ctx.routes[i][0];
    if (!photo.startsWith("/assets/")) continue;
    const f = new URL(`../..${"/public"}${photo}`, import.meta.url);
    assert.ok(readFileSync(f).length <= 250 * 1024, photo);
  }
  const credits = readFileSync(new URL("../../PHOTO-CREDITS.md", import.meta.url), "utf8");
  const support = readFileSync(new URL("../support.html", import.meta.url), "utf8");
  for (const i of all) {
    const photo = ctx.routes[i][0];
    if (!photo.startsWith("/assets/")) continue;
    assert.ok(credits.includes(photo.slice("/assets/".length)), photo);
  }
  assert.equal((support.match(/commons\.wikimedia\.org\/wiki\/File:/g) || []).length, 2 * 17);
  const rendered = source.slice(
    source.indexOf("function renderHaiqBook"),
    source.indexOf("renderDeals = renderHaiqBook"),
  );
  assert.doesNotMatch(rendered, /https?:\/\/[^"'\s`]*\.(?:jpg|png|webp)/);
});

test("Icons: every icon used exists, and no system emoji is left in the app", () => {
  const used = (fn) =>
    [...source.matchAll(new RegExp(`\\b${fn}\\("(\\w+)"\\)`, "g"))].map((m) => m[1]);
  assert.ok(used("ico").length > 10 && used("ico3d").length > 40);
  for (const n of used("ico")) assert.doesNotMatch(ico(n), /undefined/, n);
  for (const n of used("ico3d")) {
    const file = ico3d(n).match(/src="\/legacy\/(ic\/\w+\.webp)"/)[1];
    assert.ok(readFileSync(new URL(`./${file}`, import.meta.url)).length > 500, n);
  }
  assert.doesNotMatch(source, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{2604}\u{26C8}\u{2B50}]/u);
});

test("Status bar: dark clock on the light app, and nothing overrides it", () => {
  const cfg = JSON.parse(
    readFileSync(new URL("../../capacitor.config.json", import.meta.url), "utf8"),
  );
  // Capacitor: LIGHT = light background, dark text. It wins over Info.plist.
  assert.equal(cfg.plugins.SystemBars.style, "LIGHT");
});

test("Places have their own photo or an honest icon tile, never a stock photo", () => {
  const entitiesSrc = readFileSync(new URL("./entities.js", import.meta.url), "utf8");
  assert.doesNotMatch(entitiesSrc + source, /images\.unsplash\.com/);
  for (const k of ["food", "coffee", "wine", "bed", "compass", "taxi", "sim", "pin"])
    assert.ok(readFileSync(new URL(`./ic/ph-${k}.webp`, import.meta.url)).length > 500, k);
});

test("Built-in places: clean rows, nearest first, no invented hours, prices or ratings", async () => {
  const m = await import("./places.js");
  const raw = JSON.parse(readFileSync(new URL("./places.json", import.meta.url), "utf8"));
  assert.ok(raw.length > 2000, String(raw.length));
  for (const r of raw) {
    assert.equal(r.length, 8);
    assert.ok(m.PLACE_KINDS[r[0]], r[0]);
    assert.ok(m.inArmeniaBox({ lat: r[1], lng: r[2] }), r[3]);
    assert.ok(typeof r[3] === "string" && r[3].length > 2);
    assert.doesNotMatch(String(r[3]), /[\u0530-\u058f]/);
    if (r[6]) assert.match(r[6], /^\+?\d{3,15}$/);
    if (r[7]) assert.match(r[7], /^https?:\/\//);
  }
  const list = raw.map(m.toPlace);
  const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 85);
  const from = { lat: 40.1811, lng: 44.5136 };
  for (const id of Object.keys(m.PLACE_SECTIONS)) {
    const found = m.findPlaces(id, from, km, { list });
    assert.ok(found.length, `empty section ${id}`);
    assert.ok(found.every((p, i) => !i || found[i - 1].km <= p.km));
  }
  const first = m.findPlaces("near-food", from, km, { list })[0];
  const known = [{ name: first.en.toUpperCase(), lat: first.lat, lng: first.lng }];
  assert.notEqual(m.findPlaces("near-food", from, km, { list, known })[0].en, first.en);
  const myler = m.findPlaces("near", from, km, { list, query: "myler" });
  assert.equal(myler[0].website, "https://myler.am/");
  assert.ok(m.placeMapUrl(myler[0], true).startsWith("https://yandex.com/maps/"));
  assert.ok(m.placeMapUrl(myler[0], false).startsWith("https://www.google.com/maps/"));
  for (const k of Object.values(m.PLACE_KINDS))
    assert.ok(readFileSync(new URL(`./ic/${k[0]}.webp`, import.meta.url)).length > 500, k[0]);
});

test("All tours opens inside the app; every tour there is one partner page", () => {
  assert.match(source, /class="bk-all" data-book-open="tours"/);
  const ctx = {};
  vm.runInNewContext(
    `${pickConst("TOUR_ROUTES")}; ${source.slice(source.indexOf("const TOUR_KINDS"), source.indexOf("const TOUR_FILTERS"))}; n = TOUR_ROUTES.length; kinds = TOUR_KINDS; more = MORE_TOURS;`,
    ctx,
  );
  assert.equal(ctx.kinds.length, ctx.n);
  for (const [icon, , hint, en, ru] of ctx.more) {
    assert.ok(readFileSync(new URL(`./ic/${icon}.webp`, import.meta.url)).length > 500, icon);
    assert.ok(en || ru);
    if (en) assert.match(en, /^https:\/\/www\.getyourguide\.com\//);
    if (ru) assert.match(ru, /^https:\/\/(experience\.tripster\.ru|www\.sputnik8\.com)\//);
    assert.doesNotMatch([...hint].join(" "), /[$€₽֏]|★|отзыв|review|цен|price/i);
  }
});
