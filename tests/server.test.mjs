import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { armeniaEntities } from "../public/legacy/entities.js";

const uri = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const compile = (code) =>
  ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const guard = uri(
  compile(await readFile(new URL("../src/lib/api-guard.server.ts", import.meta.url), "utf8")),
);
const routeCode = compile(
  await readFile(new URL("../src/lib/routing.server.ts", import.meta.url), "utf8"),
)
  .replace(
    "../../public/legacy/entities.js",
    new URL("../public/legacy/entities.js", import.meta.url).href,
  )
  .replace("./api-guard.server", guard);
const { routeRequest } = await import(uri(routeCode));
const req = (body) =>
  new Request("https://example.com/api/public/road-route", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

test("Seed has exactly 30 unique entities and eSIM is not geographic", () => {
  assert.equal(armeniaEntities.length, 30);
  assert.equal(new Set(armeniaEntities.map((e) => e.id)).size, 30);
  assert.deepEqual(
    Object.fromEntries(
      [...new Set(armeniaEntities.map((e) => e.category))].map((category) => [
        category,
        armeniaEntities.filter((e) => e.category === category).length,
      ]),
    ),
    { attractions: 10, "restaurants-cafes": 8, hotels: 5, tours: 3, "car-rentals": 2, esim: 2 },
  );
});
test("Routing rejects arbitrary places, eSIM pins and cross-origin calls", async () => {
  assert.equal(
    (
      await routeRequest(
        req({ ids: ["yerevan-base", "airalo-armenia-esim"], profile: "driving-car" }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await routeRequest(req({ ids: ["yerevan-base", "invented"], profile: "driving-car" }))).status,
    400,
  );
  const forbidden = new Request("https://example.com/api/public/road-route", {
    method: "POST",
    headers: { origin: "https://other.example" },
    body: "{}",
  });
  assert.equal((await routeRequest(forbidden)).status, 403);
});
test("Ordered road geometry and times are returned, cached, and no key is exposed", async () => {
  const original = globalThis.fetch;
  const previous = process.env.ORS_API_KEY;
  process.env.ORS_API_KEY = "test-only-key";
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls++;
    const body = JSON.parse(options.body);
    assert.deepEqual(body.coordinates, [
      [44.5133, 40.1792],
      [44.7306, 40.1124],
      [44.8186, 40.1405],
    ]);
    return Response.json({
      features: [
        {
          geometry: {
            coordinates: [
              [44.5133, 40.1792],
              [44.6, 40.15],
              [44.7306, 40.1124],
              [44.8183, 40.1404],
            ],
          },
          properties: {
            segments: [
              { duration: 2520, distance: 28000 },
              { duration: 1200, distance: 11000 },
            ],
            summary: { duration: 3720, distance: 39000 },
          },
        },
      ],
    });
  };
  try {
    const body = {
      ids: ["yerevan-base", "garni-temple", "geghard-monastery"],
      profile: "driving-car",
    };
    const response = await routeRequest(req(body));
    assert.equal(response.status, 200);
    const value = await response.json();
    assert.deepEqual(
      value.legs.map((l) => l.minutes),
      [42, 20],
    );
    assert.equal(value.geometry.length, 4);
    assert.deepEqual(value.geometry[0], [40.1792, 44.5133]);
    assert.ok(!JSON.stringify(value).includes("test-only-key"));
    assert.equal((await routeRequest(req(body))).status, 200);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
    if (previous) process.env.ORS_API_KEY = previous;
    else delete process.env.ORS_API_KEY;
  }
});
test("iOS app origin is allowed with CORS; other sites stay blocked", async () => {
  const { guardRequest, withNativeCors, nativePreflight } = await import(guard);
  const from = (origin, method = "POST") =>
    new Request("https://example.com/api/public/road-route", {
      method,
      headers: { origin, "Access-Control-Request-Method": "POST" },
    });

  assert.equal(guardRequest(from("capacitor://localhost")), null);
  assert.equal(guardRequest(from("https://example.com")), null);
  assert.equal(guardRequest(from("https://other.example"))?.status, 403);
  assert.equal(guardRequest(from("capacitor://evil.example"))?.status, 403);

  const native = withNativeCors(from("capacitor://localhost"), Response.json({ ok: true }));
  assert.equal(native.headers.get("access-control-allow-origin"), "capacitor://localhost");
  assert.deepEqual(await native.json(), { ok: true });
  const web = withNativeCors(from("https://example.com"), Response.json({ ok: true }));
  assert.equal(web.headers.get("access-control-allow-origin"), null);

  const preflight = nativePreflight(from("capacitor://localhost", "OPTIONS"));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "capacitor://localhost");
  assert.equal(nativePreflight(from("https://other.example", "OPTIONS")).status, 403);
});
test("Routing asks ORS for segments and parses its real GeoJSON shape", async () => {
  const original = globalThis.fetch;
  const previous = process.env.ORS_API_KEY;
  process.env.ORS_API_KEY = "test-only-key";
  // Mirrors openrouteservice: per-leg `segments` are only sent with instructions.
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const properties = {
      summary: { distance: 64512.3, duration: 4321.6 },
      way_points: [0, 41, 97],
    };
    if (body.instructions !== false)
      properties.segments = [
        {
          distance: 45210.1,
          duration: 2950.4,
          steps: [{ distance: 45210.1, duration: 2950.4, type: 11, instruction: "Head east" }],
        },
        {
          distance: 19302.2,
          duration: 1371.2,
          steps: [{ distance: 19302.2, duration: 1371.2, type: 10, instruction: "Arrive" }],
        },
      ];
    return Response.json({
      type: "FeatureCollection",
      bbox: [44.4, 39.8, 44.6, 40.2],
      features: [
        {
          bbox: [44.4, 39.8, 44.6, 40.2],
          type: "Feature",
          properties,
          geometry: {
            type: "LineString",
            coordinates: [
              [44.5133, 40.1792],
              [44.5101, 40.0],
              [44.5763, 39.8784],
              [44.6, 39.85],
            ],
          },
        },
      ],
      metadata: { service: "routing", engine: { version: "9.0.0" } },
    });
  };
  try {
    const response = await routeRequest(
      req({ ids: ["yerevan-base", "khor-virap", "noravank"], profile: "driving-car" }),
    );
    assert.equal(response.status, 200);
    const value = await response.json();
    assert.deepEqual(
      value.legs.map((l) => l.minutes),
      [50, 23],
    );
    assert.equal(value.minutes, 73);
    assert.equal(value.geometry.length, 4);
  } finally {
    globalThis.fetch = original;
    if (previous) process.env.ORS_API_KEY = previous;
    else delete process.env.ORS_API_KEY;
  }
});

const withOrs = async (handler, run) => {
  const original = globalThis.fetch;
  const previous = process.env.ORS_API_KEY;
  const errors = console.error;
  process.env.ORS_API_KEY = "test-only-key";
  globalThis.fetch = handler;
  const logged = [];
  console.error = (...a) => logged.push(a.map(String).join(" "));
  try {
    return await run(logged);
  } finally {
    globalThis.fetch = original;
    console.error = errors;
    if (previous) process.env.ORS_API_KEY = previous;
    else delete process.env.ORS_API_KEY;
  }
};
test("Routing: snapping radius is unlimited so one off-road sight does not fail a day", async () => {
  let sent;
  await withOrs(
    async (_u, o) => {
      sent = JSON.parse(o.body);
      return Response.json({}, { status: 500 });
    },
    () => routeRequest(req({ ids: ["yerevan-base", "garni-temple"], profile: "foot-walking" })),
  );
  assert.deepEqual(sent.radiuses, [-1, -1]);
});
test("Routing: provider failures say why (bad key, quota, no road) and never leak the key", async () => {
  const cases = [
    [401, {}, "provider_auth"],
    [403, {}, "provider_auth"],
    [429, {}, "rate_limited"],
    [404, { error: { code: 2010, message: "Could not find routable point" } }, "no_route"],
    [500, {}, "provider_error"],
  ];
  for (const [status, payload, reason] of cases) {
    await withOrs(
      async () => Response.json(payload, { status }),
      async (logged) => {
        const res = await routeRequest(
          req({
            ids: ["yerevan-base", "noravank"],
            profile: "driving-car",
          }),
        );
        assert.equal(res.status, 502);
        const body = await res.json();
        assert.equal(body.status, "unavailable");
        assert.equal(body.reason, reason);
        assert.ok(!JSON.stringify([body, logged]).includes("test-only-key"));
      },
    );
  }
});
test("Routing: a network timeout is a 502 with a reason, not a crash", async () => {
  await withOrs(
    async () => {
      throw new DOMException("timed out", "TimeoutError");
    },
    async () => {
      const res = await routeRequest(
        req({ ids: ["yerevan-base", "garni-temple"], profile: "driving-car" }),
      );
      assert.equal(res.status, 502);
      assert.equal((await res.json()).reason, "provider_error");
    },
  );
});

const exploreCode = compile(
  await readFile(new URL("../src/lib/explore.server.ts", import.meta.url), "utf8"),
).replace("./api-guard.server", guard);
const { normalizePlaces, isMoneyPlace, EXPLORE_CATEGORIES } = await import(uri(exploreCode));

test("Money & ATMs keeps ATMs, banks and exchange offices, drops supermarkets", () => {
  const p = (name, types) => ({ id: name, displayName: { text: name }, types });
  assert.equal(isMoneyPlace(p("Ameriabank ATM", ["atm", "finance"])), true);
  assert.equal(isMoneyPlace(p("Ameriabank", ["bank", "finance"])), true);
  assert.equal(isMoneyPlace(p("Exchange Point", ["point_of_interest"])), true);
  assert.equal(isMoneyPlace(p("Обмен валют", undefined)), true);
  assert.equal(isMoneyPlace(p("SAS Supermarket", ["supermarket", "store"])), false);
  assert.equal(isMoneyPlace(p("Carrefour", ["grocery_store"])), false);
  assert.ok(EXPLORE_CATEGORIES.money.some((q) => /ATM/.test(q)));
});

test("Explore keeps open businesses, removes duplicates and ranks by trusted rating", () => {
  const places = normalizePlaces(
    [
      { id: "a", displayName: { text: "Tiny" }, rating: 5, userRatingCount: 3 },
      { id: "b", displayName: { text: "Loved" }, rating: 4.6, userRatingCount: 900 },
      { id: "b", displayName: { text: "Loved again" }, rating: 4.6, userRatingCount: 900 },
      { id: "c", displayName: { text: "Gone" }, rating: 4.9, businessStatus: "CLOSED_PERMANENTLY" },
      { id: "d", photos: [{ name: "places/x/photos/y" }] },
    ],
    "test-key",
  );
  assert.deepEqual(
    places.map((p) => p.name),
    ["Loved", "Tiny"],
  );
  assert.equal(places[0].photo, null);
  assert.equal(places[0].photoAuthor, null);
});

test("Explore passes the Google photo author through so the app can show it", () => {
  const [p] = normalizePlaces(
    [
      {
        id: "p",
        displayName: { text: "Cafe" },
        photos: [{ name: "places/p/photos/q", authorAttributions: [{ displayName: "Anna K" }] }],
      },
    ],
    "test-key",
  );
  assert.equal(p.photoAuthor, "Anna K");
  assert.ok(p.photo);
});

test("Near me keeps Google's distance order and only answers inside Armenia", async () => {
  const places = normalizePlaces(
    [
      { id: "near", displayName: { text: "Near" }, rating: 3, userRatingCount: 5 },
      { id: "far", displayName: { text: "Far" }, rating: 4.9, userRatingCount: 900 },
    ],
    "test-key",
    { byRating: false, limit: 20 },
  );
  assert.deepEqual(
    places.map((p) => p.name),
    ["Near", "Far"],
  );
  const nearbyCode = compile(
    await readFile(new URL("../src/lib/nearby.server.ts", import.meta.url), "utf8"),
  )
    .replace("./api-guard.server", guard)
    .replace("./explore.server", uri(exploreCode));
  const { inArmenia } = await import(uri(nearbyCode));
  assert.equal(inArmenia(40.18, 44.51), true);
  assert.equal(inArmenia(41.39, 2.17), false);
});

const araCode = compile(
  await readFile(new URL("../src/lib/ara.server.ts", import.meta.url), "utf8"),
)
  .replace(
    "../../public/legacy/entities.js",
    new URL("../public/legacy/entities.js", import.meta.url).href,
  )
  .replace("./api-guard.server", guard);
const { toActions } = await import(uri(araCode));

test("Ara tool calls become validated app actions (no coupon action exists)", () => {
  const known = armeniaEntities[0].id;
  const actions = toActions([
    { type: "text", text: "Done" },
    { type: "tool_use", name: "add_to_plan", input: { place_id: known, day: 2 } },
    { type: "tool_use", name: "add_to_plan", input: { place_id: "invented-place" } },
    { type: "tool_use", name: "show_on_map", input: { place_id: known } },
    { type: "tool_use", name: "open_coupon", input: { coupon_id: "lavash", place_id: known } },
    { type: "tool_use", name: "open_coupon", input: { coupon_id: "free-money" } },
  ]);
  assert.deepEqual(actions, [
    { type: "add_to_plan", placeId: known, day: 2 },
    { type: "show_on_map", placeId: known },
  ]);
});

test("app has no upload.wikimedia.org URLs and its local photos exist and are small", async () => {
  const { readdir, stat } = await import("node:fs/promises");
  const walk = async (dir) => {
    const out = [];
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = new URL(e.name + (e.isDirectory() ? "/" : ""), dir);
      if (e.isDirectory()) out.push(...(await walk(p)));
      else out.push(p);
    }
    return out;
  };
  for (const f of await walk(new URL("../public/", import.meta.url))) {
    if (/\.(jpe?g|png)$/i.test(f.pathname)) continue;
    if (/\/vendor\//.test(f.pathname)) continue;
    assert.ok(!(await readFile(f, "utf8")).includes("upload.wikimedia.org"), f.pathname);
  }
  for (const n of [
    "sevanavank",
    "dilijan",
    "tatev-monastery",
    "echmiadzin-cathedral",
    "garni-temple",
  ]) {
    const s = await stat(new URL(`../public/assets/${n}.jpg`, import.meta.url));
    assert.ok(s.size <= 250 * 1024, n);
  }
  for (const e of armeniaEntities) {
    if (/^\.?\/assets\//.test(e.image || "")) {
      await stat(new URL(`../public${e.image.replace(/^\./, "")}`, import.meta.url));
    }
  }
});

const toursCode = compile(
  await readFile(new URL("../src/lib/tours.server.ts", import.meta.url), "utf8"),
).replace("./api-guard.server", guard);
const { toursRequest, normalizeTours } = await import(uri(toursCode));
const toursReq = () => new Request("https://example.com/api/public/tours");
const fakeViator = {
  products: [
    {
      productCode: "123P1",
      title: "Garni & Geghard",
      images: [
        {
          isCover: true,
          variants: [
            { width: 200, url: "https://media.viator.com/s.jpg" },
            { width: 674, url: "https://media.viator.com/m.jpg" },
          ],
        },
      ],
      reviews: { totalReviews: 785, combinedAverageRating: 4.8 },
      pricing: { currency: "USD", summary: { fromPrice: 24 } },
      duration: { fixedDurationInMinutes: 360 },
      productUrl: "https://www.viator.com/tours/Yerevan/x/d1-123P1?pid=P1&mcid=42&medium=api",
    },
    { productCode: "bad", title: "Bad link", productUrl: "https://evil.example/x" },
  ],
};

test("Tours: no key → unavailable, no upstream call", async () => {
  delete process.env.VIATOR_API_KEY;
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => assert.fail("must not call Viator without a key");
  try {
    assert.deepEqual(await (await toursRequest(toursReq())).json(), { unavailable: true });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Tours: upstream error or throw → unavailable, key not leaked", async () => {
  process.env.VIATOR_API_KEY = "secret-key-xyz";
  process.env.VIATOR_DESTINATION_ID = "1";
  const realFetch = globalThis.fetch;
  const realErr = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => new Response("no", { status: 500 });
    let body = await (await toursRequest(toursReq())).text();
    assert.equal(body, '{"unavailable":true}');
    globalThis.fetch = async () => {
      throw new Error("down");
    };
    body = await (await toursRequest(toursReq())).text();
    assert.equal(body, '{"unavailable":true}');
    assert.ok(!body.includes("secret-key-xyz"));
  } finally {
    globalThis.fetch = realFetch;
    console.error = realErr;
  }
});

test("Tours: fake Viator answer → normalised tours, cached, key sent only upstream", async () => {
  process.env.VIATOR_API_KEY = "secret-key-xyz";
  process.env.VIATOR_DESTINATION_ID = "2";
  const realFetch = globalThis.fetch;
  let calls = 0;
  let sentKey;
  globalThis.fetch = async (_url, init) => {
    calls++;
    sentKey = init.headers["exp-api-key"];
    return Response.json(fakeViator);
  };
  try {
    const text = await (await toursRequest(toursReq())).text();
    assert.ok(!text.includes("secret-key-xyz"));
    const { tours } = JSON.parse(text);
    assert.equal(tours.length, 1);
    assert.equal(tours[0].photo, "https://media.viator.com/m.jpg");
    assert.equal(tours[0].rating, 4.8);
    assert.equal(tours[0].reviews, 785);
    assert.equal(tours[0].priceFrom, 24);
    assert.equal(tours[0].durationMinutes, 360);
    assert.equal(tours[0].productUrl, fakeViator.products[0].productUrl);
    assert.equal(tours[0].partner, true);
    await toursRequest(toursReq());
    assert.equal(calls, 1);
    assert.equal(sentKey, "secret-key-xyz");
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(normalizeTours({}), []);
});

test("Routing: calls api.heigit.org (not the retired host) with the key only in the header", async () => {
  let seen;
  const ok = () =>
    Response.json({
      features: [
        {
          geometry: {
            coordinates: [
              [44.5133, 40.1792],
              [44.7306, 40.1124],
            ],
          },
          properties: {
            segments: [{ duration: 600, distance: 5000 }],
            summary: { duration: 600, distance: 5000 },
          },
        },
      ],
    });
  await withOrs(
    async (url, o) => {
      seen = { url: String(url), auth: o.headers.Authorization, body: o.body };
      return ok();
    },
    async (logged) => {
      const res = await routeRequest(
        req({ ids: ["yerevan-base", "garni-temple"], profile: "foot-walking" }),
      );
      assert.equal(res.status, 200);
      const value = await res.json();
      assert.equal(value.minutes, 10);
      assert.ok(!JSON.stringify([value, logged]).includes("test-only-key"));
    },
  );
  assert.equal(
    seen.url,
    "https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson",
  );
  assert.equal(seen.auth, "test-only-key");
  assert.ok(!seen.url.includes("test-only-key") && !seen.body.includes("test-only-key"));
});
test("Routing: 410 and 502 from the provider become a 502 with provider_error, no key leaked", async () => {
  for (const status of [410, 502]) {
    await withOrs(
      async () => new Response("<html>gone</html>", { status }),
      async (logged) => {
        const res = await routeRequest(
          req({ ids: ["yerevan-base", "geghard-monastery"], profile: "driving-car" }),
        );
        assert.equal(res.status, 502);
        const body = await res.json();
        assert.deepEqual(body, { status: "unavailable", reason: "provider_error" });
        assert.ok(!JSON.stringify([body, logged]).includes("test-only-key"));
      },
    );
  }
});

const placesCode = compile(
  await readFile(new URL("../src/routes/api/public/places-enrichment.ts", import.meta.url), "utf8"),
)
  .replace(/import \{ createFileRoute \}[^\n]*\n/, "const createFileRoute = () => () => ({});\n")
  .replace(
    "../../../../public/legacy/entities.js",
    new URL("../public/legacy/entities.js", import.meta.url).href,
  )
  .replace("../../../lib/api-guard.server", guard);
const { enrichPlaces } = await import(uri(placesCode));

test("Places enrichment takes one place per request (each is a paid Google call)", async () => {
  const realFetch = globalThis.fetch;
  const prevKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ places: [] }), { status: 200 });
  };
  const mk = (ids) =>
    new Request("https://example.com/api/public/places-enrichment", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.9.9" },
      body: JSON.stringify({ entities: ids.map((id) => ({ id })) }),
    });
  try {
    const ids = armeniaEntities.filter((e) => e.category !== "esim").map((e) => e.id);
    assert.equal((await enrichPlaces(mk(ids.slice(0, 5)))).status, 400);
    assert.equal(calls, 0);
    assert.equal((await enrichPlaces(mk([ids[0]]))).status, 200);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = realFetch;
    if (prevKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = prevKey;
  }
});
