import { ico, ico3d } from "./icons.js";
import {
  PLACE_CITIES,
  PLACE_KINDS,
  PLACE_SECTIONS,
  findPlaces,
  inArmeniaBox,
  loadPlaces,
  placeMapUrl,
  placesReady,
} from "./places.js";
import { armeniaEntities } from "./entities.js";
import { selectRouteSuggestions } from "./trip-intelligence.js";
import { apiUrl, getDeviceLocation, installNativeShell } from "./native.js";

const categoryLabels = {
  attractions: "Attraction",
  "restaurants-cafes": "Restaurant/Cafe",
  hotels: "Hotel",
  tours: "Tour",
  "car-rentals": "Car rental",
  esim: "eSIM",
};

const categoryCounts = armeniaEntities.reduce((counts, entity) => {
  counts[entity.category] = (counts[entity.category] || 0) + 1;
  return counts;
}, {});

const tripClusters = [
  {
    id: "yerevan-arrival",
    title: "Yerevan first day",
    region: "Yerevan",
    driveLevel: "none",
    interests: ["history", "food", "nightlife"],
    baseStops: ["republic-square", "cascade-complex", "matenadaran"],
    restaurants: ["lavash-restaurant", "sherep-restaurant", "mirzoyan-library", "in-vino"],
    transport: { car: [], noCar: [] },
    note: "Walkable city day with museums, viewpoints, and a central restaurant.",
  },
  {
    id: "yerevan-food",
    title: "Yerevan food and cafes",
    region: "Yerevan",
    driveLevel: "none",
    interests: ["food", "wine", "nightlife"],
    baseStops: ["crumbs-bread-factory", "mirzoyan-library", "in-vino"],
    restaurants: ["gouroo-club-garden", "dolmama", "sherep-restaurant", "tavern-yerevan"],
    transport: { car: [], noCar: [] },
    note: "A lighter city day for cafes, Armenian food, and evening wine.",
  },
  {
    id: "garni-geghard",
    title: "Garni and Geghard",
    region: "Kotayk",
    driveLevel: "short",
    interests: ["history", "nature"],
    baseStops: ["garni-temple", "geghard-monastery"],
    restaurants: ["tavern-yerevan", "sherep-restaurant"],
    transport: { car: ["hertz-armenia"], noCar: ["hyur-service"] },
    note: "Short countryside route. Garni and Geghard belong together and should not be mixed with Sevan or Tatev in the same day.",
  },
  {
    id: "sevan-dilijan",
    title: "Lake Sevan and Dilijan",
    region: "Gegharkunik + Tavush",
    driveLevel: "medium",
    interests: ["nature", "hiking", "family"],
    baseStops: ["sevanavank-lake-sevan", "dilijan-national-park"],
    restaurants: ["tufenkian-old-dilijan"],
    transport: { car: ["sixt-armenia"], noCar: ["yerani-travel"] },
    note: "Northbound day with lake and forest. Best as a full day; Dilijan can become an overnight.",
  },
  {
    id: "ararat-vayots-dzor",
    title: "Khor Virap and Noravank",
    region: "Ararat + Vayots Dzor",
    driveLevel: "medium",
    interests: ["history", "wine", "nature"],
    baseStops: ["khor-virap", "noravank"],
    restaurants: ["in-vino"],
    transport: { car: ["hertz-armenia"], noCar: ["one-way-tour"] },
    note: "Southbound route for Ararat views, monastery scenery, and the wine-region corridor.",
  },
  {
    id: "tatev-syunik",
    title: "Tatev long-drive option",
    region: "Syunik",
    driveLevel: "long",
    interests: ["history", "nature", "hiking"],
    baseStops: ["tatev-monastery"],
    restaurants: [],
    transport: { car: ["sixt-armenia"], noCar: ["hyur-service"] },
    note: "Long-distance route. Only recommended in longer or intensive trips; better as an overnight than a casual day trip.",
  },
  {
    id: "practical-setup",
    title: "Arrival setup and logistics",
    region: "Armenia",
    driveLevel: "none",
    interests: ["food"],
    baseStops: ["republica-hotel-yerevan", "airalo-armenia-esim"],
    restaurants: ["lavash-restaurant"],
    transport: { car: ["hertz-armenia"], noCar: ["nomad-armenia-esim"] },
    note: "Useful setup day with hotel base, connectivity, and optional rental-car planning.",
  },
  {
    id: "yerevan-free",
    title: "Free day in Yerevan",
    region: "Yerevan",
    driveLevel: "none",
    interests: [],
    baseStops: [],
    restaurants: [
      "mirzoyan-library",
      "crumbs-bread-factory",
      "dolmama",
      "gouroo-club-garden",
      "tavern-yerevan",
      "sherep-restaurant",
      "in-vino",
      "lavash-restaurant",
    ],
    transport: { car: [], noCar: [] },
    note: "Open buffer day: rest, revisit a favourite, or add places from the map.",
  },
];

const interestToTags = {
  food: ["food", "cafe", "breakfast", "armenian", "brunch"],
  nature: ["nature", "lake", "view", "family"],
  history: ["history", "culture", "unesco", "classic", "museum"],
  wine: ["wine", "wine-route", "bar"],
  hiking: ["hiking", "nature", "long-drive"],
  nightlife: ["nightlife", "bar", "night"],
};

const groupSize = {
  solo: 1,
  couple: 2,
  friends: 3,
  family: 4,
};
// No photo of the place itself: a plain tile with the category icon. Never a stock photo,
// which would pass for the real restaurant or hotel.
function placeholderKind(entity) {
  const tags = entity.tags || [];
  if (entity.category === "restaurants-cafes")
    return tags.includes("wine") ? "wine" : tags.includes("cafe") ? "coffee" : "food";
  return (
    { hotels: "bed", tours: "compass", "car-rentals": "taxi", esim: "sim" }[entity.category] ||
    "pin"
  );
}
function localTravelImage(entity) {
  return `/legacy/ic/ph-${placeholderKind(entity)}.webp`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function googleFor(entity) {
  return state.googlePlaces[entity.id]?.google || null;
}

function entityCoordinates(entity) {
  return googleFor(entity)?.coordinates || entity.coordinates;
}

function entityImage(entity) {
  const google = googleFor(entity);
  return apiUrl(google?.photos?.[0]?.url) || entity.image || localTravelImage(entity);
}

function imageFallbackAttr(entity) {
  return `onerror="if(!this.dataset.fallback){this.dataset.fallback='1';this.src='${escapeHtml(entity.image || localTravelImage(entity))}'}else{this.onerror=null;this.src='${localTravelImage(entity)}'}"`;
}

function entityGallery(entity) {
  const google = googleFor(entity);
  const photos = google?.photos?.length ? google.photos.map((photo) => apiUrl(photo.url)) : [];
  return photos.length ? photos : [entity.image || localTravelImage(entity)];
}

function addressText(entity) {
  return googleFor(entity)?.formattedAddress || entity.cityRegion;
}

function openStatusText(entity) {
  const openNow = googleFor(entity)?.openNow;
  if (openNow === true) return "Open now";
  if (openNow === false) return "Closed now";
  return "Hours unavailable";
}

function googlePriceText(entity) {
  const priceLevel = googleFor(entity)?.priceLevel;
  if (!priceLevel) return priceText(entity);
  const level = String(priceLevel).replace("PRICE_LEVEL_", "").toLowerCase().replace(/_/g, " ");
  return level.charAt(0).toUpperCase() + level.slice(1);
}

function mapsUrl(entity) {
  const google = googleFor(entity);
  if (google?.googleMapsUrl) return google.googleMapsUrl;
  const coordinates = entityCoordinates(entity);
  return coordinates
    ? `https://www.google.com/maps/search/?api=1&query=${coordinates.lat},${coordinates.lng}`
    : null;
}
function scoreEntity(entity, interests) {
  const desiredTags = interests.flatMap((interest) => interestToTags[interest] || [interest]);
  return entity.tags.reduce((score, tag) => score + (desiredTags.includes(tag) ? 1 : 0), 0);
}

function pickRestaurant(cluster, inputs, usedIds) {
  const candidates = cluster.restaurants
    .map(getEntityById)
    .filter(Boolean)
    .filter((entity) => !usedIds.has(entity.id))
    .sort((a, b) => scoreEntity(b, inputs.interests) - scoreEntity(a, inputs.interests));
  return candidates[0]?.id || cluster.restaurants[0] || null;
}

function pickTransportEntity(cluster, inputs) {
  const options = inputs.transport === "car" ? cluster.transport.car : cluster.transport.noCar;
  return options.find(getEntityById) || null;
}

function clusterScore(cluster, inputs, index) {
  let score = 0;
  score += state.planner.anchors.filter((id) => cluster.baseStops.includes(id)).length * 100;
  inputs.interests.forEach((interest) => {
    if (cluster.interests.includes(interest)) score += 4;
  });
  if (inputs.group === "family" && cluster.interests.includes("family")) score += 4;
  if (inputs.transport === "no-car" && cluster.driveLevel !== "none") score += 1;
  if (inputs.transport === "car" && cluster.driveLevel !== "none") score += 2;
  if (inputs.pace === "relaxed" && cluster.driveLevel === "long") score -= 8;
  if (inputs.pace === "intensive" && cluster.driveLevel === "long") score += 3;
  if (index < 2) score += 1;
  return score;
}

function orderedClusters(inputs) {
  const cityFirst = tripClusters.find((cluster) => cluster.id === "yerevan-arrival");
  const practical = tripClusters.find((cluster) => cluster.id === "practical-setup");
  const candidates = tripClusters
    .filter(
      (cluster) => !["yerevan-arrival", "practical-setup", "yerevan-free"].includes(cluster.id),
    )
    .filter(
      (cluster) =>
        !(cluster.id === "tatev-syunik" && (inputs.days < 5 || inputs.pace === "relaxed")),
    )
    .filter(
      (cluster) =>
        !(cluster.driveLevel === "long" && inputs.transport === "no-car" && inputs.days < 6),
    )
    .map((cluster, index) => ({ cluster, score: clusterScore(cluster, inputs, index) }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.cluster);

  const result =
    inputs.days === 1 && state.planner.anchors.some((id) => !cityFirst.baseStops.includes(id))
      ? [...candidates, cityFirst]
      : [cityFirst, ...candidates];
  if ((inputs.days >= 4 || inputs.transport === "car") && !state.planner.anchors.length)
    result.push(practical);
  return result.filter(Boolean);
}

function capStopsForPace(stops, pace) {
  const cap = pace === "relaxed" ? 3 : pace === "intensive" ? 5 : 4;
  const places = stops.filter((id) =>
    ["attractions", "restaurants-cafes"].includes(getEntityById(id)?.category),
  );
  const essentials = stops.filter((id) => !places.includes(id));
  return [...places.slice(0, cap), ...essentials];
}

function estimateDailyCost(day, inputs) {
  inputs = { ...inputs, ...day.costInputs };
  const party = groupSize[inputs.group] || 2;
  const budgetRates = {
    budget: { meal: 12, city: 8, tour: 30, car: 42, hotel: 70, esim: 6 },
    mid: { meal: 24, city: 14, tour: 55, car: 65, hotel: 120, esim: 10 },
    premium: { meal: 45, city: 24, tour: 95, car: 110, hotel: 220, esim: 18 },
  };
  const rates = budgetRates[inputs.budget];
  let cost = 0;

  day.stops.forEach((id) => {
    const entity = getEntityById(id);
    if (!entity) return;
    if (entity.category === "restaurants-cafes") cost += rates.meal * party;
    if (entity.category === "attractions" && entity.estimatedPrice !== "Free")
      cost += rates.city * party;
    if (entity.category === "tours") cost += rates.tour * party;
    if (entity.category === "car-rentals") cost += rates.car;
    if (entity.category === "hotels") cost += rates.hotel;
    if (entity.category === "esim") cost += rates.esim;
  });

  if (
    day.driveLevel === "medium" &&
    inputs.transport === "no-car" &&
    !day.stops.some((id) => getEntityById(id)?.category === "tours")
  ) {
    cost += rates.tour * party;
  }
  if (
    day.driveLevel === "long" &&
    !day.stops.some((id) => ["tours", "car-rentals"].includes(getEntityById(id)?.category))
  )
    cost += inputs.transport === "car" ? rates.car : rates.tour * party;
  if (inputs.pace === "intensive") cost = Math.round(cost * 1.15);

  return Math.max(cost, rates.meal * party);
}
function buildDayFromCluster(cluster, inputs, index, overrides = {}) {
  const usedIds = new Set(
    state.plan.flatMap((day, dayIndex) => (dayIndex === index ? [] : day.stops)),
  );
  const stops = [...cluster.baseStops];
  const restaurant = pickRestaurant(cluster, inputs, usedIds);
  if (restaurant) stops.push(restaurant);

  const transportId = pickTransportEntity(cluster, inputs);
  if (transportId && (cluster.driveLevel !== "none" || index === 0 || inputs.transport === "car"))
    stops.push(transportId);
  if (index === 0 && !stops.includes("airalo-armenia-esim")) stops.push("airalo-armenia-esim");

  const finalStops = capStopsForPace(
    [...new Set([...(overrides.prependStops || []), ...stops, ...(overrides.appendStops || [])])],
    inputs.pace,
  );
  const needsTransport = cluster.driveLevel !== "none";
  const transportNote = needsTransport
    ? inputs.transport === "car"
      ? "Use own/rental car"
      : "Tour/driver recommended"
    : "Walk/taxi within Yerevan";
  const title =
    inputs.pace === "relaxed"
      ? `${cluster.title} (easy pace)`
      : inputs.pace === "intensive"
        ? `${cluster.title} (full day)`
        : cluster.title;
  const day = {
    clusterId: cluster.id,
    title,
    region: cluster.region,
    note: overrides.note || cluster.note,
    driveLevel: overrides.driveLevel || cluster.driveLevel,
    transportNote,
    stops: finalStops,
  };
  day.estimatedCost = estimateDailyCost(day, inputs);
  return day;
}
function adjustDay(dayIndex, action) {
  const inputs = currentInputs();
  const currentDay = state.plan[dayIndex];
  if (!currentDay) return;

  if (action === "change") {
    const existingClusterIds = new Set(state.plan.map((day) => day.clusterId));
    const options = orderedClusters(inputs).filter(
      (cluster) => cluster.id !== currentDay.clusterId,
    );
    // When every route is already in the trip, offer an open day rather than a duplicate.
    const replacement =
      options.find((cluster) => !existingClusterIds.has(cluster.id)) ||
      (currentDay.clusterId !== "yerevan-free" ? clusterById("yerevan-free") : options[0]) ||
      clusterById("yerevan-arrival");
    state.plan[dayIndex] = buildDayFromCluster(replacement, inputs, dayIndex, {
      note: `${replacement.note} Swapped by Change this day.`,
    });
    refreshGeneratedPlan("Day changed");
    return;
  }

  if (action === "cheaper") {
    const cheaperInputs = {
      ...inputs,
      budget: "budget",
      transport: currentDay.driveLevel === "none" ? inputs.transport : "no-car",
    };
    const cheaperStops = currentDay.stops
      .filter((id) => !["hotels", "car-rentals"].includes(getEntityById(id)?.category))
      .filter(
        (id) =>
          !(
            getEntityById(id)?.category === "restaurants-cafes" &&
            ["dolmama", "gouroo-club-garden"].includes(id)
          ),
      );
    if (!cheaperStops.some((id) => getEntityById(id)?.category === "restaurants-cafes"))
      cheaperStops.push("crumbs-bread-factory");
    state.plan[dayIndex] = {
      ...currentDay,
      title: `${currentDay.title.replace(" (budget-adjusted)", "")} (budget-adjusted)`,
      note: "Cheaper version: fewer paid services, simpler food stop, and lower-cost assumptions.",
      costInputs: { budget: "budget" },
      transportNote:
        currentDay.driveLevel === "none"
          ? currentDay.transportNote
          : "Tour/driver recommended; compare low-cost group options",
      stops: capStopsForPace([...new Set(cheaperStops)], inputs.pace),
    };
    state.plan[dayIndex].estimatedCost = estimateDailyCost(state.plan[dayIndex], cheaperInputs);
    refreshGeneratedPlan("Made day cheaper");
    return;
  }

  if (action === "less-driving") {
    const replacement =
      currentDay.driveLevel === "none"
        ? clusterById("yerevan-food")
        : clusterById("yerevan-arrival");
    state.plan[dayIndex] = buildDayFromCluster(replacement, inputs, dayIndex, {
      note: "Less-driving version: replaced countryside movement with a city-focused day.",
    });
    refreshGeneratedPlan("Reduced driving");
    return;
  }

  if (action === "more-food") {
    const foodOptions = [
      "lavash-restaurant",
      "sherep-restaurant",
      "tavern-yerevan",
      "in-vino",
      "crumbs-bread-factory",
      "mirzoyan-library",
    ];
    const nextFood = foodOptions.find((id) => !currentDay.stops.includes(id));
    if (nextFood) {
      const previousFood = currentDay.stops.find(
        (id) => getEntityById(id)?.category === "restaurants-cafes",
      );
      currentDay.stops = previousFood
        ? currentDay.stops.map((id) => (id === previousFood ? nextFood : id))
        : [...currentDay.stops, nextFood];
    }
    currentDay.note = `${currentDay.note} Added a stronger food/cafe stop.`;
    currentDay.estimatedCost = estimateDailyCost(currentDay, inputs);
    refreshGeneratedPlan("Added more food");
    return;
  }

  if (action === "more-nature") {
    const replacement =
      currentDay.driveLevel === "none"
        ? clusterById("garni-geghard")
        : clusterById("sevan-dilijan");
    state.plan[dayIndex] = buildDayFromCluster(replacement, inputs, dayIndex, {
      note: `${replacement.note} Nature-forward adjustment.`,
    });
    refreshGeneratedPlan("Added more nature");
  }
}

/* ==========================================================================
   Armenia AI — Living Trip Cockpit UI layer
   Data, clusters and trip-building rules above are unchanged from the
   original app. Everything below renders the redesigned screens.
   ========================================================================== */

const STORE_KEY = "armeniaTripV2";
const GEO_CATEGORIES = ["attractions", "restaurants-cafes", "hotels"];
const BASE = { lat: 40.1792, lng: 44.5133, name: "Yerevan" };
const STATUS_LABEL = {
  booked: "Marked booked",
  not: "Not booked",
  flexible: "Flexible",
  needs: "Needs attention",
};

function readStored(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showToast("Changes are kept for this visit. Storage is unavailable.");
  }
}
const storedTrip = readStored(STORE_KEY, null);
const validIds = new Set(armeniaEntities.map((e) => e.id));
const recoveredPlan = Array.isArray(storedTrip?.plan)
  ? storedTrip.plan
      .slice(0, 7)
      .filter((d) => d && Array.isArray(d.stops) && clusterById(d.clusterId))
      .map((d) => ({ ...d, stops: [...new Set(d.stops.filter((id) => validIds.has(id)))] }))
  : [];
const recoveredSaved = readStored("armeniaMvpSaved", []);
// A place lives in one day only. Keep it in the day whose route it belongs to, else the first one.
function dedupePlanDays(plan) {
  const where = new Map();
  plan.forEach((d, k) => {
    d.stops.forEach((id) => {
      const e = armeniaEntities.find((x) => x.id === id);
      if (!e || !["attractions", "restaurants-cafes"].includes(e.category)) return;
      const own = clusterById(d.clusterId)?.baseStops?.includes(id);
      const cur = where.get(id);
      if (cur == null || (own && !cur.own)) where.set(id, { k, own });
    });
  });
  plan.forEach((d, k) => {
    d.stops = d.stops.filter((id) => !where.has(id) || where.get(id).k === k);
  });
  return plan;
}
dedupePlanDays(recoveredPlan);

const state = {
  saved: Array.isArray(recoveredSaved)
    ? [...new Set(recoveredSaved.map((item) => item?.id || item).filter((id) => validIds.has(id)))]
    : [],
  plan: recoveredPlan,
  generatedEntityIds: [],
  lastInputs: storedTrip?.inputs || null,
  googlePlaces: {},
  googleAsked: {},
  startDate:
    /^\d{4}-\d{2}-\d{2}$/.test(storedTrip?.startDate || "") &&
    !Number.isNaN(Date.parse(storedTrip.startDate))
      ? storedTrip.startDate
      : "",
  userBuilt: Boolean(storedTrip?.userBuilt),
  bookings: storedTrip?.bookings || {},
  planner: storedTrip?.planner || {
    startDate: "",
    days: 5,
    group: "couple",
    budget: "mid",
    interests: ["history", "nature", "food"],
    transport: "no-car",
    pace: "balanced",
    anchors: ["garni-temple", "geghard-monastery"],
  },
  plannerView: storedTrip?.userBuilt ? "result" : "form",
  plannerMore: false,
  mapDay: null,
  mapWhole: false,
  selectedStop: null,
  preview: null,
  adjustOpen: false,
  sheet: "half",
  exploreFilter: "route",
  expandedDays: new Set([0]),
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const defaultPlanner = {
  startDate: state.startDate,
  days: 5,
  group: "couple",
  budget: "mid",
  interests: ["history", "nature", "food"],
  transport: "no-car",
  pace: "balanced",
  anchors: ["garni-temple", "geghard-monastery"],
};
state.planner = {
  ...defaultPlanner,
  ...(state.planner && typeof state.planner === "object" ? state.planner : {}),
};
state.planner.days = Math.max(1, Math.min(7, Number(state.planner.days) || 5));
for (const [key, allowed] of Object.entries({
  group: ["solo", "couple", "friends", "family"],
  budget: ["budget", "mid", "premium"],
  transport: ["no-car", "car"],
  pace: ["relaxed", "balanced", "intensive"],
}))
  if (!allowed.includes(state.planner[key])) state.planner[key] = defaultPlanner[key];
state.planner.interests = Array.isArray(state.planner.interests)
  ? state.planner.interests.filter((i) => interestToTags[i])
  : defaultPlanner.interests;
state.planner.anchors = Array.isArray(state.planner.anchors)
  ? state.planner.anchors.filter((id) => validIds.has(id))
  : defaultPlanner.anchors;
if (!state.lastInputs || !["budget", "mid", "premium"].includes(state.lastInputs.budget))
  state.lastInputs = null;
if (!state.bookings || typeof state.bookings !== "object" || Array.isArray(state.bookings))
  state.bookings = {};

/* ---------- persistence ---------- */
function persistTrip() {
  dedupePlanDays(state.plan);
  state.generatedEntityIds = [...new Set(state.plan.flatMap((day) => day.stops))];
  writeStored(STORE_KEY, {
    plan: state.plan,
    inputs: state.lastInputs,
    startDate: state.startDate,
    bookings: state.bookings,
    userBuilt: state.userBuilt,
    planner: state.planner,
  });
}
function persistSaved() {
  writeStored("armeniaMvpSaved", state.saved);
}

/* ---------- small helpers ---------- */
function getEntityById(id) {
  return armeniaEntities.find((entity) => entity.id === id);
}
function isSaved(id) {
  return state.saved.includes(id);
}
function inPlan(id) {
  return state.plan.some((day) => day.stops.includes(id));
}
function shortName(entity) {
  return (entity?.name || "")
    .replace(/ (Temple|Monastery|Complex|Restaurant|National Park)$/i, "")
    .replace(/ - Lake Sevan$/, "")
    .replace(/, .*$/, "");
}
function cleanTitle(title) {
  return String(title || "").replace(/\s*\((easy pace|full day|budget-adjusted)\)/g, "");
}
function ratingText(entity) {
  const google = googleFor(entity);
  const rating = typeof google?.rating === "number" ? google.rating : entity.rating;
  const reviewCount =
    typeof google?.reviewCount === "number" ? google.reviewCount : entity.reviewCount;
  if (!rating) return "";
  return `★ ${rating.toFixed(1)}${reviewCount ? ` (${reviewCount.toLocaleString()})` : ""}`;
}
function priceText(entity) {
  return entity.fromPrice ? `From ${entity.fromPrice}` : entity.estimatedPrice || "Price varies";
}
function labelText(value) {
  return String(value || "").replace(/-/g, " ");
}
function publicTags(entity) {
  return entity.tags.filter((tag) => !/demo/i.test(tag));
}
function coords(entity) {
  return entity ? entity.coordinates : null;
}
function isGeo(entity) {
  return entity && GEO_CATEGORIES.includes(entity.category) && coords(entity);
}

function haversine(a, b) {
  if (!a || !b) return 0;
  const r = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return r * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function legMinutes(a, b) {
  const km = haversine(a, b);
  if (km < 0.4) return 5;
  if (km < 6) return Math.max(5, Math.round((km * 4 + 6) / 5) * 5);
  return Math.round((((km * 1.3) / 58) * 60) / 5) * 5;
}
function visitMinutes(entity) {
  const custom = {
    matenadaran: 90,
    "garni-temple": 75,
    "geghard-monastery": 60,
    "tatev-monastery": 150,
    "dilijan-national-park": 120,
    "sevanavank-lake-sevan": 75,
    "cascade-complex": 60,
    "republic-square": 45,
    "khor-virap": 60,
    noravank: 75,
  };
  if (custom[entity.id]) return custom[entity.id];
  if (entity.category === "restaurants-cafes") return 75;
  if (entity.category === "hotels") return 0;
  return 60;
}
function fmtTime(minutes) {
  const m = Math.round(minutes);
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
function fmtDur(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
function navUrl(entity) {
  const c = entityCoordinates(entity);
  return c
    ? `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}`
    : mapsUrl(entity);
}

/* ---------- dates / current day ---------- */
function tripStart() {
  return state.startDate ? new Date(`${state.startDate}T00:00:00Z`) : null;
}
function armeniaToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Yerevan",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type).value;
  return new Date(`${get("year")}-${get("month")}-${get("day")}T00:00:00Z`);
}
function currentDayIndex() {
  const start = tripStart();
  if (!start || !state.plan.length) return 0;
  const today = armeniaToday();
  const diff = Math.round((today - start) / 86400000);
  return Math.max(0, Math.min(state.plan.length - 1, diff));
}
function tripPhase() {
  const start = tripStart();
  if (!start) return "planned";
  const today = armeniaToday();
  const diff = Math.round((today - start) / 86400000);
  if (diff < 0) return `Starts in ${-diff} day${diff === -1 ? "" : "s"}`;
  if (diff >= state.plan.length) return "Trip complete";
  return "live";
}
function dayDate(index, opts = { weekday: "short", day: "numeric", month: "short" }) {
  const start = tripStart();
  if (!start) return "";
  const date = new Date(start);
  date.setUTCDate(date.getUTCDate() + index);
  return date.toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
}
function tripDateRange() {
  if (!tripStart()) return `${state.plan.length} days · dates flexible`;
  return `${dayDate(0, { day: "numeric", month: "short" })} – ${dayDate(state.plan.length - 1, { day: "numeric", month: "short" })}`;
}

/* ---------- itinerary model ---------- */
const roadRoutes = new Map();
const routeRequests = new Map();
const routeFailures = new Map();
function dayOrigin(day) {
  const index = state.plan.indexOf(day);
  const hotel =
    index > 0
      ? state.plan[index - 1].stops
          .map(getEntityById)
          .filter((e) => e?.category === "hotels")
          .at(-1)
      : null;
  return hotel
    ? { ...coords(hotel), name: hotel.name, id: hotel.id }
    : { ...BASE, id: "yerevan-base" };
}
function routeSpec(day, override) {
  const places = (override || day?.stops || []).map(getEntityById).filter(isGeo);
  const ordered = [
    ...places.filter((e) => e.category !== "hotels"),
    ...places.filter((e) => e.category === "hotels"),
  ];
  const ids = [dayOrigin(day).id, ...ordered.map((e) => e.id)];
  if (
    ordered.length &&
    ordered.at(-1).category !== "hotels" &&
    haversine(coords(ordered.at(-1)), BASE) > 15
  )
    ids.push("yerevan-base");
  const profile =
    day?.driveLevel === "none" && currentInputs().transport === "no-car"
      ? "foot-walking"
      : "driving-car";
  return { ids, profile };
}
function routeKey(spec) {
  return JSON.stringify(spec);
}
function roadRoute(day, override) {
  return roadRoutes.get(routeKey(routeSpec(day, override)));
}
async function requestRoadRoute(day, override) {
  const spec = routeSpec(day, override);
  const key = routeKey(spec);
  if (
    spec.ids.length < 2 ||
    roadRoutes.has(key) ||
    Date.now() - (routeFailures.get(key) || 0) < 60000
  )
    return;
  if (routeRequests.has(key)) return routeRequests.get(key);
  const task = (async () => {
    try {
      const response = await fetch(apiUrl("/api/public/road-route"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(spec),
        signal: AbortSignal.timeout(18000),
      });
      if (!response.ok) throw new Error("Route unavailable");
      const route = await response.json();
      if (route.status !== "ok" || route.legs.length !== spec.ids.length - 1)
        throw new Error("Invalid route");
      roadRoutes.set(key, route);
      renderAll(false);
    } catch {
      routeFailures.set(key, Date.now());
    } finally {
      routeRequests.delete(key);
    }
  })();
  routeRequests.set(key, task);
  return task;
}
async function syncRoadRoutes() {
  for (const day of [...state.plan]) await requestRoadRoute(day);
  const d = currentDayIndex();
  const day = state.plan[d];
  if (roadRoute(day)) {
    for (const s of routeSuggestions(d)
      .filter((s) => s.kind === "add")
      .slice(0, 2)) {
      await requestRoadRoute(day, previewIds(day, s));
    }
  }
}
function dayStartMinutes() {
  const pace = currentInputs().pace;
  return pace === "relaxed" ? 600 : pace === "intensive" ? 510 : 540;
}
function dayPlan(day, idsOverride) {
  const ids = idsOverride || day?.stops || [];
  const entities = ids.map(getEntityById).filter(Boolean);
  const geo = entities.filter(isGeo);
  const ordered = [
    ...geo.filter((e) => e.category !== "hotels"),
    ...geo.filter((e) => e.category === "hotels"),
  ];
  const logistics = entities.filter((e) => !isGeo(e));
  const services = entities.filter((e) =>
    ["hotels", "tours", "car-rentals", "esim"].includes(e.category),
  );
  let t = dayStartMinutes();
  const origin = dayOrigin(day);
  let prev = origin;
  const road = roadRoute(day, idsOverride);
  let drive = 0;
  const stops = ordered.map((entity, index) => {
    const leg = road?.legs[index]?.minutes ?? legMinutes(prev, coords(entity));
    drive += leg;
    const arrive = t + leg;
    const duration = visitMinutes(entity);
    t = arrive + duration;
    const from = index ? shortName(ordered[index - 1]) : origin.name;
    prev = coords(entity);
    return { entity, index, leg, arrive, depart: t, duration, from };
  });
  let returnLeg = 0;
  if (stops.length && ordered.at(-1)?.category !== "hotels" && haversine(prev, BASE) > 15) {
    returnLeg = road?.legs[ordered.length]?.minutes ?? legMinutes(prev, BASE);
    drive += returnLeg;
    t += returnLeg;
  }
  return {
    stops,
    logistics,
    services,
    driveMinutes: drive,
    returnLeg,
    startMinutes: dayStartMinutes(),
    endMinutes: t,
    origin,
    routed: Boolean(road),
  };
}
function daySummary(day) {
  const p = dayPlan(day);
  return `${p.stops.length} stop${p.stops.length === 1 ? "" : "s"} · ${p.routed ? "" : "~"}${fmtDur(p.driveMinutes)} ${p.routed ? "travel" : "estimated travel"}`;
}
function bookingStatus(entity, day) {
  if (state.bookings[entity.id]) return state.bookings[entity.id];
  if (["tours", "car-rentals"].includes(entity.category))
    return day && day.driveLevel !== "none" ? "needs" : "not";
  if (entity.category === "hotels" || entity.category === "esim") return "not";
  return "flexible";
}
function stopRole(entity) {
  if (entity.category === "restaurants-cafes") return "Lunch";
  if (entity.category === "hotels") return "Stay";
  return shortName(entity);
}
function practicalNote(entity, stop) {
  if (entity.category === "hotels") return "Confirm check-in time and availability with the hotel.";
  if (entity.category === "restaurants-cafes")
    return "Check opening hours and reservation requirements with the restaurant.";
  if (entity.estimatedPrice && /paid/i.test(entity.estimatedPrice))
    return "Paid entry · bring some cash in dram.";
  if (stop && stop.arrive > 17 * 60 + 30)
    return "Late arrival · light fades early in shoulder season.";
  if (publicTags(entity).includes("nature")) return "Wear proper shoes · paths can be uneven.";
  return "Check admission and opening hours before visiting; dress modestly for churches.";
}

/* ---------- trip intelligence (deterministic rules) ---------- */
function insertionFor(entity, day) {
  const p = dayPlan(day);
  const points = [p.origin, ...p.stops.map((s) => coords(s.entity))];
  const c = coords(entity);
  let best = null;
  const minPos = entity.category === "restaurants-cafes" && p.stops.length >= 2 ? 1 : 0;
  for (let i = minPos; i < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const proposedIds = [...p.stops.map((s) => s.entity.id)];
    proposedIds.splice(i, 0, entity.id);
    const proposed = roadRoute(day, proposedIds);
    const baseline = roadRoute(day);
    const extra =
      proposed && baseline
        ? proposed.minutes - baseline.minutes
        : b
          ? legMinutes(a, c) + legMinutes(c, b) - legMinutes(a, b)
          : legMinutes(a, c);
    const routed = Boolean(proposed && baseline);
    if (!best || (routed && !best.routed) || (routed === best.routed && extra < best.extra))
      best = { pos: i, extra: Math.max(0, extra), routed };
  }
  return best;
}
function previewIds(day, suggestion) {
  const p = dayPlan(day);
  const geoIds = p.stops.map((s) => s.entity.id);
  if (suggestion.kind === "add") geoIds.splice(suggestion.pos, 0, suggestion.id);
  if (suggestion.kind === "move") geoIds.splice(geoIds.indexOf(suggestion.id), 1);
  return [...geoIds, ...p.logistics.map((e) => e.id)];
}
function routeSuggestions(dayIndex) {
  const day = state.plan[dayIndex];
  if (!day) return [];
  const p = dayPlan(day);
  const used = new Set(state.plan.flatMap((d) => d.stops));
  const candidates = armeniaEntities
    .filter(
      (e) =>
        ["attractions", "restaurants-cafes"].includes(e.category) && !used.has(e.id) && coords(e),
    )
    .map((e) => ({ e, ...insertionFor(e, day) }))
    .filter((c) => c.extra <= 35)
    .sort((a, b) => a.extra - b.extra);
  const out = [];
  const hasFood = p.stops.some((s) => s.entity.category === "restaurants-cafes");
  const { food, sight, tight, movable } = selectRouteSuggestions({
    candidates,
    stops: p.stops,
    dayIndex,
    dayCount: state.plan.length,
    endMinutes: p.endMinutes,
    travelMinutes: p.driveMinutes,
  });
  const nextName = (pos) => (p.stops[pos] ? shortName(p.stops[pos].entity) : null);

  if (tight && p.stops.length > 2 && dayIndex < state.plan.length - 1) {
    if (movable)
      out.push({
        kind: "move",
        day: dayIndex,
        id: movable.entity.id,
        title: "Today is tight",
        sub: `Move ${shortName(movable.entity)} to Day ${dayIndex + 2}`,
        badge: `−${fmtDur(movable.duration + movable.leg)}`,
      });
  }
  if (food)
    out.push({
      kind: "add",
      day: dayIndex,
      id: food.e.id,
      pos: food.pos,
      extra: food.extra,
      title: hasFood ? `${shortName(food.e)} on your way` : "Lunch near your route",
      sub: `${food.e.name}${nextName(food.pos) ? ` · before ${nextName(food.pos)}` : ""}`,
      badge: `+${food.routed ? "" : "~"}${food.extra} min`,
    });
  if (sight && !tight)
    out.push({
      kind: "add",
      day: dayIndex,
      id: sight.e.id,
      pos: sight.pos,
      extra: sight.extra,
      title: nextName(sight.pos) ? `Stop before ${nextName(sight.pos)}` : "Worth adding today",
      sub: sight.e.name,
      badge: `+${sight.routed ? "" : "~"}${sight.extra} min`,
    });
  return out.slice(0, 3);
}
function tripIssues() {
  const issues = [];
  state.plan.forEach((day, index) => {
    const p = dayPlan(day);
    const firstPlace = p.stops.find((s) => s.entity.category === "attractions");
    if (p.driveMinutes > 210)
      issues.push({
        day: index,
        text: `Day ${index + 1} has ${fmtDur(p.driveMinutes)} of driving`,
        cta: "Reduce driving",
        action: "less-driving",
      });
    if (day.driveLevel !== "none" && firstPlace) {
      const transport = p.logistics.find((e) => ["tours", "car-rentals"].includes(e.category));
      if (!transport && currentInputs().transport === "no-car")
        issues.push({
          day: index,
          text: `You still need transport to ${shortName(firstPlace.entity)}`,
          cta: "Find a driver",
          open: "hyur-service",
        });
      else if (transport && bookingStatus(transport, day) !== "booked")
        issues.push({
          day: index,
          text: `You still need transport to ${shortName(firstPlace.entity)}`,
          cta: "Check availability",
          open: transport.id,
        });
    }
    p.stops
      .filter((s) => s.entity.category === "attractions" && s.arrive > 17 * 60 + 30)
      .forEach((s) => {
        issues.push({
          day: index,
          text: `${shortName(s.entity)} may close before you arrive at ${fmtTime(s.arrive)}`,
          cta: "Review day",
          map: index,
        });
      });
  });
  const hotel = state.plan
    .flatMap((d) => d.stops)
    .map(getEntityById)
    .find((e) => e?.category === "hotels");
  if (hotel && bookingStatus(hotel) !== "booked")
    issues.push({
      day: 0,
      text: `Your stay at ${hotel.name} isn't booked yet`,
      cta: "Check availability",
      open: hotel.id,
    });
  return issues;
}
function dealContext(entity) {
  const dayIndex = state.plan.findIndex((day) => day.stops.includes(entity.id));
  if (entity.category === "esim")
    return dayIndex >= 0 ? "Airport arrival · works from Day 1" : "Airport arrival essential";
  if (["tours", "car-rentals"].includes(entity.category)) {
    if (dayIndex >= 0) {
      const target = dayPlan(state.plan[dayIndex]).stops.find(
        (s) => s.entity.category === "attractions",
      );
      return `Transport for Day ${dayIndex + 1}${target ? ` · ${shortName(target.entity)}` : ""}`;
    }
    const countryside = state.plan.findIndex((d) => d.driveLevel !== "none");
    return countryside >= 0
      ? `Could cover Day ${countryside + 1}'s countryside drive`
      : "Countryside day trips";
  }
  if (entity.category === "hotels")
    return dayIndex >= 0
      ? `Your base from Day ${dayIndex + 1}`
      : `Near your ${entity.cityRegion.split(",")[0]} days`;
  if (dayIndex >= 0) return `Useful for Day ${dayIndex + 1}`;
  return "Near your route";
}
function dealAction(entity) {
  if (entity.category === "tours") return "Check availability";
  if (entity.category === "car-rentals") return "Book";
  if (entity.category === "hotels") return "Check availability";
  if (entity.category === "esim") return "View plans";
  return "Add to trip";
}
function fitForEntity(entity) {
  for (let d = 0; d < state.plan.length; d++) {
    const p = dayPlan(state.plan[d]);
    const stop = p.stops.find((s) => s.entity.id === entity.id);
    if (stop)
      return {
        inPlan: true,
        day: d,
        lines: [
          `Day ${d + 1} · stop ${stop.index + 1} of ${p.stops.length}`,
          `Arrive ${fmtTime(stop.arrive)} · ${stop.duration ? `${fmtDur(stop.duration)} here` : "overnight"}`,
          `${fmtDur(stop.leg)} from ${stop.from}`,
        ],
      };
    if (state.plan[d].stops.includes(entity.id))
      return {
        inPlan: true,
        day: d,
        lines: [dealContext(entity), STATUS_LABEL[bookingStatus(entity, state.plan[d])]],
      };
  }
  if (!isGeo(entity)) return { inPlan: false, lines: [dealContext(entity)] };
  let best = null;
  state.plan.forEach((day, d) => {
    const ins = insertionFor(entity, day);
    if (ins && (!best || ins.extra < best.extra)) best = { ...ins, day: d };
  });
  if (!best) return { inPlan: false, lines: [] };
  const p = dayPlan(state.plan[best.day]);
  const before = p.stops[best.pos - 1];
  const after = p.stops[best.pos];
  const lines = [`${best.extra} min from your Day ${best.day + 1} route`];
  if (before && after)
    lines.push(`Fits between ${shortName(before.entity)} and ${shortName(after.entity)}`);
  if (after)
    lines.push(
      `Adding this moves arrival at ${shortName(after.entity)} to ${fmtTime(after.arrive + best.extra + visitMinutes(entity))}`,
    );
  return { inPlan: false, day: best.day, pos: best.pos, extra: best.extra, lines };
}

/* ---------- planning (inputs come from the redesigned planner) ---------- */
function getPlannerInputs() {
  const p = state.planner;
  const interests = new Set(p.interests);
  p.anchors.forEach((id) => (anchorInterestMap[id] || []).forEach((i) => interests.add(i)));
  return {
    days: Number(p.days),
    budget: p.budget,
    group: p.group,
    transport: p.transport,
    pace: p.pace,
    interests: [...interests].filter((i) =>
      Object.prototype.hasOwnProperty.call(interestToTags, i),
    ),
  };
}
const anchorInterestMap = {
  "garni-temple": ["history", "nature"],
  "geghard-monastery": ["history", "nature"],
  "sevanavank-lake-sevan": ["nature"],
  "dilijan-national-park": ["nature", "hiking"],
  "khor-virap": ["history", "nature"],
  noravank: ["history", "wine", "nature"],
  "tatev-monastery": ["history", "nature", "hiking"],
  "lavash-restaurant": ["food"],
};
function currentInputs() {
  return state.lastInputs || getPlannerInputs();
}
function clusterById(id) {
  return tripClusters.find((cluster) => cluster.id === id);
}

function buildPlan(shouldSave = true) {
  const inputs = getPlannerInputs();
  state.lastInputs = inputs;
  const usedIds = new Set();
  const region = state.planner.region || "daytrips";
  const clusters = orderedClusters(inputs).filter((c) =>
    region === "yerevan"
      ? c.driveLevel === "none"
      : region === "daytrips"
        ? c.driveLevel !== "long"
        : true,
  );
  const selectedClusters = [];
  // Longer trips than there are distinct routes get open days instead of a repeated day.
  while (selectedClusters.length < inputs.days)
    selectedClusters.push(clusters[selectedClusters.length] || clusterById("yerevan-free"));

  state.plan = selectedClusters.map((cluster, index) => {
    const stops = [...cluster.baseStops];
    const restaurant = pickRestaurant(cluster, inputs, usedIds);
    if (restaurant) stops.push(restaurant);
    const transportId = pickTransportEntity(cluster, inputs);
    if (transportId && (cluster.driveLevel !== "none" || index === 0 || inputs.transport === "car"))
      stops.push(transportId);
    if (index === 0 && !stops.includes("airalo-armenia-esim")) stops.push("airalo-armenia-esim");
    const finalStops = capStopsForPace([...new Set(stops)], inputs.pace);
    finalStops.forEach((id) => usedIds.add(id));
    const needsTransport = cluster.driveLevel !== "none";
    const transportNote = needsTransport
      ? inputs.transport === "car"
        ? "Use own/rental car"
        : "Tour/driver recommended"
      : "Walk/taxi within Yerevan";
    const title =
      inputs.pace === "relaxed"
        ? `${cluster.title} (easy pace)`
        : inputs.pace === "intensive"
          ? `${cluster.title} (full day)`
          : cluster.title;
    const day = {
      clusterId: cluster.id,
      title,
      region: cluster.region,
      note: cluster.note,
      driveLevel: cluster.driveLevel,
      transportNote,
      stops: finalStops,
    };
    day.estimatedCost = estimateDailyCost(day, inputs);
    return day;
  });
  if (state.planner.fill === false) {
    const keep = new Set(state.planner.anchors);
    state.plan.forEach((day) => {
      day.stops = day.stops.filter((id) => keep.has(id) || !isGeo(getEntityById(id)));
    });
  }
  // A place appears only once in the trip: later repeats are dropped.
  const seen = new Set();
  state.plan.forEach((day) => {
    day.stops = day.stops.filter((id) => {
      if (!isGeo(getEntityById(id))) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  });
  if (typeof placeMissingAnchors === "function") placeMissingAnchors();
  if (shouldSave) saveGeneratedTrip();
  else persistTrip();
}
function saveGeneratedTrip() {
  state.userBuilt = true;
  persistTrip();
}
function refreshGeneratedPlan(message) {
  persistTrip();
  renderAll();
  if (message) showToast(message);
}

/* ---------- toast ---------- */
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

/* ---------- shared templates ---------- */
const ICON = {
  pin: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 1 1 13 0c0 4.8-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/></svg>`,
  nav: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 11 16-7-7 16-2-7-7-2Z"/></svg>`,
  locate: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22"/></svg>`,
  spark: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></svg>`,
  chevron: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`,
  close: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  bookmark: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4V4Z"/></svg>`,
  car: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16V11l2-5h10l2 5v5M4 16h16v3H4zM7.5 13h.01M16.5 13h.01"/></svg>`,
  alert: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4M12 17h.01"/></svg>`,
  tag: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5-8.5-8.5Z"/><circle cx="8" cy="8.5" r="1.4"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`,
};
function img(entity, cls = "") {
  return `<img class="${cls}" src="${entityImage(entity)}" alt="${escapeHtml(entity.name)}" loading="lazy" ${imageFallbackAttr(entity)} />`;
}
function statusChip(status) {
  return `<span class="status status-${status}">${STATUS_LABEL[status]}</span>`;
}

/* ==========================================================================
   TODAY
   ========================================================================== */
function renderToday() {
  const root = $("#todayRoot");
  if (!root || !state.plan.length) return;
  const dayIndex = currentDayIndex();
  const day = state.plan[dayIndex];
  const p = dayPlan(day);
  const next = p.stops[0];
  const hero = next?.entity || getEntityById("cascade-complex");
  const phase = tripPhase();
  const isCurrent = phase === "live" || phase === "planned";
  const suggestions = routeSuggestions(dayIndex);
  const pending = p.services.filter(
    (e) => ["needs", "not"].includes(bookingStatus(e, day)) && e.category !== "esim",
  );

  const chips = [];
  const tight = suggestions.find((s) => s.kind === "move");
  const lunch = suggestions.find(
    (s) => s.kind === "add" && getEntityById(s.id)?.category === "restaurants-cafes",
  );
  const hasFood = p.stops.some((s) => s.entity.category === "restaurants-cafes");
  if (tight)
    chips.push(
      `<button class="ai-chip is-alert" data-suggest="${suggestions.indexOf(tight)}" data-suggest-day="${dayIndex}">Today is tight</button>`,
    );
  if (lunch)
    chips.push(
      `<button class="ai-chip" data-suggest="${suggestions.indexOf(lunch)}" data-suggest-day="${dayIndex}">${hasFood ? `Add ${escapeHtml(shortName(getEntityById(lunch.id)))}` : "Add lunch"} · ${lunch.badge}</button>`,
    );
  chips.push(
    `<button class="ai-chip" data-day-action="cheaper" data-day="${dayIndex}">Spend less</button>`,
  );
  chips.push(
    `<button class="ai-chip" data-day-action="more-food" data-day="${dayIndex}">More local</button>`,
  );
  chips.push(
    `<button class="ai-chip" data-day-action="change" data-day="${dayIndex}">Swap this day</button>`,
  );

  root.innerHTML = `
    <section class="today-hero">
      ${img(hero, "today-hero-img")}
      <div class="today-hero-shade"></div>
      <div class="today-top">
        <span class="brand-mark">Armenia<em>AI</em></span>
        <button class="glass-icon" data-open-concierge aria-label="Ask Armenia AI">${ICON.spark}</button>
      </div>
      <div class="today-head">
        <p class="eyebrow on-dark">Day ${dayIndex + 1} of ${state.plan.length}${dayDate(dayIndex) ? ` · ${dayDate(dayIndex)}` : ""}${phase !== "live" && phase !== "planned" ? ` · ${phase}` : ""}</p>
        <h1 class="display">${escapeHtml(cleanTitle(day.title))}</h1>
        <p class="today-region">${escapeHtml(day.region)} · ${daySummary(day)}</p>
      </div>
      ${
        next
          ? `
      <button class="next-card detail-button" data-id="${next.entity.id}">
        <span class="next-label">${isCurrent ? "Next stop" : "First stop"}</span>
        <span class="next-name">${escapeHtml(next.entity.name)}</span>
        <span class="next-meta">Leave ${fmtTime(p.startMinutes)} · ${fmtDur(next.leg)} from ${next.from} · arrive ${fmtTime(next.arrive)}</span>
        <span class="next-go">${ICON.chevron}</span>
      </button>`
          : ""
      }
    </section>

    <section class="today-panel">
      <div class="panel-head">
        <h2>Today's route</h2>
        <button class="text-link" data-screen-target="mapScreen">Open map ${ICON.chevron}</button>
      </div>
      <ol class="route-rail">
        <li class="rail-node is-origin"><span class="rail-dot"></span><div><strong>${escapeHtml(p.origin.name)}</strong><small>Depart ${fmtTime(p.startMinutes)}</small></div></li>
        ${p.stops
          .map(
            (s, i) => `
          <li class="rail-leg"><span>${fmtDur(s.leg)}</span></li>
          <li class="rail-node ${i === 0 && isCurrent ? "is-next" : ""}">
            <span class="rail-dot">${i + 1}</span>
            <button class="rail-body detail-button" data-id="${s.entity.id}">
              <strong>${escapeHtml(s.entity.name)}</strong>
              <small>${fmtTime(s.arrive)}${s.duration ? ` – ${fmtTime(s.depart)}` : " · check-in"}${i === 0 && isCurrent ? " · next" : ""}</small>
            </button>
          </li>`,
          )
          .join("")}
        ${p.returnLeg ? `<li class="rail-leg"><span>${fmtDur(p.returnLeg)}</span></li><li class="rail-node is-origin"><span class="rail-dot"></span><div><strong>Back in Yerevan</strong><small>around ${fmtTime(p.endMinutes)}</small></div></li>` : ""}
      </ol>

      ${
        pending.length
          ? `<div class="attention-list">${pending
              .map(
                (e) => `
        <button class="attention-row detail-button" data-id="${e.id}">
          <span class="attention-icon">${ICON.car}</span>
          <span><strong>${e.category === "hotels" ? "Stay not booked" : "Transport not booked"}</strong><small>${escapeHtml(e.name)} · ${day.transportNote}</small></span>
          ${statusChip(bookingStatus(e, day))}
        </button>`,
              )
              .join("")}</div>`
          : ""
      }

      <div class="ai-strip">
        <span class="ai-label">${ICON.spark} Adjust today</span>
        <div class="chip-scroll">${chips.slice(0, 4).join("")}</div>
      </div>
    </section>

    <section class="explore">
      <div class="panel-head light">
        <h2>Around your route</h2>
      </div>
      <div class="seg-scroll" role="tablist">
        ${[
          ["route", "Best fits"],
          ["restaurants-cafes", "Food"],
          ["attractions", "Sights"],
          ["hotels", "Stays"],
        ]
          .map(
            ([k, l]) =>
              `<button class="seg-chip ${state.exploreFilter === k ? "active" : ""}" data-explore="${k}">${l}</button>`,
          )
          .join("")}
      </div>
      <div class="explore-row">${exploreCards(dayIndex)}</div>
    </section>
  `;
}
function exploreCards(dayIndex) {
  const day = state.plan[dayIndex];
  const filter = state.exploreFilter;
  const items = armeniaEntities
    .filter((e) => isGeo(e))
    .filter((e) => (filter === "route" ? !inPlan(e.id) : e.category === filter))
    .map((e) => {
      const ins = insertionFor(e, day);
      return { e, extra: ins?.extra ?? 99 };
    })
    .sort((a, b) => a.extra - b.extra)
    .slice(0, 8);
  return items
    .map(({ e, extra }) => {
      const planned = state.plan.findIndex((d) => d.stops.includes(e.id));
      const context = planned >= 0 ? `In Day ${planned + 1}` : `+${extra} min detour`;
      return `
      <button class="explore-card detail-button" data-id="${e.id}">
        ${img(e)}
        <span class="explore-copy">
          <small>${context}</small>
          <strong>${escapeHtml(e.name)}</strong>
          <span>${[ratingText(e), e.estimatedPrice].filter(Boolean).join(" · ")}</span>
        </span>
      </button>`;
    })
    .join("");
}

/* ==========================================================================
   PLANNER
   ========================================================================== */
function renderPlanner() {
  const root = $("#plannerRoot");
  if (!root) return;
  if (state.plannerView === "building") {
    root.innerHTML = `
      <div class="building">
        <svg viewBox="0 0 200 120" class="building-route" aria-hidden="true"><path d="M10 100 C50 20 90 110 130 50 S180 30 190 14"/></svg>
        <p class="eyebrow">Building your trip</p>
        <h2 class="display-sm">Balancing driving time, food stops and your must-sees</h2>
      </div>`;
    return;
  }
  if (state.plannerView === "result" && state.plan.length) return renderPlannerResult(root);

  const p = state.planner;
  const seg = (field, options) =>
    `<div class="segmented">${options.map(([v, l]) => `<button class="${String(p[field]) === String(v) ? "active" : ""}" data-plan-field="${field}" data-plan-value="${v}">${l}</button>`).join("")}</div>`;
  const interests = [
    ["history", "History"],
    ["nature", "Nature"],
    ["food", "Food"],
    ["wine", "Wine"],
    ["hiking", "Hiking"],
    ["nightlife", "Nightlife"],
  ];
  const anchors = [
    ["garni-temple", "Garni"],
    ["geghard-monastery", "Geghard"],
    ["sevanavank-lake-sevan", "Sevan"],
    ["dilijan-national-park", "Dilijan"],
    ["khor-virap", "Khor Virap"],
    ["noravank", "Noravank"],
    ["tatev-monastery", "Tatev"],
  ];
  root.innerHTML = `
    <header class="screen-head">
      <p class="eyebrow">Planner</p>
      <h1 class="display-sm">Where should Armenia take you?</h1>
      <p class="lede">A few choices. AI shapes the days, the route and what needs booking.</p>
    </header>
    <div class="plan-form">
      <div class="field">
        <span class="field-label">When</span>
        <div class="field-row">
          <input type="date" class="date-input ${p.startDate ? "" : "is-empty"}" data-plan-date value="${p.startDate || ""}" aria-label="Start date" />
          <div class="stepper" aria-label="Trip length">
            <button data-plan-days="-1" aria-label="Fewer days">−</button>
            <span><strong>${p.days}</strong> day${p.days > 1 ? "s" : ""}</span>
            <button data-plan-days="1" aria-label="More days">+</button>
          </div>
        </div>
        ${p.startDate ? "" : `<small class="date-hint">Pick a start date — or leave it flexible</small>`}
      </div>
      <div class="field"><span class="field-label">Who's going</span>${seg("group", [
        ["solo", "Solo"],
        ["couple", "Couple"],
        ["friends", "Friends"],
        ["family", "Family"],
      ])}</div>
      <div class="field"><span class="field-label">Budget</span>${seg("budget", [
        ["budget", "Smart value"],
        ["mid", "Comfortable"],
        ["premium", "Premium"],
      ])}</div>
      <div class="field">
        <span class="field-label">Interests</span>
        <div class="tag-picker">${interests.map(([v, l]) => `<button class="pick ${p.interests.includes(v) ? "active" : ""}" data-plan-interest="${v}">${l}</button>`).join("")}</div>
      </div>
      <button class="more-toggle" data-plan-more aria-expanded="${state.plannerMore}">${state.plannerMore ? "Fewer options" : "Transport, pace & must-sees"} ${ICON.chevron}</button>
      ${
        state.plannerMore
          ? `
      <div class="field"><span class="field-label">Getting around</span>${seg("transport", [
        ["no-car", "No car"],
        ["car", "Own or rental car"],
      ])}</div>
      <div class="field"><span class="field-label">Pace</span>${seg("pace", [
        ["relaxed", "Relaxed"],
        ["balanced", "Balanced"],
        ["intensive", "Full days"],
      ])}</div>
      <div class="field">
        <span class="field-label">Must-sees</span>
        <div class="tag-picker">${anchors.map(([v, l]) => `<button class="pick ${p.anchors.includes(v) ? "active" : ""}" data-plan-anchor="${v}">${l}</button>`).join("")}</div>
      </div>`
          : ""
      }
    </div>
    <div class="sticky-cta">
      <button class="btn-primary block" data-plan-build>Build my trip</button>
    </div>`;
}
function renderPlannerResult(root) {
  const inputs = currentInputs();
  const total = state.plan.reduce((sum, d) => sum + (d.estimatedCost || 0), 0);
  const drive = state.plan.reduce((sum, d) => sum + dayPlan(d).driveMinutes, 0);
  root.innerHTML = `
    <header class="screen-head">
      <div class="head-row">
        <p class="eyebrow">Your itinerary</p>
        <button class="text-link" data-plan-edit>Edit choices</button>
      </div>
      <h1 class="display-sm">${state.plan.length} days across Armenia</h1>
      <div class="stat-row">
        <span><strong>$${total}</strong> est. spend</span>
        <span><strong>${fmtDur(drive)}</strong> on the road</span>
        <span><strong>${inputs.transport === "car" ? "Own car" : "Drivers"}</strong> transport</span>
      </div>
    </header>
    <div class="modifier-row">
      <span class="ai-label dark">${ICON.spark} Refine</span>
      <div class="chip-scroll">
        <button class="ai-chip light" data-trip-mod="slower">Make it slower</button>
        <button class="ai-chip light" data-trip-mod="cheaper">Spend less</button>
        <button class="ai-chip light" data-trip-mod="more-nature">More nature</button>
        <button class="ai-chip light" data-trip-mod="less-driving">Less driving</button>
      </div>
    </div>
    <div class="chapters">${state.plan.map((day, i) => chapterTemplate(day, i, true)).join("")}</div>
    <div class="sticky-cta">
      <button class="btn-primary block" data-screen-target="homeScreen">Start trip in Today</button>
    </div>`;
}
function chapterTemplate(day, index, expanded) {
  const p = dayPlan(day);
  const open = expanded || state.expandedDays.has(index);
  const lead = p.stops[0]?.entity || getEntityById("cascade-complex");
  const needs = p.services.filter(
    (e) => ["needs", "not"].includes(bookingStatus(e, day)) && e.category !== "esim",
  );
  const isToday = index === currentDayIndex();
  return `
    <article class="chapter ${open ? "open" : ""} ${isToday ? "is-today" : ""}">
      <div class="chapter-rail"><span class="chapter-dot">${index + 1}</span></div>
      <div class="chapter-body">
        <button class="chapter-head" data-toggle-day="${index}" aria-expanded="${open}">
          ${img(lead, "chapter-thumb")}
          <span class="chapter-title">
            <small>Day ${index + 1}${dayDate(index) ? ` · ${dayDate(index)}` : ""}${isToday ? " · Today" : ""}</small>
            <strong>${escapeHtml(cleanTitle(day.title))}</strong>
            <span>${daySummary(day)} · $${day.estimatedCost}</span>
          </span>
        </button>
        ${needs.length ? `<div class="chapter-flags">${needs.map((e) => `<button class="flag detail-button" data-id="${e.id}">${ICON.alert}${e.category === "hotels" ? "Stay" : "Transport"} · ${STATUS_LABEL[bookingStatus(e, day)]}</button>`).join("")}</div>` : ""}
        ${
          open
            ? `
        <ol class="stop-list">
          ${p.stops
            .map(
              (s) => `
            <li>
              <span class="stop-leg">${fmtDur(s.leg)}</span>
              <button class="stop-row detail-button" data-id="${s.entity.id}">
                <span class="stop-time">${fmtTime(s.arrive)}</span>
                <span class="stop-name">${escapeHtml(s.entity.name)}<small>${s.duration ? fmtDur(s.duration) : "Overnight"} · ${categoryLabels[s.entity.category]}</small></span>
              </button>
            </li>`,
            )
            .join("")}
        </ol>
        <div class="chapter-foot">
          <span>${ICON.car} ${escapeHtml(day.transportNote)}</span>
          <button class="text-link" data-map-day="${index}">View on map ${ICON.chevron}</button>
        </div>`
            : ""
        }
      </div>
    </article>`;
}
function applyTripModifier(mod) {
  if (mod === "slower") {
    state.planner.pace = "relaxed";
    buildPlan(true);
    return refreshGeneratedPlan("Slower pace applied");
  }
  if (mod === "cheaper") {
    state.plan.forEach((_, i) => adjustDay(i, "cheaper", true));
    return refreshGeneratedPlan("Lower-spend version applied");
  }
  if (mod === "more-nature") {
    const target = state.plan.findIndex((d, i) => i > 0 && d.driveLevel === "none");
    adjustDay(target > 0 ? target : state.plan.length - 1, "more-nature", true);
    return refreshGeneratedPlan("More nature added");
  }
  if (mod === "less-driving") {
    let worst = 0;
    state.plan.forEach((d, i) => {
      if (dayPlan(d).driveMinutes > dayPlan(state.plan[worst]).driveMinutes) worst = i;
    });
    adjustDay(worst, "less-driving", true);
    return refreshGeneratedPlan(`Less driving on Day ${worst + 1}`);
  }
}

/* ==========================================================================
   MY TRIP
   ========================================================================== */
function renderMyTrip() {
  const root = $("#tripRoot");
  if (!root) return;
  if (!state.plan.length) {
    root.innerHTML = `<div class="empty"><h2 class="display-sm">No trip yet</h2><p>Build one in the Planner.</p><button class="btn-primary" data-screen-target="plannerScreen">Plan a trip</button></div>`;
    return;
  }
  const d = currentDayIndex();
  const today = state.plan[d];
  const tp = dayPlan(today);
  const next = tp.stops[0];
  const total = state.plan.reduce((sum, day) => sum + (day.estimatedCost || 0), 0);
  const issues = tripIssues();
  const bookings = [
    ...new Map(
      state.plan.flatMap((day) => dayPlan(day).services.map((e) => [e.id, { e, day }])),
    ).values(),
  ];
  const bookedCount = bookings.filter(({ e, day }) => bookingStatus(e, day) === "booked").length;
  const saved = state.saved.map(getEntityById).filter(Boolean);
  const phase = tripPhase();

  root.innerHTML = `
    <header class="trip-head">
      <p class="eyebrow">My Trip · ${tripDateRange()}</p>
      <h1 class="display-sm">Day ${d + 1} of ${state.plan.length}</h1>
      <p class="lede">${phase === "live" || phase === "planned" ? `${escapeHtml(cleanTitle(today.title))}${next ? ` · next ${escapeHtml(shortName(next.entity))} at ${fmtTime(next.arrive)}` : ""}` : phase}</p>
      ${tripRouteSvg()}
      <div class="stat-row">
        <span><strong>$${total}</strong> est. spend</span>
        <span><strong>${bookedCount}/${bookings.length}</strong> booked</span>
        <span><strong>${issues.length}</strong> to resolve</span>
      </div>
    </header>

    ${todayTimelineTemplate(tp)}

    ${
      issues.length
        ? `
    <section class="block">
      <h2 class="block-title">${ICON.spark} Needs attention</h2>
      <div class="issue-list">
        ${issues
          .slice(0, 5)
          .map(
            (issue, i) => `
          <div class="issue">
            <span class="issue-text">${escapeHtml(issue.text)}</span>
            <button class="text-link" data-issue="${i}">${issue.cta}</button>
          </div>`,
          )
          .join("")}
      </div>
    </section>`
        : ""
    }

    <section class="block">
      <h2 class="block-title">Day by day</h2>
      <div class="chapters">${state.plan.map((day, i) => chapterTemplate(day, i, false)).join("")}</div>
    </section>

    <section class="block">
      <h2 class="block-title">Bookings & transport</h2>
      <div class="booking-list">
        ${bookings
          .map(({ e, day }) => {
            const status = bookingStatus(e, day);
            return `
          <div class="booking">
            <button class="booking-main detail-button" data-id="${e.id}">
              <strong>${escapeHtml(e.name)}</strong>
              <small>${dealContext(e)}</small>
            </button>
            <button class="status-toggle" data-toggle-booked="${e.id}" aria-label="Toggle booked">${statusChip(status)}</button>
          </div>`;
          })
          .join("")}
      </div>
    </section>

    <section class="block">
      <h2 class="block-title">Saved places <span class="count">${saved.length}</span></h2>
      ${
        saved.length
          ? `<div class="saved-row">${saved
              .map(
                (e) => `
        <div class="saved-item">
          <button class="detail-button" data-id="${e.id}">${img(e)}<span>${escapeHtml(e.name)}</span></button>
          <button class="saved-remove" data-unsave="${e.id}" aria-label="Remove ${escapeHtml(e.name)}">${ICON.close}</button>
        </div>`,
              )
              .join("")}</div>`
          : `<p class="muted">Bookmark places from the map or details to keep them here.</p>`
      }
    </section>

    <div class="trip-foot"><button class="text-link muted" data-reset-trip>Start over with a fresh trip</button></div>
  `;
}
// "My plan": today by the hour, with an estimated walk or taxi between stops.
function todayTimelineTemplate(tp) {
  const stops = tp.stops;
  if (!stops.length) return "";
  const rows = stops
    .map((s, i) => {
      const nxt = stops[i + 1];
      let move = "";
      if (nxt) {
        const km = haversine(coords(s.entity), coords(nxt.entity));
        move =
          km < 1.5
            ? `<p class="tl-move">${ico("walk")} ${ht(`~${Math.max(3, Math.round((km / 4.5) * 60))} min walk`, `~${Math.max(3, Math.round((km / 4.5) * 60))} мин пешком`)}</p>`
            : `<p class="tl-move">${ico("taxi")} ${ht(`~${nxt.leg} min by car`, `~${nxt.leg} мин на машине`)} <a class="text-link" href="https://go.yandex/" target="_blank" rel="noreferrer">${ht("Taxi", "Такси")} ↗</a></p>`;
      }
      return `<li class="tl-row"><div class="tl-time"><b>${fmtTime(s.arrive)}</b><span class="tl-dot"></span>${nxt ? '<span class="tl-line"></span>' : ""}</div><div class="tl-body"><button class="tl-card detail-button" data-id="${s.entity.id}"><img src="${entityImage(s.entity)}" ${imageFallbackAttr(s.entity)} alt="" width="120" height="120" loading="lazy"><span><strong>${escapeHtml(shortName(s.entity))}</strong><small>${ht(`~${s.duration} min there`, `~${s.duration} мин на месте`)}</small></span></button>${move}</div></li>`;
    })
    .join("");
  return `<section class="block tl"><h2 class="block-title">${ht("Today by the hour", "Сегодня по часам")}</h2><ol class="at-list">${rows}</ol><p class="mock-note">${ht("Times are estimates by distance", "Время примерное, по расстоянию")}</p></section>`;
}
function tripRouteSvg() {
  const points = state.plan.map((day) => dayPlan(day).stops.map((s) => coords(s.entity)));
  const all = [BASE, ...points.flat()];
  const lats = all.map((c) => c.lat);
  const lngs = all.map((c) => c.lng);
  const minLat = Math.min(...lats),
    maxLat = Math.max(...lats),
    minLng = Math.min(...lngs),
    maxLng = Math.max(...lngs);
  const w = 320,
    h = 120,
    pad = 14;
  const sx = (lng) => pad + ((lng - minLng) / Math.max(0.05, maxLng - minLng)) * (w - pad * 2);
  const sy = (lat) => h - pad - ((lat - minLat) / Math.max(0.05, maxLat - minLat)) * (h - pad * 2);
  const today = currentDayIndex();
  const paths = points
    .map((pts, i) => {
      const line = [BASE, ...pts]
        .map((c) => `${sx(c.lng).toFixed(1)},${sy(c.lat).toFixed(1)}`)
        .join(" ");
      return `<polyline points="${line}" class="${i === today ? "is-today" : ""}" />`;
    })
    .join("");
  const dots = points
    .flat()
    .map((c) => `<circle cx="${sx(c.lng).toFixed(1)}" cy="${sy(c.lat).toFixed(1)}" r="3" />`)
    .join("");
  void paths;
  void dots;
  const days = state.plan
    .map((day, i) => {
      const p = dayPlan(day);
      return `<li class="${i === today ? "is-today" : ""}"><span>${i + 1}</span><strong>${escapeHtml(day.title || p.stops[0]?.entity.cityRegion || "Day " + (i + 1))}</strong><small>${p.stops.length} stops</small></li>`;
    })
    .join("");
  return `<button class="trip-route trip-days" data-screen-target="mapScreen" data-map-whole aria-label="Open whole trip on map">
    <ol>${days}</ol>
    <span>Whole route on map ${ICON.chevron}</span>
  </button>`;
}

/* ==========================================================================
   DEALS
   ========================================================================== */
function renderDeals() {
  const root = $("#dealsRoot");
  if (!root) return;
  const pool = armeniaEntities.filter(
    (e) =>
      e.sponsored || e.dealPrice || ["tours", "car-rentals", "esim", "hotels"].includes(e.category),
  );
  const forTrip = pool.filter((e) => inPlan(e.id));
  const others = pool.filter((e) => !inPlan(e.id));
  const card = (e) => {
    const action = inPlan(e.id)
      ? dealAction(e)
      : isGeo(e) || e.category === "esim"
        ? dealAction(e)
        : "Add to trip";
    const actionAttr = action === "Add to trip" ? `data-add-trip="${e.id}"` : `data-book="${e.id}"`;
    return `
      <article class="deal">
        <button class="deal-media detail-button" data-id="${e.id}">${img(e)}</button>
        <div class="deal-body">
          <p class="deal-context">${dealContext(e)}</p>
          <button class="deal-name detail-button" data-id="${e.id}">${escapeHtml(e.name)}</button>
          <p class="deal-meta">${[categoryLabels[e.category], e.dealPrice || `Est. ${priceText(e)}`, e.sponsored ? "Sponsored" : ""].filter(Boolean).join(" · ")}</p>
          <button class="btn-secondary sm" ${actionAttr}>${action}</button>
        </div>
      </article>`;
  };
  root.innerHTML = `
    <header class="screen-head">
      <p class="eyebrow">Deals</p>
      <h1 class="display-sm">What your trip still needs</h1>
      <p class="lede">Stays, drivers and connectivity matched to your days.</p>
    </header>
    ${forTrip.length ? `<section class="block"><h2 class="block-title">For your itinerary</h2><div class="deal-list">${forTrip.map(card).join("")}</div></section>` : ""}
    <section class="block"><h2 class="block-title">Also useful</h2><div class="deal-list">${others.map(card).join("")}</div></section>`;
}

/* ==========================================================================
   MAP
   ========================================================================== */
let leafletMap = null;
let mapLayer = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (loadLeaflet.promise) return loadLeaflet.promise;
  loadLeaflet.promise = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/vendor/leaflet/leaflet.css";
    document.head.appendChild(css);
    const script = document.createElement("script");
    script.src = "/vendor/leaflet/leaflet.js";
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      loadLeaflet.promise = null;
      reject(new Error("Map unavailable"));
    };
    document.head.appendChild(script);
  });
  return loadLeaflet.promise;
}
function mapDayIndex() {
  return state.mapDay ?? currentDayIndex();
}
async function ensureMap() {
  const el = $("#mapCanvas");
  if (!el) return;
  try {
    await loadLeaflet();
  } catch {
    el.innerHTML = `<div class="map-error">Map couldn't load. <button class="btn-secondary" data-map-retry>Try again</button></div>`;
    return;
  }
  if (!leafletMap) {
    el.innerHTML = "";
    leafletMap = L.map(el, { zoomControl: false, attributionControl: true }).setView(
      [BASE.lat, BASE.lng],
      10,
    );
    watchTiles(
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: "&copy; OpenStreetMap contributors",
      }),
    ).addTo(leafletMap);
    mapLayer = L.layerGroup().addTo(leafletMap);
    leafletMap.on("click", () => {
      if (state.selectedStop || state.preview) {
        state.selectedStop = null;
        state.preview = null;
        renderMap();
      }
    });
  }
  setTimeout(() => leafletMap.invalidateSize(), 60);
  drawMap(true);
}
function sheetPadding() {
  const sheet = $("#mapSheet");
  const visible = sheet ? sheet.getBoundingClientRect() : null;
  const host = $("#mapScreen")?.getBoundingClientRect();
  if (!visible || !host) return 220;
  return Math.max(120, host.bottom - visible.top) + 16;
}
function divIcon(html, size, cls = "") {
  return L.divIcon({
    html,
    className: `mk ${cls}`,
    iconSize: size,
    iconAnchor: [size[0] / 2, size[1] / 2],
  });
}
function drawMap(fit) {
  if (!leafletMap || !mapLayer) return;
  mapLayer.clearLayers();
  const dIndex = mapDayIndex();
  const wine =
    getComputedStyle(document.documentElement).getPropertyValue("--wine").trim() || "#6e1b2d";
  const apricot =
    getComputedStyle(document.documentElement).getPropertyValue("--apricot").trim() || "#e39a5b";
  const boundsPts = [[BASE.lat, BASE.lng]];
  const routeIds = new Set();

  const drawDay = (day, i, emphasis) => {
    const p = dayPlan(day);
    const pts = [p.origin, ...p.stops.map((s) => coords(s.entity))];
    if (p.returnLeg) pts.push(BASE);
    const road = roadRoute(day);
    const geometry = road?.geometry || pts.map((c) => [c.lat, c.lng]);
    boundsPts.push(...geometry);
    L.polyline(geometry, {
      color: wine,
      weight: emphasis ? 4 : 3,
      opacity: emphasis ? 0.9 : 0.35,
      dashArray: road ? undefined : "5 8",
      lineCap: "round",
      lineJoin: "round",
    }).addTo(mapLayer);
    p.stops.forEach((s, n) => {
      routeIds.add(s.entity.id);
      const c = coords(s.entity);
      boundsPts.push([c.lat, c.lng]);
      const selected = state.selectedStop === s.entity.id;
      const isNext = emphasis && n === 0 && !state.mapWhole;
      const label = state.mapWhole ? `${i + 1}` : `${n + 1}`;
      const marker = L.marker([c.lat, c.lng], {
        icon: divIcon(
          `<span class="pin-stop ${isNext ? "is-next" : ""} ${selected ? "is-selected" : ""} ${emphasis ? "" : "is-dim"}">${label}</span>`,
          [32, 32],
        ),
        zIndexOffset: selected ? 1000 : isNext ? 500 : 100,
      }).addTo(mapLayer);
      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        selectStop(s.entity.id, i);
      });
      if ((emphasis && !state.mapWhole && n > 0) || (emphasis && !state.mapWhole && n === 0)) {
        const from = n === 0 ? BASE : coords(p.stops[n - 1].entity);
        if (s.leg >= 10) {
          L.marker([(from.lat + c.lat) / 2, (from.lng + c.lng) / 2], {
            icon: divIcon(`<span class="leg-tag">${fmtDur(s.leg)}</span>`, [64, 22], "leg"),
            interactive: false,
          }).addTo(mapLayer);
        }
      }
    });
  };

  if (state.mapWhole) state.plan.forEach((day, i) => drawDay(day, i, true));
  else drawDay(state.plan[dIndex], dIndex, true);

  // saved bookmarks (not already on route)
  state.saved
    .map(getEntityById)
    .filter((e) => isGeo(e) && !routeIds.has(e.id))
    .forEach((e) => {
      const c = coords(e);
      L.marker([c.lat, c.lng], {
        icon: divIcon(`<span class="pin-saved">${ICON.bookmark}</span>`, [22, 22]),
      })
        .addTo(mapLayer)
        .on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          openEntityDetail(e.id);
        });
    });

  // AI suggestions as subtle outlined dots
  if (!state.mapWhole) {
    routeSuggestions(dIndex).forEach((s, idx) => {
      if (s.kind !== "add") return;
      const e = getEntityById(s.id);
      const c = coords(e);
      L.marker([c.lat, c.lng], {
        icon: divIcon(
          `<span class="pin-suggest ${state.preview?.id === s.id ? "is-active" : ""}"></span>`,
          [18, 18],
        ),
      })
        .addTo(mapLayer)
        .on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          startPreview(dIndex, idx);
        });
    });
  }

  // preview route
  if (state.preview) {
    const day = state.plan[state.preview.day];
    const pp = dayPlan(day, previewIds(day, state.preview));
    const pts = [pp.origin, ...pp.stops.map((s) => coords(s.entity))];
    if (pp.returnLeg) pts.push(BASE);
    const previewRoad = roadRoute(day, previewIds(day, state.preview));
    L.polyline(previewRoad?.geometry || pts.map((c) => [c.lat, c.lng]), {
      color: apricot,
      weight: 4,
      opacity: 0.95,
      dashArray: "6 8",
    }).addTo(mapLayer);
  }

  // Planned origin; never implies that geolocation has been obtained.
  const origin = dayOrigin(state.plan[dIndex]);
  L.marker([origin.lat, origin.lng], {
    icon: divIcon(`<span class="pin-you"><i></i></span>`, [22, 22]),
    interactive: false,
    title: "Planned starting point",
    zIndexOffset: 2000,
  }).addTo(mapLayer);

  // Real device position, only after the traveler tapped "Show my location".
  if (state.userLocation) {
    const { lat, lng, accuracy } = state.userLocation;
    if (accuracy > 60)
      L.circle([lat, lng], {
        radius: Math.min(accuracy, 2000),
        color: "#2f6fd6",
        weight: 1,
        opacity: 0.35,
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(mapLayer);
    L.marker([lat, lng], {
      icon: divIcon(`<span class="pin-you is-live"><i></i></span>`, [24, 24]),
      interactive: false,
      title: "You are here",
      zIndexOffset: 3000,
    }).addTo(mapLayer);
  }

  if (fit && boundsPts.length > 1) {
    leafletMap.fitBounds(boundsPts, {
      paddingTopLeft: [28, 96],
      paddingBottomRight: [28, sheetPadding()],
      maxZoom: 15,
      animate: true,
    });
  }
}
// Armenia's bounding box; outside it the trip map stays on the route instead of panning away.
const ARMENIA_BOUNDS = { south: 38.8, north: 41.35, west: 43.4, east: 46.7 };
async function locateTraveler() {
  const button = $("[data-map-locate]");
  button?.classList.add("is-busy");
  try {
    const here = await getDeviceLocation();
    state.userLocation = here;
    drawMap(false);
    const inArmenia =
      here.lat > ARMENIA_BOUNDS.south &&
      here.lat < ARMENIA_BOUNDS.north &&
      here.lng > ARMENIA_BOUNDS.west &&
      here.lng < ARMENIA_BOUNDS.east;
    if (inArmenia && leafletMap)
      leafletMap.setView([here.lat, here.lng], Math.max(leafletMap.getZoom(), 13), {
        animate: true,
      });
    else showToast("You're outside Armenia — showing your trip route");
  } catch (error) {
    showToast(
      error.code === "denied"
        ? "Location is off. Allow it in Settings to see yourself on the map"
        : "Couldn't find your location. Try again outside",
    );
  } finally {
    $("[data-map-locate]")?.classList.remove("is-busy");
  }
}
function selectStop(id, dayIndex) {
  state.selectedStop = id;
  state.preview = null;
  state.adjustOpen = false;
  state.mapDay = dayIndex;
  if (state.sheet === "peek") setSheet("half");
  renderMap();
  const c = coords(getEntityById(id));
  // Centre the pin in the map area left visible above the sheet and the top controls.
  if (leafletMap && c) {
    const shift = (sheetPadding() - 96) / 2;
    const target = leafletMap.unproject(leafletMap.project([c.lat, c.lng]).add([0, shift]));
    leafletMap.panTo(target, { animate: true });
  }
  // The selected stop card renders at the top of the sheet. scrollIntoView would also
  // scroll the map screen itself and push the map out of view on phones.
  $("#mapSheetBody")?.scrollTo({ top: 0, behavior: "smooth" });
}
function startPreview(dayIndex, index) {
  const s = routeSuggestions(dayIndex)[index];
  if (!s) return;
  state.mapWhole = false;
  state.mapDay = dayIndex;
  state.preview = s;
  state.selectedStop = null;
  setSheet("half");
  renderMap(true);
  const day = state.plan[dayIndex];
  const ids = previewIds(day, s);
  requestRoadRoute(day, ids);
}
function applyPreview() {
  const s = state.preview;
  if (!s) return;
  const day = state.plan[s.day];
  if (s.kind === "add") {
    day.stops = previewIds(day, s);
  } else if (s.kind === "move") {
    day.stops = day.stops.filter((id) => id !== s.id);
    const next = state.plan[s.day + 1];
    if (next) next.stops = [s.id, ...next.stops];
    if (next) next.estimatedCost = estimateDailyCost(next, currentInputs());
  }
  day.estimatedCost = estimateDailyCost(day, currentInputs());
  state.preview = null;
  refreshGeneratedPlan("Itinerary updated");
}
function moveStop(id, delta) {
  const day = state.plan[mapDayIndex()];
  const p = dayPlan(day);
  const geoIds = p.stops.map((s) => s.entity.id);
  const i = geoIds.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= geoIds.length) return;
  [geoIds[i], geoIds[j]] = [geoIds[j], geoIds[i]];
  day.stops = [...geoIds, ...p.logistics.map((e) => e.id)];
  refreshGeneratedPlan("Stop order changed");
}
function removeStop(id) {
  const day = state.plan[mapDayIndex()];
  day.stops = day.stops.filter((x) => x !== id);
  day.estimatedCost = estimateDailyCost(day, currentInputs());
  state.selectedStop = null;
  refreshGeneratedPlan("Stop removed");
}

function renderMap(fit = false) {
  const head = $("#mapTop");
  const body = $("#mapSheetBody");
  if (!head || !body || !state.plan.length) return;
  const dIndex = mapDayIndex();
  const day = state.plan[dIndex];
  const p = dayPlan(day);
  const isToday = dIndex === currentDayIndex();

  head.innerHTML = `
    <div class="map-seg">
      <button class="${!state.mapWhole ? "active" : ""}" data-map-mode="day">${isToday ? "Today" : `Day ${dIndex + 1}`}</button>
      <button class="${state.mapWhole ? "active" : ""}" data-map-mode="whole">Whole trip</button>
    </div>
    <div class="map-actions">
      <button class="glass-icon light" data-map-locate aria-label="Show my location">${ICON.locate}</button>
      <button class="glass-icon light" data-map-fit aria-label="Fit route">${ICON.nav}</button>
    </div>`;

  if (state.mapWhole) {
    const totalDrive = state.plan.reduce((s, d) => s + dayPlan(d).driveMinutes, 0);
    const totalStops = state.plan.reduce((s, d) => s + dayPlan(d).stops.length, 0);
    body.innerHTML = `
      <div class="sheet-title">
        <div><p class="eyebrow on-dark">Whole trip · ${tripDateRange()}</p><h2>${state.plan.length} days · ${totalStops} stops</h2><p class="sheet-sub">${fmtDur(totalDrive)} on the road</p></div>
      </div>
      <div class="sheet-days">${state.plan
        .map(
          (d, i) => `
        <button class="sheet-day" data-map-day="${i}">
          <span class="sheet-day-num">${i + 1}</span>
          <span><strong>${escapeHtml(cleanTitle(d.title))}</strong><small>${daySummary(d)}${dayDate(i) ? ` · ${dayDate(i)}` : ""}</small></span>
          ${ICON.chevron}
        </button>`,
        )
        .join("")}</div>`;
  } else {
    const suggestions = routeSuggestions(dIndex);
    const sel = state.selectedStop && p.stops.find((s) => s.entity.id === state.selectedStop);
    body.innerHTML = `
      <div class="sheet-title">
        <div>
          <p class="eyebrow on-dark">${isToday ? "Today" : `Day ${dIndex + 1}`}${dayDate(dIndex) ? ` · ${dayDate(dIndex)}` : ""}</p>
          <h2>${escapeHtml(cleanTitle(day.title))}</h2>
          <p class="sheet-sub">${daySummary(day)}</p>
        </div>
      </div>
      <div class="route-ribbon">
        <span class="ribbon-now">Now</span>
        ${p.stops.map((s, i) => `<span class="ribbon-arrow">→</span><button class="ribbon-stop ${state.selectedStop === s.entity.id ? "active" : ""} ${i === 0 ? "is-next" : ""}" data-stop="${s.entity.id}" data-stop-day="${dIndex}">${escapeHtml(stopRole(s.entity))}</button>`).join("")}
      </div>
      ${state.preview ? previewTemplate(day, p) : sel ? selectedTemplate(sel, p, day) : ""}
      <ol class="sheet-timeline">
        ${p.stops
          .map(
            (s, i) => `
          <li class="${state.selectedStop === s.entity.id ? "active" : ""}" data-stop-focus="${s.entity.id}">
            ${`<span class="tl-leg">${fmtDur(s.leg)} from ${escapeHtml(s.from)}</span>`}
            <button class="tl-row" data-stop="${s.entity.id}" data-stop-day="${dIndex}">
              <span class="tl-num ${i === 0 ? "is-next" : ""}">${i + 1}</span>
              <span class="tl-copy"><strong>${escapeHtml(s.entity.name)}</strong><small>${fmtTime(s.arrive)}${s.duration ? ` · ${fmtDur(s.duration)}` : " · overnight"}</small></span>
            </button>
          </li>`,
          )
          .join("")}
      </ol>
      ${
        suggestions.length && !state.preview
          ? `
      <div class="sheet-ai">
        <p class="ai-label">${ICON.spark} Along your route</p>
        ${suggestions
          .map(
            (s, i) => `
          <button class="suggest-row ${s.kind === "move" ? "is-alert" : ""}" data-suggest="${i}" data-suggest-day="${dIndex}">
            <span><strong>${escapeHtml(s.title)}</strong><small>${escapeHtml(s.sub)}</small></span>
            <span class="suggest-badge">${s.badge}</span>
          </button>`,
          )
          .join("")}
      </div>`
          : ""
      }`;
  }
  drawMap(fit);
}
function selectedTemplate(s, p, day) {
  const e = s.entity;
  const status = bookingStatus(e, day);
  return `
    <div class="sel-card">
      <button class="sel-media detail-button" data-id="${e.id}">${img(e)}</button>
      <div class="sel-body">
        <p class="eyebrow on-dark">Stop ${s.index + 1} · ${categoryLabels[e.category]}</p>
        <h3>${escapeHtml(e.name)}</h3>
        <dl class="sel-facts">
          <div><dt>Arrive</dt><dd>${fmtTime(s.arrive)}</dd></div>
          <div><dt>Visit</dt><dd>${s.duration ? fmtDur(s.duration) : "Overnight"}</dd></div>
          <div><dt>From ${escapeHtml(s.from)}</dt><dd>${fmtDur(s.leg)}</dd></div>
        </dl>
        <p class="sel-note">${practicalNote(e, s)}${status !== "flexible" ? ` ${statusChip(status)}` : ""}</p>
        <div class="sel-actions">
          <a class="btn-primary" href="${navUrl(e)}" target="_blank" rel="noreferrer">${ICON.nav} Navigate</a>
          <button class="btn-ghost" data-adjust-toggle>Adjust stop</button>
        </div>
        ${
          state.adjustOpen
            ? `
        <div class="adjust-menu">
          <button data-move-stop="${e.id}" data-delta="-1" ${s.index === 0 ? "disabled" : ""}>Visit earlier</button>
          <button data-move-stop="${e.id}" data-delta="1" ${s.index === p.stops.length - 1 ? "disabled" : ""}>Visit later</button>
          <button class="detail-button" data-id="${e.id}">Details</button>
          <button class="danger" data-remove-stop="${e.id}">Remove from day</button>
        </div>`
            : ""
        }
      </div>
    </div>`;
}
function previewTemplate(day, p) {
  const s = state.preview;
  const after = dayPlan(day, previewIds(day, s));
  const e = getEntityById(s.id);
  const beforeMap = Object.fromEntries(p.stops.map((x) => [x.entity.id, x.arrive]));
  const changes = after.stops.filter(
    (x) => beforeMap[x.entity.id] != null && beforeMap[x.entity.id] !== x.arrive,
  );
  return `
    <div class="preview-card">
      <p class="eyebrow apricot">${ICON.spark} Preview · nothing changes until you apply</p>
      <h3>${escapeHtml(s.title)}</h3>
      <p class="preview-sub">${escapeHtml(s.sub)} · ${s.badge}</p>
      ${e && s.kind === "add" ? `<button class="preview-place detail-button" data-id="${e.id}">${img(e)}<span>${escapeHtml(e.name)}<small>${[ratingText(e), e.estimatedPrice].filter(Boolean).join(" · ")}</small></span></button>` : ""}
      <ul class="preview-changes">
        ${changes
          .slice(0, 3)
          .map(
            (x) =>
              `<li><span>${escapeHtml(shortName(x.entity))}</span><span><s>${fmtTime(beforeMap[x.entity.id])}</s> → ${fmtTime(x.arrive)}</span></li>`,
          )
          .join("")}
        <li><span>Day ends</span><span><s>${fmtTime(p.endMinutes)}</s> → ${fmtTime(after.endMinutes)}</span></li>
      </ul>
      <div class="sel-actions">
        <button class="btn-primary" data-apply-preview>Apply change</button>
        <button class="btn-ghost" data-cancel-preview>Not now</button>
      </div>
    </div>`;
}

/* ---------- bottom sheet drag ---------- */
function setSheet(stateName) {
  state.sheet = stateName;
  const sheet = $("#mapSheet");
  if (sheet) sheet.dataset.state = stateName;
}
function initSheetDrag() {
  const sheet = $("#mapSheet");
  const handle = $("#mapSheetHandle");
  if (!sheet || !handle) return;
  let startY = 0;
  let startTop = 0;
  let dragging = false;
  handle.addEventListener("pointerdown", (ev) => {
    dragging = true;
    startY = ev.clientY;
    startTop = sheet.getBoundingClientRect().top;
    sheet.classList.add("dragging");
    handle.setPointerCapture(ev.pointerId);
  });
  handle.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    const host = $("#mapScreen").getBoundingClientRect();
    const top = Math.max(
      host.top + 70,
      Math.min(host.bottom - 110, startTop + (ev.clientY - startY)),
    );
    sheet.style.transform = `translateY(${top - host.top}px)`;
  });
  const end = (ev) => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove("dragging");
    sheet.style.transform = "";
    const moved = ev.clientY - startY;
    const order = ["peek", "half", "full"];
    let i = order.indexOf(state.sheet);
    if (Math.abs(moved) < 6) i = (i + 1) % order.length;
    else if (moved < -40) i = Math.min(2, i + 1);
    else if (moved > 40) i = Math.max(0, i - 1);
    setSheet(order[i]);
    setTimeout(() => drawMap(true), 320);
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

/* ==========================================================================
   PLACE DETAILS
   ========================================================================== */
const REGION_RU = {
  Ararat: "Араратская область",
  Armenia: "Армения",
  "Dilijan, Tavush": "Дилижан, Тавуш",
  Gegharkunik: "Гегаркуник",
  Kotayk: "Котайк",
  Syunik: "Сюник",
  Tavush: "Тавуш",
  "Vayots Dzor": "Вайоц-Дзор",
  Yerevan: "Ереван",
  "Yerevan / Armenia-wide": "Ереван и вся Армения",
  "Yerevan / Zvartnots Airport": "Ереван, аэропорт Звартноц",
};
const CATEGORY_RU = {
  attractions: "Место",
  "restaurants-cafes": "Ресторан или кафе",
  hotels: "Отель",
  tours: "Тур",
  "car-rentals": "Прокат авто",
  esim: "eSIM",
};
const PRICE_RU = {
  Free: "Бесплатно",
  "Paid entry": "Вход платный",
  Varies: "По-разному",
  "Price varies": "По-разному",
  "From plan price": "Зависит от тарифа",
  "Free/Paid activities": "Есть бесплатное и платное",
  "Free monastery; cableway paid": "Монастырь бесплатно, канатная дорога платная",
};
const placeKicker = (e) =>
  haiq.lang === "ru"
    ? `${CATEGORY_RU[e.category] || ""} · ${REGION_RU[e.cityRegion] || e.cityRegion}`
    : `${categoryLabels[e.category]} · ${e.cityRegion}`;
const priceWords = (t) => (haiq.lang === "ru" ? PRICE_RU[t] || t : t);
function openEntityDetail(id) {
  const entity = getEntityById(id);
  if (!entity) return;
  state.detailId = id;
  loadPlaceEnrichment(entity);
  const google = googleFor(entity);
  const gallery = entityGallery(entity);
  const website = google?.website || entity.externalUrl;
  // The sample plan is not the traveller's trip: say nothing about it until they build one.
  const fit = state.userBuilt && state.plan.length ? fitForEntity(entity) : { lines: [] };
  const dayForStatus = fit.day != null ? state.plan[fit.day] : null;
  const status = bookingStatus(entity, dayForStatus);
  const bookable = ["hotels", "tours", "car-rentals", "esim"].includes(entity.category);
  const facts = [
    isGeo(entity) && entity.category !== "hotels"
      ? ["Time needed", fmtDur(visitMinutes(entity))]
      : null,
    ["Price", priceWords(entity.dealPrice || googlePriceText(entity))],
    google?.openNow != null ? ["Status", openStatusText(entity)] : null,
    ratingText(entity) ? ["Rating", ratingText(entity)] : null,
  ].filter(Boolean);

  let primary = "";
  if (fit.inPlan && isGeo(entity))
    primary = `<a class="btn-primary" href="${navUrl(entity)}" target="_blank" rel="noreferrer">${ICON.nav} Navigate</a>`;
  else if (!fit.inPlan && isGeo(entity) && fit.day != null)
    primary = `<button class="btn-primary" data-add-to-day="${entity.id}" data-day="${fit.day}" data-pos="${fit.pos}">Add to Day ${fit.day + 1}</button>`;
  else if (bookable && website)
    primary = `<a class="btn-primary" href="${website}" target="_blank" rel="noreferrer">${dealAction(entity)}</a>`;

  $("#entityDetail").innerHTML = `
    <div class="detail-media">
      <img src="${gallery[0]}" alt="${escapeHtml(entity.name)}" ${imageFallbackAttr(entity, "detail")} />
      ${
        gallery.length > 1
          ? `<div class="detail-thumbs">${gallery
              .slice(1, 5)
              .map((src) => `<img src="${src}" alt="" loading="lazy" />`)
              .join("")}</div>`
          : ""
      }
    </div>
    <div class="detail-content">
      <p class="eyebrow">${escapeHtml(placeKicker(entity))}</p>
      <h2 class="display-sm">${escapeHtml(entity.name)}</h2>
      ${
        fit.lines.length
          ? `
      <div class="fit-box ${fit.inPlan ? "in-plan" : ""}">
        <p class="fit-title">${ICON.pin} ${fit.inPlan ? "In your trip" : "How it fits your trip"}</p>
        <ul>${fit.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
      </div>`
          : ""
      }
      <p class="detail-why">${escapeHtml(entity.shortDescription)}</p>
      <dl class="detail-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join("")}</dl>
      <div class="detail-practical">
        <p>${practicalNote(entity)}</p>
        <p class="muted">${escapeHtml(haiq.lang === "ru" ? REGION_RU[addressText(entity)] || addressText(entity) : addressText(entity))}${google?.phoneNumber ? ` · ${escapeHtml(google.phoneNumber)}` : ""}</p>
        ${google ? `<p class="muted">Place data: <a href="${escapeHtml(google.googleMapsUrl)}" target="_blank" rel="noreferrer">Google Maps</a></p>` : ""}
        ${google?.weekdayDescriptions?.length ? `<details><summary>Opening hours</summary>${google.weekdayDescriptions.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}</details>` : ""}
        ${(google?.photos || [])
          .flatMap((photo) => photo.authorAttributions || [])
          .map(
            (author) =>
              `<small class="muted">Photo: <a href="${escapeHtml(author.uri || google.googleMapsUrl)}" target="_blank" rel="noreferrer">${escapeHtml(author.displayName || "Google Maps contributor")}</a></small>`,
          )
          .join("")}
      </div>
      ${bookable || entity.category === "hotels" ? `<button class="status-line" data-toggle-booked="${entity.id}">Booking status ${statusChip(status)}<span class="muted">Your checklist only · ${status === "booked" ? "unmark" : "mark as booked"}</span></button>` : ""}
    </div>
    <div class="detail-actions">
      ${primary}
      <div class="detail-secondary">
        ${isGeo(entity) && !fit.inPlan ? `<a class="btn-ghost dark" href="${navUrl(entity)}" target="_blank" rel="noreferrer">Navigate</a>` : ""}
        ${website && !(bookable && !fit.inPlan && !isGeo(entity)) ? `<a class="btn-ghost dark" href="${website}" target="_blank" rel="noreferrer">${bookable ? dealAction(entity) : "Website"}</a>` : ""}
        <button class="btn-ghost dark" data-save="${entity.id}">${isSaved(entity.id) ? "Saved" : "Save"}</button>
      </div>
    </div>`;
  const dialog = $("#entityDialog");
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".dialog-scroll")?.scrollTo(0, 0);
}
function addToDay(id, dayIndex, pos) {
  const day = state.plan[dayIndex];
  if (!day) return;
  if (day.stops.includes(id)) return;
  // Adding to a day moves the place there: it leaves any other day.
  state.plan.forEach((d) => (d.stops = d.stops.filter((x) => x !== id)));
  day.stops = previewIds(day, { kind: "add", id, pos });
  day.estimatedCost = estimateDailyCost(day, currentInputs());
  refreshGeneratedPlan(`Added to Day ${dayIndex + 1}`);
}

/* ==========================================================================
   CONCIERGE
   ========================================================================== */
function addMessage(role, text) {
  const message = document.createElement("div");
  message.className = `message ${role}`;
  message.textContent = text;
  $("#chatLog").appendChild(message);
  $("#chatLog").scrollTop = $("#chatLog").scrollHeight;
}
function conciergeReply(text) {
  const query = text.toLowerCase();
  if (query.includes("rain"))
    return "Rainy day: use Matenadaran, cafes like Mirzoyan Library, central restaurants and short city walks. Move Garni, Sevan, Dilijan and Tatev to clearer days.";
  if (query.includes("kid") || query.includes("family"))
    return "With family: Cascade, Republic Square, Sevan, Dilijan and a shorter Garni/Geghard route work well. Skip Tatev as a day trip unless everyone is fine with long drives.";
  if (query.includes("wine") || query.includes("food"))
    return "Food and wine: anchor evenings with Lavash, Sherep, Tavern Yerevan or In Vino, and use Khor Virap + Noravank as your southbound wine-route day.";
  if (query.includes("driver") || query.includes("car"))
    return "For countryside days, compare a driver with Hyur, Yerani or One Way Tour, or self-drive with Hertz or SIXT. Check My Trip to see which days still need transport.";
  if (query.includes("internet") || query.includes("esim"))
    return "Airalo and Nomad both sell Armenia eSIMs — set one up before you land so maps and messaging work from the airport.";
  const d = currentDayIndex();
  const p = dayPlan(state.plan[d]);
  return `Today is Day ${d + 1}: ${p.stops.map((s) => shortName(s.entity)).join(" → ")}. Ask me about rain, kids, food, wine, drivers or connectivity.`;
}

/* ==========================================================================
   NAVIGATION + RENDER ALL
   ========================================================================== */
function openScreen(screenId) {
  $$(".screen").forEach((screen) => screen.classList.toggle("active", screen.id === screenId));
  const tab = { plannerScreen: "tripScreen", mapScreen: "tripScreen" }[screenId] || screenId;
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.screen === tab));
  document.body.dataset.screen = screenId;
  window.scrollTo({ top: 0 });
  if (screenId === "mapScreen") {
    renderMap();
    ensureMap();
  }
}
function repaintAll() {
  renderAll();
}
function renderAll(loadRoutes = true) {
  renderToday();
  renderPlanner();
  renderMyTrip();
  renderDeals();
  if ($("#mapScreen")?.classList.contains("active")) renderMap();
  if (loadRoutes) syncRoadRoutes();
}

/* ---------- events ---------- */
document.addEventListener("click", (event) => {
  const t = event.target;
  const q = (sel) => t.closest(sel);

  const nav = q(".nav-item");
  if (nav) return openScreen(nav.dataset.screen);

  if (q("[data-open-concierge]")) {
    renderAraFoot();
    return $("#conciergeDialog").showModal();
  }

  const legal = q("[data-legal]");
  if (legal) return showLegal(legal.dataset.legal);

  const consent = q("[data-ai-consent]");
  if (consent) {
    const choice = consent.dataset.aiConsent;
    if (choice === "yes") {
      setAiConsent(true);
      $("#chatLog").querySelector(".ai-consent")?.remove();
      renderAraFoot();
      if ($("#chatInput").value.trim()) $("#chatForm").requestSubmit();
    } else if (choice === "no") {
      $("#chatLog").querySelector(".ai-consent")?.remove();
      addMessage("assistant", noConsentReply());
    } else {
      setAiConsent(false);
      renderAraFoot();
      addMessage(
        "assistant",
        ht(
          "Done. Arev will ask again before sending anything.",
          "Готово. Прежде чем что-то отправить, Арев спросит снова.",
        ),
      );
    }
    return;
  }

  const screenTarget = q("[data-screen-target]");
  if (screenTarget) {
    if ($("#entityDialog").open) $("#entityDialog").close();
    if (screenTarget.hasAttribute("data-map-whole")) state.mapWhole = true;
    if (
      screenTarget.dataset.screenTarget === "mapScreen" &&
      !screenTarget.hasAttribute("data-map-whole")
    ) {
      state.mapWhole = false;
      state.mapDay = null;
    }
    return openScreen(screenTarget.dataset.screenTarget);
  }

  const mapDay = q("[data-map-day]");
  if (mapDay) {
    state.mapWhole = false;
    state.mapDay = Number(mapDay.dataset.mapDay);
    state.selectedStop = null;
    state.preview = null;
    if (!$("#mapScreen").classList.contains("active")) openScreen("mapScreen");
    else renderMap(true);
    return;
  }
  const mapMode = q("[data-map-mode]");
  if (mapMode) {
    state.mapWhole = mapMode.dataset.mapMode === "whole";
    if (!state.mapWhole) state.mapDay = null;
    state.selectedStop = null;
    state.preview = null;
    return renderMap(true);
  }
  if (q("[data-map-fit]")) return drawMap(true);
  if (q("[data-map-locate]")) return locateTraveler();
  if (q("[data-map-retry]")) return ensureMap();

  const stop = q("[data-stop]");
  if (stop) return selectStop(stop.dataset.stop, Number(stop.dataset.stopDay));

  const suggest = q("[data-suggest]");
  if (suggest) {
    const day = Number(suggest.dataset.suggestDay);
    const index = Number(suggest.dataset.suggest);
    if (!$("#mapScreen").classList.contains("active")) {
      state.mapWhole = false;
      openScreen("mapScreen");
    }
    return startPreview(day, index);
  }
  if (q("[data-apply-preview]")) return applyPreview();
  if (q("[data-cancel-preview]")) {
    state.preview = null;
    return renderMap();
  }
  if (q("[data-adjust-toggle]")) {
    state.adjustOpen = !state.adjustOpen;
    return renderMap();
  }
  const mv = q("[data-move-stop]");
  if (mv) return moveStop(mv.dataset.moveStop, Number(mv.dataset.delta));
  const rm = q("[data-remove-stop]");
  if (rm) return removeStop(rm.dataset.removeStop);

  const dayAction = q("[data-day-action]");
  if (dayAction) return adjustDay(Number(dayAction.dataset.day), dayAction.dataset.dayAction);

  const mod = q("[data-trip-mod]");
  if (mod) return applyTripModifier(mod.dataset.tripMod);

  const explore = q("[data-explore]");
  if (explore) {
    state.exploreFilter = explore.dataset.explore;
    return renderToday();
  }

  const toggleDay = q("[data-toggle-day]");
  if (toggleDay && !q("#plannerRoot")) {
    const i = Number(toggleDay.dataset.toggleDay);
    if (state.expandedDays.has(i)) state.expandedDays.delete(i);
    else state.expandedDays.add(i);
    return renderMyTrip();
  }

  const issue = q("[data-issue]");
  if (issue) {
    const item = tripIssues()[Number(issue.dataset.issue)];
    if (!item) return;
    if (item.action) return adjustDay(item.day, item.action);
    if (item.open) return openEntityDetail(item.open);
    if (item.map != null) {
      state.mapWhole = false;
      state.mapDay = item.map;
      return openScreen("mapScreen");
    }
  }

  const booked = q("[data-toggle-booked]");
  if (booked) {
    const id = booked.dataset.toggleBooked;
    if (state.bookings[id] === "booked") delete state.bookings[id];
    else state.bookings[id] = "booked";
    persistTrip();
    renderAll();
    if ($("#entityDialog").open) openEntityDetail(id);
    return showToast(state.bookings[id] ? "Marked as booked" : "Marked as not booked");
  }

  const save = q("[data-save]");
  if (save) {
    const id = save.dataset.save;
    if (isSaved(id)) state.saved = state.saved.filter((x) => x !== id);
    else state.saved.push(id);
    persistSaved();
    if ($("#entityDialog").open) $("#entityDialog").close();
    renderAll();
    return showToast(
      isSaved(id)
        ? ht("Saved for later · My plan", "Сохранено на потом · Мой план")
        : ht("Removed from saved", "Убрано из сохранённого"),
    );
  }
  const unsave = q("[data-unsave]");
  if (unsave) {
    state.saved = state.saved.filter((x) => x !== unsave.dataset.unsave);
    persistSaved();
    return renderAll();
  }

  const addDay = q("[data-add-to-day]");
  if (addDay) {
    addToDay(addDay.dataset.addToDay, Number(addDay.dataset.day), Number(addDay.dataset.pos));
    return openEntityDetail(addDay.dataset.addToDay);
  }
  const addTrip = q("[data-add-trip]");
  if (addTrip) {
    const id = addTrip.dataset.addTrip;
    const entity = getEntityById(id);
    const target =
      entity.category === "esim"
        ? 0
        : Math.max(
            0,
            state.plan.findIndex((d) => d.driveLevel !== "none"),
          );
    if (state.plan[target] && !state.plan.some((d) => d.stops.includes(id)))
      state.plan[target].stops.push(id);
    return refreshGeneratedPlan(`Added to Day ${target + 1}`);
  }
  const book = q("[data-book]");
  if (book) {
    const entity = getEntityById(book.dataset.book);
    const url = googleFor(entity)?.website || entity.externalUrl;
    if (url) window.open(url, "_blank", "noopener");
    return;
  }

  if (q("[data-reset-trip]")) {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      /* Fresh state still applies for this visit. */
    }
    state.saved = [];
    state.bookings = {};
    state.startDate = "";
    state.planner = {
      ...defaultPlanner,
      startDate: "",
      interests: [...defaultPlanner.interests],
      anchors: [...defaultPlanner.anchors],
    };
    state.lastInputs = null;
    state.mapDay = null;
    state.selectedStop = null;
    state.preview = null;
    state.userBuilt = false;
    state.plannerView = "form";
    persistSaved();
    buildPlan(false);
    renderAll();
    return showToast("Trip reset");
  }

  // planner
  const field = q("[data-plan-field]");
  if (field) {
    state.planner[field.dataset.planField] = field.dataset.planValue;
    return renderPlanner();
  }
  const days = q("[data-plan-days]");
  if (days) {
    state.planner.days = Math.max(
      1,
      Math.min(7, state.planner.days + Number(days.dataset.planDays)),
    );
    return renderPlanner();
  }
  const interest = q("[data-plan-interest]");
  if (interest) {
    const v = interest.dataset.planInterest;
    state.planner.interests = state.planner.interests.includes(v)
      ? state.planner.interests.filter((x) => x !== v)
      : [...state.planner.interests, v];
    return renderPlanner();
  }
  const anchor = q("[data-plan-anchor]");
  if (anchor) {
    const v = anchor.dataset.planAnchor;
    state.planner.anchors = state.planner.anchors.includes(v)
      ? state.planner.anchors.filter((x) => x !== v)
      : [...state.planner.anchors, v];
    return renderPlanner();
  }
  if (q("[data-plan-more]")) {
    state.plannerMore = !state.plannerMore;
    return renderPlanner();
  }
  if (q("[data-plan-edit]")) {
    state.plannerView = "form";
    return renderPlanner();
  }
  if (q("[data-plan-build]")) {
    state.plannerView = "building";
    renderPlanner();
    window.scrollTo({ top: 0 });
    setTimeout(() => {
      state.startDate = state.planner.startDate || "";
      state.selectedStop = null;
      state.preview = null;
      state.mapDay = null;
      buildPlan(true);
      if (state.planner.anchors.length) {
        state.plan = buildPickedPlan();
        if (state.planner.fill !== false) fillThinDays();
        // "First day in Yerevan" only on day 1; later Yerevan days are a city walk
        state.plan.forEach((d, i) => {
          if (i > 0 && d.clusterId === "yerevan-arrival") d.title = "Yerevan walk";
        });
        persistTrip();
      }
      state.plannerView = "result";
      state.expandedDays = new Set([0]);
      haiq.planDay = 0;
      haiq.planTab = undefined; // fresh plan opens on "All days"
      haiq.wiz = 0;
      renderAll();
      openScreen("tripScreen");
      showToast(ht("Your Armenia trip is ready", "Ваша поездка готова"));
    }, 2600);
    return;
  }

  const detail = q(".detail-button");
  if (detail && detail.dataset.id) return openEntityDetail(detail.dataset.id);
});

document.addEventListener("change", (event) => {
  if (event.target.matches("[data-plan-date]")) state.planner.startDate = event.target.value;
});

$("#chatForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("#chatInput");
  const text = input.value.trim();
  if (!text) return;
  if (!hasAiConsent()) return showAiConsent();
  addMessage("user", text);
  input.value = "";
  document.querySelector(".ara-chat-head").classList.add("talking");
  askAra(text).then((reply) => {
    addMessage("assistant", reply);
    document.querySelector(".ara-chat-head").classList.remove("talking");
    input.focus();
  });
});

$$("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

/* ---------- Google Places enrichment (silent; falls back to local data) ----------
   Asked only when a place card is opened, never at launch. The answer lives in memory
   for this session only (state.googlePlaces); nothing from Google except place_id is
   written to storage. Source: Google Maps Platform Places policies
   (developers.google.com/maps/documentation/places/web-service/policies), 27 Dec 2026. */
async function loadPlaceEnrichment(entity) {
  if (!entity || entity.category === "esim") return false;
  if (state.googleAsked[entity.id]) return false;
  state.googleAsked[entity.id] = true;
  try {
    const payload = {
      entities: [
        {
          id: entity.id,
          name: entity.name,
          category: entity.category,
          cityRegion: entity.cityRegion,
          coordinates: entity.coordinates,
        },
      ],
    };
    const response = await fetch(apiUrl("/api/public/places-enrichment"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      delete state.googleAsked[entity.id];
      return false;
    }
    const data = await response.json();
    if (data.status !== "ok") {
      delete state.googleAsked[entity.id];
      return false;
    }
    const item = (data.results || []).find((r) => r.id === entity.id);
    if (item?.status === "matched" && item.google) state.googlePlaces[entity.id] = item;
    else return false;
    if (state.detailId === entity.id && $("#entityDialog")?.open) openEntityDetail(entity.id);
    return true;
  } catch (error) {
    delete state.googleAsked[entity.id];
    console.warn(error);
    return false;
  }
}

/* Gnanq — mock-only presentation layer. Original routing algorithms retained. */
const haiq = { lang: "en", geo: null, nearOpen: false };
const ht = (en, ru) => (haiq.lang === "ru" ? ru : en);
const araSrc = () =>
  document.documentElement.dataset.araImage || document.querySelector(".ara-float img")?.src;
// Live weather for Yerevan from Open-Meteo (free, no key). Until it loads, or if it
// fails, Arev greets without numbers instead of showing made-up weather.
const WEATHER_CODES = [
  [[0], ico3d("sun"), "Sunny", "Солнечно"],
  [[1, 2], ico3d("suncloud"), "Partly cloudy", "Переменная облачность"],
  [[3], ico3d("cloud"), "Cloudy", "Облачно"],
  [[45, 48], ico3d("fog"), "Foggy", "Туман"],
  [[51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], ico3d("rain"), "Rain", "Дождь"],
  [[71, 73, 75, 77, 85, 86], ico3d("snow"), "Snow", "Снег"],
  [[95, 96, 99], ico3d("storm"), "Thunderstorm", "Гроза"],
];
async function loadWeather() {
  try {
    const res = await fetch(
      "https://api.open-meteo.com/v1/forecast?latitude=40.1792&longitude=44.4991&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max&forecast_days=16&timezone=Asia%2FYerevan",
      { signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return;
    const data = await res.json();
    const c = data && data.current;
    if (!c || typeof c.temperature_2m !== "number") return;
    haiq.weather = { temp: c.temperature_2m, code: c.weather_code };
    const dl = data.daily;
    if (dl && Array.isArray(dl.time)) {
      haiq.daily = {};
      dl.time.forEach((t, k) => {
        if (typeof dl.temperature_2m_max?.[k] === "number")
          haiq.daily[t] = { temp: dl.temperature_2m_max[k], code: dl.weather_code?.[k] };
      });
      if ($("#tripScreen")?.classList.contains("active")) renderMyTrip();
    }
    if ($("#t2Weather")) $("#t2Weather").innerHTML = weatherShort();
  } catch {
    /* keep the neutral greeting */
  }
}
function weatherShort() {
  const w = haiq.weather;
  if (!w) return "";
  const [, icon, en, ru] = WEATHER_CODES.find(([codes]) => codes.includes(w.code)) || [
    [],
    ico3d("temp"),
    "Weather",
    "Погода",
  ];
  return ` · ${icon} ${Math.round(w.temp)}° ${ht(en, ru).toLowerCase()}`;
}
function greetingText() {
  const h = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone: "Asia/Yerevan" }).format(
      new Date(),
    ),
  );
  if (h < 5 || h >= 22) return ht("Good night", "Доброй ночи");
  if (h < 12) return ht("Good morning", "Доброе утро");
  if (h < 18) return ht("Good afternoon", "Добрый день");
  return ht("Good evening", "Добрый вечер");
}
const ARMENIA_HIGHLIGHTS = [
  ["garni-temple", "Garni", "Гарни"],
  ["geghard-monastery", "Geghard", "Гегард"],
  ["khor-virap", "Khor Virap", "Хор Вирап"],
  ["noravank", "Noravank", "Нораванк"],
  ["matenadaran", "Matenadaran", "Матенадаран"],
  ["cascade-complex", "Cascade", "Каскад"],
];
function armeniaHighlightsHtml() {
  const cards = ARMENIA_HIGHLIGHTS.map(([id, en, ru]) => ({ e: getEntityById(id), en, ru }))
    .filter((c) => c.e && c.e.image)
    .map(
      ({ e, en, ru }) =>
        `<button class="t2-card t2-main-card detail-button" data-id="${e.id}"><img src="${escapeHtml(e.image)}" ${imageFallbackAttr(e)} alt="" loading="lazy" width="400" height="300"><span class="t2-card-shade"></span><span class="t2-card-copy"><strong>${ht(en, ru)}</strong></span></button>`,
    );
  if (!cards.length) return "";
  return `<section class="t2-section t2-main"><div class="t2-head t2-pad"><div><h2>${ht("Armenia highlights", "Главное в Армении")}</h2></div></div><div class="t2-cards">${cards.join("")}</div></section>`;
}
function renderHaiqToday() {
  const d = currentDayIndex(),
    day = state.plan[d],
    p = day ? dayPlan(day) : { stops: [] };
  const tools = `<div class="t2-tools">
<button data-explore-go="money"><span>${ico3d("money")}</span>${ht("Exchange", "Обмен")}</button>
<a href="https://go.yandex/" target="_blank" rel="noreferrer"><span>${ico3d("taxi")}</span>${ht("Taxi", "Такси")}</a>
<button data-explore-go="sim"><span>${ico3d("sim")}</span>${ht("SIM", "SIM")}</button>
<button data-first-day><span>${ico3d("help")}</span>${ht("Help", "Помощь")}</button></div>`;
  const ru = haiq.lang === "ru";
  const events = `<section class="t2-section"><div class="t2-head"><div><h2>${ht("What’s on in Yerevan", "Куда сходить в Ереване")}</h2></div></div><div class="t2-events">
<a href="https://www.visityerevan.am/browse/things-to-do-events/${ru ? "ru" : "en"}" target="_blank" rel="noreferrer"><span class="t2-ev-ico">${ico3d("theatre")}</span><span><strong>${ht("City events", "События города")}</strong><small>${ht("Concerts, exhibitions, festivals · official Visit Yerevan", "Концерты, выставки, фестивали · официальный Visit Yerevan")}</small></span><i>${ico("out")}</i></a>
<a href="https://www.tomsarkgh.am/" target="_blank" rel="noreferrer"><span class="t2-ev-ico">${ico3d("ticket")}</span><span><strong>${ht("Tickets for tonight", "Билеты на вечер")}</strong><small>${ht("Theatre, concerts, cinema · Tomsarkgh", "Театр, концерты, кино · Tomsarkgh")}</small></span><i>${ico("out")}</i></a>
</div></section>`;
  const stops = p.stops.slice(0, 4);
  const plan = isTripComplete()
    ? pastTripCardHtml()
    : !state.userBuilt
      ? `<section class="t2-cta"><img src="/assets/tatev-monastery.jpg" alt="" width="1000" height="750"><div><h2>${ht("Plan your trip", "Ваша поездка")}</h2><p>${ht("Pick dates and places — Arev lays them out day by day.", "Выберите даты и места — Арев разложит их по дням.")}</p><button class="lux-cta" data-wiz-start>${ht("Build my trip", "Собрать поездку")}</button></div></section>`
      : stops.length
        ? `<section class="t2-section"><div class="t2-head t2-pad"><div><p class="t2-kicker">${ht("AREV’S PLAN FOR TODAY", "ПЛАН АРЕВА НА СЕГОДНЯ")}</p><h2>${ht("Your day", "Ваш день")}</h2></div><button class="text-link" data-screen-target="mapScreen">${ht("Map", "Карта")}</button></div><div class="t2-cards">${stops
            .map(
              (s) =>
                `<button class="t2-card detail-button" data-id="${s.entity.id}"><img src="${entityImage(s.entity)}" ${imageFallbackAttr(s.entity)} alt="" loading="lazy" width="400" height="300"><span class="t2-card-shade"></span><span class="t2-card-copy"><small>${fmtTime(s.arrive)}</small><strong>${escapeHtml(shortName(s.entity))}</strong></span></button>`,
            )
            .join("")}</div></section>`
        : "";
  $("#todayRoot").innerHTML = `<div class="t2">
<header class="t2-top"><p class="t2-loc">${ico("pin")} ${ht("Yerevan", "Ереван")}<span id="t2Weather">${weatherShort()}</span></p><h1>${greetingText()}</h1></header>
${plan}${tools}${armeniaHighlightsHtml()}${events}
<footer class="t2-foot"><p class="legal-links">${legalLinksHtml()}</p><p class="prototype-note">${ht("Places & hours from Google", "Места и часы — из Google")}</p></footer>
</div>`;
}
/* ---------- Explore: live places by category (Google Places) ---------- */
const EXPLORE = [
  // Main chips (shown first): the 8 things a traveller looks for most.
  ["near", ico3d("pin"), "All", "Всё", "near"],
  ["near-food", ico3d("food"), "Food", "Еда", "near"],
  ["near-coffee", ico3d("coffee"), "Coffee", "Кофе", "near"],
  ["near-bars", ico3d("wine"), "Bars", "Бары", "near"],
  ["near-sights", ico3d("star"), "Sights", "Интересное", "near"],
  ["money", ico3d("money"), "Money & ATMs", "Деньги и банкоматы", "city"],
  ["pharmacy", ico3d("pharmacy"), "Pharmacies", "Аптеки", "city"],
  ["sim", ico3d("sim"), "SIM cards", "SIM-карты", "city"],
  // Behind «More»
  ["wine", ico3d("wine"), "Wine bars", "Винные бары", "more"],
  ["hotels", ico3d("hotel"), "Hotels", "Отели", "more"],
  ["ski", ico3d("ski"), "Ski & ropeways", "Лыжи и канатки", "more"],
  ["kids", ico3d("kids"), "Family fun", "С детьми", "more"],
  ["theatre", ico3d("arts"), "Theatre & music", "Театр и музыка", "more"],
  ["clubs", ico3d("club"), "Clubs", "Клубы", "more"],
  ["hookah", ico3d("hookah"), "Hookah", "Кальян", "more"],
  ["karaoke", ico3d("mic"), "Karaoke", "Караоке", "more"],
  ["free", ico3d("park"), "Parks", "Парки", "more"],
  ["museums", ico3d("museum"), "Museums", "Музеи", "more"],
  ["quests", ico3d("key"), "Quests", "Квесты", "more"],
  ["spa", ico3d("spa"), "Spa & massage", "Спа и массаж", "more"],
  ["souvenirs", ico3d("bags"), "Souvenirs & shopping", "Сувениры и покупки", "more"],
  ["winetours", ico3d("winery"), "Wineries", "Винодельни", "more"],
  ["sky", ico3d("active"), "Active & sky", "Активный отдых", "more"],
  ["hiking", ico3d("mountain"), "Nature & hiking", "Природа и походы", "more"],
];
// Tours, eSIM and car hire live in the «Book» tab, not here.
const MAIN_EXPLORE = EXPLORE.filter((c) => c[4] !== "more");
const MORE_EXPLORE = EXPLORE.filter((c) => c[4] === "more");
const groupOf = (id) => EXPLORE.find((c) => c[0] === id)?.[4];
// Categories our server can also ask Google for; the rest come from the built-in list only.
const LIVE_EXPLORE = new Set(
  "money pharmacy sim wine clubs hookah karaoke free museums quests spa souvenirs winetours sky hiking".split(
    " ",
  ),
);
const isNearId = (id) => groupOf(id) === "near";
/* ---------- Tours: popular routes, booked on partner sites (we never invent prices) ---------- */
// Each route links to a partner page for that exact route (listing or route category), not the city front page.
// [photo, [name EN, RU], [meta EN, RU], GetYourGuide URL, Tripster URL]
const TOUR_ROUTES = [
  [
    "geghard-monastery",
    ["Garni, Geghard & Symphony of Stones", "Гарни, Гегард и Симфония камней"],
    ["~6 h · often with lavash baking", "~6 ч · часто с выпечкой лаваша"],
    "https://www.getyourguide.com/yerevan-l1406/garni-geghard-symphony-of-stones-lavash-baking-day-trip-t170760/",
    "https://experience.tripster.ru/experience/Yerevan/9695-garni/",
  ],
  [
    "sevanavank-lake-sevan",
    ["Lake Sevan & Dilijan", "Севан и Дилижан"],
    ["~9–10 h · monasteries on the way", "~9–10 ч · монастыри по пути"],
    "https://www.getyourguide.com/yerevan-l1406/day-trips-tc360/lake-sevan-tl107947/",
    "https://experience.tripster.ru/experience/Yerevan/9689-ozero-sevan/",
  ],
  [
    "khor-virap",
    ["Khor Virap, Noravank & Areni wine", "Хор Вирап, Нораванк и вина Арени"],
    ["~8–9 h · view of Ararat", "~8–9 ч · вид на Арарат"],
    "https://www.getyourguide.com/yerevan-l1406/south-armenia-day-trip-khorvirap-noravank-areni-winery-t246072/",
    "https://experience.tripster.ru/experience/Yerevan/9691-hor-virap/",
  ],
  [
    "tatev-monastery",
    ["Tatev & the Wings of Tatev ropeway", "Татев и канатная дорога «Крылья Татева»"],
    ["~11–15 h · long day", "~11–15 ч · длинный день"],
    "https://www.getyourguide.com/tatev-monastery-l114027/",
    "https://experience.tripster.ru/experience/Yerevan/70139-krylya-tateva/",
  ],
  [
    "/assets/echmiadzin-cathedral.jpg",
    ["Echmiadzin & Zvartnots", "Эчмиадзин и Звартноц"],
    ["~4 h · UNESCO sites", "~4 ч · объекты ЮНЕСКО"],
    "https://www.getyourguide.com/yerevan-l1406/from-yerevan-echmiadzin-cathedrla-and-zvartnots-temple-t602550/",
    "https://experience.tripster.ru/experience/Yerevan/9690-echmiadzin/",
  ],
  [
    "republic-square",
    ["Yerevan walking tour with a local guide", "Ереван пешком с местным гидом"],
    ["~2–4 h · day or evening", "~2–4 ч · днём или вечером"],
    "https://www.getyourguide.com/yerevan-l1406/walking-tours-tc3/",
    "https://experience.tripster.ru/experience/Yerevan/14277-peshehodnyie/",
  ],
  [
    "/assets/gyumri.jpg",
    ["Gyumri and churches", "Гюмри и храмы"],
    ["Day trip · old town and churches", "Поездка на день · старый город и храмы"],
    "https://www.getyourguide.com/gyumri-l124342/from-yerevan-gyumri-and-churches-guided-day-trip-t1377633/",
    "https://experience.tripster.ru/experience/Yerevan/77818-gyumri/",
  ],
  [
    "/assets/jermuk.jpg",
    ["Jermuk", "Джермук"],
    ["Waterfall and mineral springs", "Водопад и минеральные источники"],
    "https://www.getyourguide.com/areni-l142181/group-tour-khor-virap-noravank-jermuk-areni-wine-tasting-t592452/",
    "https://experience.tripster.ru/experience/Yerevan/39815-dzhermuk/",
  ],
  [
    "/assets/goshavank.jpg",
    ["Dilijan & Goshavank", "Дилижан и Гошаванк"],
    ["Forest town and monasteries", "Лесной город и монастыри"],
    "https://www.getyourguide.com/yerevan-l1406/yerevan-lake-sevan-dilijan-haghartsin-day-tour-t1254900/",
    "https://experience.tripster.ru/experience/Dilijan/",
  ],
  [
    "/assets/food-markets.jpg",
    ["Food & markets", "Еда и рынки"],
    ["Food tours and local markets", "Гастротуры и местные рынки"],
    "https://www.getyourguide.com/yerevan-l1406/local-food-tours-tc532/",
    "https://experience.tripster.ru/experience/Yerevan/1731-gastronomicheskie/",
  ],
  [
    "/assets/brandy-factory.jpg",
    ["Brandy factory", "Коньячный завод"],
    ["Visit and tasting", "Экскурсия и дегустация"],
    "https://www.getyourguide.com/yerevan-l1406/armenian-cognac-tasting-t184451/",
    "https://experience.tripster.ru/experience/Yerevan/9688-zavod-ararat/",
  ],
  [
    "/assets/cascade-art.jpg",
    ["Cascade & art", "Каскад и искусство"],
    ["Cascade complex and sculptures", "Комплекс «Каскад» и скульптуры"],
    null,
    "https://experience.tripster.ru/experience/Yerevan/41037-kaskad/",
  ],
  [
    "/assets/evening-bars.jpg",
    ["Evening & bars", "Бары и вечер"],
    ["Evening walks and bar tours", "Вечерние прогулки и бары"],
    "https://www.getyourguide.com/en-gb/armenia-l169060/nightlife-and-bars-tc109/",
    "https://experience.tripster.ru/experience/Yerevan/1735-baryi-i-nochnaya-zhizn/",
  ],
  [
    "/assets/with-kids.jpg",
    ["With kids", "С детьми"],
    ["Family-friendly ideas", "Идеи для семьи"],
    "https://www.getyourguide.com/en-gb/armenia-l169060/family-friendly-activities-tc1094/",
    "https://experience.tripster.ru/experience/Yerevan/1733-dlya-detej/",
  ],
  [
    "/assets/rot54-telescope.jpg",
    ["ROT-54 telescope", "Телескоп РОТ-54"],
    ["Observatory on Aragats", "Обсерватория на Арагаце"],
    "https://www.getyourguide.com/yerevan-l1406/mount-aragats-secret-abandoned-heruni-telescope-experience-t1459904/",
    "https://experience.tripster.ru/experience/Yerevan/1737-neobyichnyie-marshrutyi/",
  ],
  [
    "/assets/horse-riding.jpg",
    ["Horse riding", "Конные прогулки"],
    ["Rides near Yerevan", "Прогулки верхом рядом с Ереваном"],
    "https://www.getyourguide.com/en-gb/armenia-l169060/horse-riding-tc891/",
    "https://experience.tripster.ru/experience/Yerevan/240256-konnye-progulki/",
  ],
  [
    "/assets/hiking-nature.jpg",
    ["Hiking & nature", "Походы и природа"],
    ["Trails and mountain views", "Тропы и горные виды"],
    "https://www.getyourguide.com/en-gb/armenia-l169060/hiking-tc71/",
    "https://experience.tripster.ru/experience/Yerevan/195000-priroda/",
  ],
  [
    "/assets/winter-tsaghkadzor.jpg",
    ["Winter, Tsaghkadzor", "Зима, Цахкадзор"],
    ["Snow, ropeway and monastery", "Снег, канатка и монастырь"],
    "https://www.getyourguide.com/tsaghkadzor-l116615/group-tour-tsaghkadzor-kecharis-ropeway-lake-sevan-t384878/",
    "https://experience.tripster.ru/experience/Yerevan/5124-zimoj/",
  ],
];
function tourPhoto(id) {
  if (/^(https:|\/assets\/)/.test(id || ""))
    return `<img src="${id}" alt="" width="200" height="200" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'tour-ph'}))">`;
  const e = id && getEntityById(id);
  return e
    ? `<img src="${entityImage(e)}" ${imageFallbackAttr(e)} alt="" width="200" height="200" loading="lazy">`
    : `<span class="tour-ph" aria-hidden="true">${ico3d("compass")}</span>`;
}
// Book rows: indexes into TOUR_ROUTES (TOUR_FOR uses indexes 0-3, so they never move).
// A card with no link in the current language is hidden in that language (null URL).
const BOOK_TOUR_ORDER = [0, 2, 5, 1, 3, 4, 6, 7, 8];
const BOOK_ROWS = [
  [["Trips from Yerevan", "Поездки из Еревана"], BOOK_TOUR_ORDER],
  [
    ["In Yerevan", "В Ереване"],
    [9, 10, 11, 12, 13],
  ],
  [
    ["Nature & unusual", "Природа и необычное"],
    [14, 15, 16, 17],
  ],
];
// One tour card: the whole card is ONE link (RU: Tripster, EN: GetYourGuide).
// No buttons, no second partner, no prices or ratings: we have none.
function tourCardHtml(t, ru) {
  const url = ru ? t[4] : t[3];
  if (!url) return "";
  return `<a class="tour-card" href="${url}" target="_blank" rel="noreferrer">${tourPhoto(t[0])}<h3>${escapeHtml(t[1][ru ? 1 : 0])}</h3><p>${escapeHtml(t[2][ru ? 1 : 0])}</p><span class="tour-cta">${ru ? "Смотреть варианты" : "See options"} ↗</span></a>`;
}
// Stay / eSIM / car: one row = one link, 64x64 picture, title, hint, arrow.
function bookRowHtml(pic, title, hint, url) {
  return `<a class="bk-row" href="${url}" target="_blank" rel="noreferrer"><span class="bk-row-pic">${pic}</span><span class="bk-row-txt"><b>${title}</b><small>${hint}</small></span><span class="bk-row-go" aria-hidden="true">›</span></a>`;
}
// Kind of each TOUR_ROUTES entry for the filters in «All tours».
const TOUR_KINDS =
  "day day day day day city day day day food food city city city nature nature nature winter".split(
    " ",
  );
// More tours, shown in «All tours». Same shape as TOUR_ROUTES + kind; a picture is an ico3d name.
const MORE_TOURS = [
  [
    "snowmt",
    ["Aragats, Amberd & Saghmosavank", "Арагац, Амберд и Сагмосаванк"],
    ["~10 h · fortress and canyon monastery", "~10 ч · крепость и монастырь над каньоном"],
    "https://www.getyourguide.com/yerevan-l1406/private-tour-amberd-kari-lake-aragats-views-t1312590/",
    "https://experience.tripster.ru/experience/60658/",
    "day",
  ],
  [
    "church",
    ["Haghpat, Sanahin & Lori", "Ахпат, Санаин и Лори"],
    ["~8 h · UNESCO monasteries in the north", "~8 ч · монастыри ЮНЕСКО на севере"],
    "https://www.getyourguide.com/lori-province-l142136/day-trips-tc172/",
    "https://experience.tripster.ru/experience/60794/",
    "day",
  ],
  [
    "food",
    ["Garni, Geghard & lavash baking", "Гарни, Гегард и мастер-класс по лавашу"],
    ["~6 h · bake lavash yourself", "День с выпечкой лаваша своими руками"],
    "https://www.getyourguide.com/yerevan-l1406/yerevan-garni-geghard-symphony-of-stones-lavash-baking-t574289/",
    "https://experience.tripster.ru/experience/116888/",
    "food",
  ],
  [
    "star",
    ["Garni, Geghard, Sevan & Dilijan in one day", "Гарни, Гегард, Севан и Дилижан за день"],
    ["~9 h · the classics in one trip", "Вся классика за одну поездку"],
    "https://www.getyourguide.com/tsaghkadzor-l116615/best-of-armenia-day-tour-garni-geghard-sevan-dilijan-t1257618/",
    "https://experience.tripster.ru/experience/132368/",
    "day",
  ],
  [
    "mountain",
    ["Old Goris & Khndzoresk", "Старый Горис и Хндзореск"],
    ["Cave towns in the south", "Пещерные города на юге"],
    "https://www.getyourguide.com/yerevan-l1406/yerevan-tour-of-tatev-kndzoresk-shaki-waterfall-areni-t597109/",
    "https://experience.tripster.ru/experience/73388/",
    "day",
  ],
  [
    "ski",
    ["MyLer ski resort & Saghmosavank", "MyLer и монастырь Сагмосаванк"],
    ["", "~8 ч · горнолыжный курорт и монастырь"],
    null,
    "https://www.sputnik8.com/ru/yerevan/activities/85777-zimnee-priklyuchenie-monastyr-sagmosavank-i-gornolyzhnyy-kurort-mayler",
    "winter",
  ],
  [
    "cable",
    ["Transfer to MyLer", "Трансфер на курорт MyLer"],
    ["", "Из Еревана к подъёмникам и обратно"],
    null,
    "https://www.sputnik8.com/ru/yerevan/activities/59454-novyy-gornolyzhnyy-kurort-v-armenii",
    "winter",
  ],
  [
    "snow",
    ["Tsaghkadzor & hot springs", "Цахкадзор и горячие источники"],
    ["", "Снег днём, горячая вода вечером"],
    null,
    "https://experience.tripster.ru/experience/32208/",
    "winter",
  ],
  [
    "hike",
    ["Tsaghkadzor in the snow", "Снежные хребты Цахкадзора"],
    ["", "Зимняя поездка из Еревана"],
    null,
    "https://experience.tripster.ru/experience/41299/",
    "winter",
  ],
  [
    "winery",
    ["Dried fruit & wine of the Ararat valley", "Сухофрукты и вино Араратской долины"],
    ["", "Поездка в Армавир с дегустацией"],
    null,
    "https://experience.tripster.ru/experience/46497/",
    "food",
  ],
  [
    "wine",
    ["Sevan, Dilijan & Ijevan winery", "Севан, Дилижан и завод в Иджеване"],
    ["~10–11 h · with a wine tasting", "Озеро, лес и винно-коньячный завод"],
    "https://www.getyourguide.com/gosh-l191833/from-yerevan-lake-sevan-dilijan-and-wine-tasting-tour-t1152626/",
    "https://experience.tripster.ru/experience/31778/",
    "food",
  ],
  [
    "church",
    ["Old Ashtarak", "Старинный Аштарак"],
    ["", "Групповая прогулка по старому городу"],
    null,
    "https://experience.tripster.ru/experience/33167/",
    "city",
  ],
  [
    "active",
    ["Adrenaline day: Sevan, Dilijan, Ijevan", "День адреналина: Севан, Дилижан, Иджеван"],
    ["~9 h · zip line and off-road fun", ""],
    "https://www.getyourguide.com/dilijan-l94943/adventure-tour-adrenaline-rush-in-sevan-dilijan-and-ijevan-t498177/",
    null,
    "nature",
  ],
  [
    "arts",
    ["Workshops & classes", "Мастер-классы"],
    ["Cook, craft and learn in Yerevan", ""],
    "https://www.getyourguide.com/yerevan-l1406/workshops-classes-tc79/",
    null,
    "city",
  ],
];
const TOUR_FILTERS = [
  ["all", "All", "Все"],
  ["day", "Day trips", "На день"],
  ["city", "Yerevan", "Ереван"],
  ["food", "Food & wine", "Еда и вино"],
  ["winter", "Winter", "Зима"],
  ["nature", "Nature", "Природа"],
];
function partnerName(url) {
  return /getyourguide/.test(url) ? "GetYourGuide" : /sputnik8/.test(url) ? "Sputnik8" : "Tripster";
}
// «All tours» inside the app: one line = one tour = one partner page.
function allToursHtml(filter, ru) {
  const all = [...TOUR_ROUTES.map((t, i) => [...t, TOUR_KINDS[i]]), ...MORE_TOURS].filter(
    (t) => (ru ? t[4] : t[3]) && (filter === "all" || t[5] === filter),
  );
  return all
    .map((t) => {
      const url = ru ? t[4] : t[3];
      const pic = MORE_TOURS.includes(t)
        ? `<span class="pl-ic tone-${t[0]}" aria-hidden="true">${ico3d(t[0])}</span>`
        : tourPhoto(t[0]);
      return `<a class="at-row" href="${url}" target="_blank" rel="noreferrer"><span class="at-pic">${pic}</span><span class="at-txt"><b>${escapeHtml(t[1][ru ? 1 : 0])}</b><small>${escapeHtml(t[2][ru ? 1 : 0])}</small><em>${partnerName(url)} ↗</em></span></a>`;
    })
    .join("");
}
/* ---------- Near me: real places around the traveller (Google Places Nearby) ---------- */
const nearCache = {};
function distKm(a, b) {
  const r = 6371,
    dLat = ((b.lat - a.lat) * Math.PI) / 180,
    dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}
function fmtDist(km) {
  return km < 1
    ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} ${ht("m", "м")}`
    : `${km.toFixed(1)} ${ht("km", "км")}`;
}
// Once the traveller has allowed location, "Near me" finds them by itself on every visit.
function autoLocate() {
  if (groupOf(haiq.explore || "near") === "near" && !haiq.geo && readStored("haiq-geo-ok", false))
    locateMe(true);
}
function locateMe(ask) {
  if (!navigator.geolocation) {
    haiq.geo = { error: "unsupported" };
    return renderExploreScreen();
  }
  haiq.geo = { pending: true };
  if (ask) renderExploreScreen();
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      writeStored("haiq-geo-ok", true);
      haiq.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      renderExploreScreen();
    },
    () => {
      writeStored("haiq-geo-ok", false);
      haiq.geo = { error: "denied" };
      renderExploreScreen();
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
  );
}
// Where the list is measured from: the traveller, or a town they picked (central Yerevan at first).
function placeOrigin() {
  const g = haiq.geo;
  if (g?.lat != null && (g.center || inArmeniaBox(g))) return g;
  const c = PLACE_CITIES.find((x) => x[0] === haiq.city) || PLACE_CITIES[0];
  return { lat: c[3], lng: c[4], center: true, city: c[0] };
}
const PAGE = 30;
// Built-in places: no hours, ratings or prices in this data, so none are shown.
function placeRowHtml(p, { booking = false } = {}) {
  const ru = haiq.lang === "ru";
  const [icon, en, rus] = PLACE_KINDS[p.kind];
  const name = ru ? p.ru : p.en;
  const walk =
    p.km <= 2.5
      ? ` · ${ht("~", "~")}${Math.max(1, Math.round((p.km / 4.5) * 60))} ${ht("min", "мин")}`
      : "";
  const safe = (u) => (/^https?:\/\//.test(u || "") ? u : "");
  const act = [
    p.phone &&
      `<a href="tel:${escapeHtml(p.phone)}" aria-label="${escapeHtml(`${ht("Call", "Позвонить")}: ${name}`)}">${ico("phone")}</a>`,
    safe(p.website) &&
      `<a href="${escapeHtml(p.website)}" target="_blank" rel="noreferrer" aria-label="${escapeHtml(`${ht("Website", "Сайт")}: ${name}`)}">${ico("globe")}</a>`,
  ]
    .filter(Boolean)
    .join("");
  const book = booking
    ? `<a class="pl-book" href="https://www.booking.com/searchresults.html?ss=${encodeURIComponent(`${p.en}, Armenia`)}" target="_blank" rel="noreferrer">${ht("Find on Booking", "Найти на Booking")} ↗</a>`
    : "";
  return `<article class="pl-row"><a class="pl-main" href="${placeMapUrl(p, ru)}" target="_blank" rel="noreferrer"><span class="pl-ic tone-${icon}" aria-hidden="true">${ico3d(icon)}</span><span class="pl-txt"><b>${escapeHtml(name)}</b><small>${ru ? rus : en} · ${fmtDist(p.km)}${walk}</small>${p.address ? `<small class="pl-addr">${escapeHtml(p.address)}</small>` : ""}</span></a>${act ? `<span class="pl-act">${act}</span>` : ""}${book}</article>`;
}
function placeListHtml(section, { query = "", known = [], booking = false } = {}) {
  if (!placesReady()) {
    loadPlaces().then((ok) => ok && repaintPlaces());
    return `<p class="explore-loading">${ht("Arev is looking around…", "Арев осматривается…")}</p>`;
  }
  const list = findPlaces(section, placeOrigin(), distKm, { query, known });
  const shown = list.slice(0, haiq.placesN || PAGE);
  if (!list.length)
    return query
      ? `<p class="explore-empty">${ht("Nothing with this name. Try fewer letters.", "С таким названием ничего нет. Попробуйте короче.")}</p>`
      : "";
  return `<div class="pl-list">${shown.map((p) => placeRowHtml(p, { booking })).join("")}</div>${list.length > shown.length ? `<button class="pl-more" data-places-more>${ht("Show more", "Показать ещё")} · ${list.length - shown.length}</button>` : ""}`;
}
function repaintPlaces() {
  if ($("#exploreScreen")?.classList.contains("active")) renderExploreScreen();
  if ($("#dealsScreen")?.classList.contains("active")) renderDeals();
}
function cityPickerHtml() {
  const o = placeOrigin();
  return `<label class="pl-city">${ico("pin")}<select data-place-city aria-label="${ht("Where to look", "Где искать")}">${o.center ? "" : `<option value="me" selected>${ht("Around me", "Вокруг меня")}</option>`}${PLACE_CITIES.map(([id, en, ru]) => `<option value="${id}" ${o.center && (o.city || "yerevan") === id ? "selected" : ""}>${ht(en, ru)}</option>`).join("")}</select></label>`;
}
function nearPlaceBar() {
  const g = haiq.geo;
  const mine = g?.lat != null && !g.center;
  const note = g?.pending
    ? ht("Finding where you are…", "Ищем, где вы…")
    : g?.error
      ? ht(
          "Location is off. Allow it for Gnanq in your phone settings, or pick a town.",
          "Геолокация выключена. Разрешите её для Gnanq в настройках телефона или выберите город.",
        )
      : mine && !inArmeniaBox(g)
        ? ht(
            "You seem to be outside Armenia, so this is central Yerevan.",
            "Похоже, вы не в Армении, поэтому показываем центр Еревана.",
          )
        : mine
          ? ""
          : ht(
              "If you tap “Around me”, your location is sent to our server and Google Places to find what is near. It is not tied to you, and our server may keep it briefly (up to 5 minutes).",
              "Если нажать «Вокруг меня», геопозиция отправляется на наш сервер и в Google Places, чтобы найти места рядом. Она не связана с вами, сервер может хранить её недолго (до 5 минут).",
            );
  return `<div class="pl-bar">${cityPickerHtml()}${mine && inArmeniaBox(g) ? "" : `<button class="pl-me" data-near-locate>${ht("Around me", "Вокруг меня")}</button>`}</div>${note ? `<p class="pl-note">${note}</p>` : ""}`;
}
function nearBodyTemplate(id) {
  const g = placeOrigin();
  const kind = id === "near" ? "all" : id.slice(5);
  const key = `${kind}:${haiq.lang}:${g.lat.toFixed(3)}:${g.lng.toFixed(3)}`;
  const data = nearCache[key];
  // Google adds photos, ratings and hours when it answers; the built-in list never waits for it.
  if (!data && !haiq.geo?.pending) {
    nearCache[key] = { status: "pending" };
    loadNear(kind, key, g).then(
      () =>
        nearCache[key]?.status === "ok" && (haiq.explore || "near") === id && renderExploreScreen(),
    );
  }
  const known =
    data?.status === "ok" ? data.places.filter((p) => p.lat != null && p.lng != null) : [];
  if (!known.length) return placeListHtml(id);
  const icon = EXPLORE.find((c) => c[0] === id)[1];
  let list = known.map((p) => ({ ...p, km: distKm(g, p) })).sort((a, b) => a.km - b.km);
  if (haiq.nearOpen) list = list.filter((p) => p.openNow === true);
  const head = `<div class="near-head"><span>${list.length} ${ht("places with photos and hours", "мест с фото и часами")}</span><button class="near-toggle ${haiq.nearOpen ? "on" : ""}" data-near-open aria-pressed="${!!haiq.nearOpen}"><i></i>${ht("Open now", "Открыто сейчас")}</button></div>`;
  const rows = list.length
    ? `<div class="explore-list near-list">${list.map((p) => nearRowHtml(p, icon)).join("")}</div>`
    : `<p class="explore-empty">${ht("Nothing open right here. Turn off “Open now” or try another tab.", "Рядом ничего не открыто. Выключите «Открыто сейчас» или выберите другую вкладку.")}</p>`;
  const more = haiq.nearOpen ? "" : placeListHtml(id, { known });
  return (
    head + rows + (more ? `<h2 class="bk-h2">${ht("More places", "Ещё места")}</h2>${more}` : "")
  );
}
async function loadNear(kind, key, g) {
  try {
    const res = await fetch(
      apiUrl(
        `/api/public/nearby?kind=${kind}&lang=${haiq.lang}&lat=${g.lat.toFixed(4)}&lng=${g.lng.toFixed(4)}`,
      ),
      { signal: AbortSignal.timeout(15000) },
    );
    nearCache[key] = res.ok ? await res.json() : { status: "error" };
  } catch {
    nearCache[key] = { status: "error" };
  }
  if (nearCache[key].status !== "ok" && nearCache[key].status !== "outside")
    setTimeout(() => delete nearCache[key], 60000);
}
const exploreCache = {};
function moneyTipTemplate() {
  return `<article class="money-tip"><h3>${ht("Paying in Armenia", "Как платить в Армении")}</h3><ul><li>${ht("Visa / Mastercard issued in Russia do not work in Armenia.", "Российские Visa и Mastercard в Армении не работают.")}</li><li>${ht("Mir cards work only at VTB Bank Armenia ATMs and terminals.", "Карты «Мир» работают только в банкоматах и терминалах ВТБ Армения.")}</li><li>${ht("Carry some dram (AMD) in cash for markets, small cafés and the regions.", "Держите наличные драмы для рынков, небольших кафе и поездок по регионам.")}</li></ul><small>${ht("Rules change — check with your bank before the trip.", "Правила меняются — уточните в своём банке перед поездкой.")}</small></article>`;
}
function todayHoursText(hours, openNow) {
  if (!Array.isArray(hours) || hours.length !== 7) return "";
  // Hours are listed Monday first; the day is taken in Armenia, not on the phone.
  const text = String(hours[(armeniaToday().getUTCDay() + 6) % 7] || "").replace(/^[^:]+:\s*/, "");
  // Google's live status can disagree with the weekly hours: never print "Open · Closed".
  return openNow === true && /^(closed|закрыто)$/i.test(text.trim()) ? "" : text;
}
function nearRowHtml(p, icon = ico3d("pin")) {
  const mins = Math.max(1, Math.round((p.km / 4.5) * 60));
  const dist = `${fmtDist(p.km)} · ${ht(`~${mins} min`, `~${mins} мин`)}`;
  const rating =
    p.rating && (p.reviews || 0) >= 10 ? ` · ★ ${p.rating.toFixed(1)} (${p.reviews})` : "";
  const hours = todayHoursText(p.hours, p.openNow);
  const state =
    p.openNow === true
      ? `<b class="open">${ht("Open", "Открыто")}</b>`
      : p.openNow === false
        ? `<b class="closed">${ht("Closed", "Закрыто")}</b>`
        : "";
  const status =
    state || hours
      ? `<p class="near-open">${state}${state && hours ? " · " : ""}${escapeHtml(hours)}</p>`
      : "";
  const photo = p.photo
    ? `<img src="${escapeHtml(apiUrl(p.photo))}" alt="" loading="lazy" width="72" height="72" onerror="this.remove()">`
    : "";
  const credit =
    photo && p.photoAuthor
      ? `<p class="photo-credit">${ht("Photo", "Фото")}: ${escapeHtml(p.photoAuthor)} · Google Maps</p>`
      : "";
  const inner = `<div class="near-text"><h3>${escapeHtml(p.name)}</h3><p class="near-meta">${dist}${rating}</p>${status}${credit}</div><div class="explore-photo"><span aria-hidden="true">${icon}</span>${photo}</div>`;
  return p.mapsUrl
    ? `<a class="near-row" href="${escapeHtml(p.mapsUrl)}" target="_blank" rel="noreferrer">${inner}</a>`
    : `<div class="near-row">${inner}</div>`;
}
function explorePlaceTemplate(p, icon = ico3d("pin")) {
  const open =
    p.openNow === true
      ? `<b class="open">${ht("Open now", "Открыто")}</b>`
      : p.openNow === false
        ? `<b class="closed">${ht("Closed now", "Закрыто")}</b>`
        : "";
  const hours = todayHoursText(p.hours, p.openNow);
  const rating =
    p.rating && (p.reviews || 0) >= 10
      ? `★ ${p.rating.toFixed(1)} <small>(${p.reviews})</small>`
      : "";
  const photo = p.photo
    ? `<img src="${escapeHtml(apiUrl(p.photo))}" alt="" loading="lazy" width="600" height="450" onerror="this.remove()">`
    : "";
  return `<article class="explore-place"><div class="explore-photo"><span aria-hidden="true">${icon}</span>${photo}</div><div class="explore-copy"><h3>${escapeHtml(p.name)}</h3><p class="explore-meta">${rating}${open}${hours ? `<span>${escapeHtml(hours)}</span>` : ""}</p>${p.address ? `<p class="explore-address">${escapeHtml(p.address)}</p>` : ""}${photo && p.photoAuthor ? `<p class="photo-credit">${ht("Photo", "Фото")}: ${escapeHtml(p.photoAuthor)} · Google Maps</p>` : ""}<div class="explore-links">${p.mapsUrl ? `<a class="text-link" href="${escapeHtml(p.mapsUrl)}" target="_blank" rel="noreferrer">Google Maps ↗</a>` : ""}${p.website ? `<a class="text-link" href="${escapeHtml(p.website)}" target="_blank" rel="noreferrer">${ht("Website", "Сайт")} ↗</a>` : ""}</div></div></article>`;
}
function exploreBody(id, key, meta) {
  if (haiq.nearQ) return placeListHtml(id, { query: haiq.nearQ });
  if (meta[4] === "near") return nearBodyTemplate(id);
  const live = exploreCache[key] || "";
  const local = placeListHtml(id, { booking: id === "hotels" });
  return (
    (id === "money" ? moneyTipTemplate() : "") +
    live +
    (live && local ? `<h2 class="bk-h2">${ht("More places", "Ещё места")}</h2>` : "") +
    local
  );
}
const sectionIcon = (id) =>
  ({ near: "pin", "near-sights": "star", "near-bars": "wine", sky: "active" })[id] ||
  PLACE_KINDS[PLACE_SECTIONS[id][0]][0];
function placesNoteHtml() {
  return `<p class="mock-note google-attrib">${ht("Places: open data by", "Места: открытые данные")} <a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">Overture Maps Foundation</a>. ${ht("Call before you go: a place may have moved or closed. Photos, ratings and hours, where shown, are from <strong>Google Maps</strong>. Not paid placements.", "Перед визитом лучше позвонить: место могло переехать или закрыться. Фото, рейтинги и часы, где они есть, из <strong>Google Maps</strong>. Не реклама.")}</p>`;
}
function renderExploreScreen() {
  renderExploreSection("#exploreRoot", haiq.explore || "near");
}
function renderExploreSection(sel, id) {
  const root = $(sel);
  if (!root) return;
  if (!EXPLORE.some((c) => c[0] === id)) id = haiq.explore = "near";
  const meta = EXPLORE.find((c) => c[0] === id);
  const key = `${id}:${haiq.lang}`;
  const chip = ([cid, icon, en, ru]) =>
    `<button class="explore-chip ${cid === id ? "active" : ""}" role="tab" aria-selected="${cid === id}" data-explore-tab="${cid}"><span aria-hidden="true">${icon}</span>${ht(en, ru)}</button>`;
  root.classList.toggle("searching", !!haiq.nearQ);
  // «All»: big tiles with every category. Inside a category: one swipeable row of chips.
  const more = haiq.exploreMore;
  const tile = ([cid, , en, ru]) =>
    `<button class="pl-tile" data-explore-tab="${cid}"><span class="pl-ic tone-${sectionIcon(cid)}" aria-hidden="true">${ico3d(sectionIcon(cid))}</span><b>${ht(en, ru)}</b></button>`;
  const nav =
    id === "near"
      ? `<div class="pl-tiles">${[...MAIN_EXPLORE.slice(1), ...(more ? MORE_EXPLORE : [])].map(tile).join("")}<button class="pl-tile" aria-expanded="${!!more}" data-explore-more><span class="pl-ic tone-more" aria-hidden="true">${more ? "–" : "+"}</span><b>${more ? ht("Less", "Меньше") : ht(`${MORE_EXPLORE.length} more`, `Ещё ${MORE_EXPLORE.length}`)}</b></button></div>`
      : `<div class="explore-chips" role="tablist">${EXPLORE.map(chip).join("")}</div>`;
  const search = `<label class="pl-search">${ico("search")}<input type="search" data-near-q value="${escapeHtml(haiq.nearQ || "")}" placeholder="${ht("Find a place in Armenia", "Найти место в Армении")}" aria-label="${ht("Find a place", "Найти место")}" autocomplete="off" enterkeyhint="search"></label>`;
  root.innerHTML = `<header class="screen-head explore-head"><p class="eyebrow">Gnanq · ${ht("NEAR ME", "РЯДОМ")}</p><h1 class="display-sm">${ht("What’s around", "Что рядом")}</h1></header>${search}${nav}${nearPlaceBar()}<div class="explore-body">${exploreBody(id, key, meta)}</div>${placesNoteHtml()}`;
  const chips = root.querySelector(".explore-chips");
  const activeChip = chips?.querySelector(".explore-chip.active");
  if (chips && activeChip) chips.scrollLeft = Math.max(0, activeChip.offsetLeft - 24);
  if (LIVE_EXPLORE.has(id) && exploreCache[key] === undefined)
    loadExplore(id).then(() => exploreCache[key] && haiq.explore === id && renderExploreScreen());
  return meta;
}
async function loadExplore(id) {
  const key = `${id}:${haiq.lang}`;
  let body = ""; // no answer from Google: the built-in list is already on screen
  exploreCache[key] = body;
  try {
    const res = await fetch(apiUrl(`/api/public/explore?cat=${id}&lang=${haiq.lang}`), {
      signal: AbortSignal.timeout(15000),
    });
    const data = res.ok ? await res.json() : null;
    if (data?.status === "ok" && Array.isArray(data.places) && data.places.length) {
      const icon = EXPLORE.find((c) => c[0] === id)[1];
      body = `<div class="explore-list">${data.places.map((p) => explorePlaceTemplate(p, icon)).join("")}</div>`;
      exploreCache[key] = body;
      return;
    }
  } catch {
    /* keep the friendly error */
  }
  exploreCache[key] = body;
  setTimeout(() => delete exploreCache[key], 60000);
}
function showFirstDay() {
  $("#haiqDetail").innerHTML =
    `<div class="guide-content"><p class="eyebrow">${ht("BAREV, ARMENIA", "БАРЕВ, АРМЕНИЯ")}</p><h2 class="display-sm">${ht("First day in Armenia", "Первый день в Армении")}</h2><p class="mock-note">${ht("Check live details before you travel", "Проверяйте актуальные сведения перед поездкой")}</p><div class="sos"><h3>${ht("Emergency numbers", "Экстренные номера")}</h3><div>${[
      ["112", "Any emergency", "Любая экстренная помощь"],
      ["103", "Ambulance", "Скорая"],
      ["102", "Police", "Полиция"],
      ["101", "Fire", "Пожарные"],
    ]
      .map(([num, en, ru]) => `<a href="tel:${num}"><b>${num}</b><small>${ht(en, ru)}</small></a>`)
      .join(
        "",
      )}</div></div><div class="guide-list"><article><span>◉</span><div><h3>eSIM</h3><p>${ht("Compare Armenia data plans and check your phone’s eSIM compatibility.", "Сравните тарифы для Армении и проверьте поддержку eSIM на телефоне.")}</p><a class="text-link" href="https://www.airalo.com/armenia-esim" target="_blank" rel="noreferrer">Airalo ↗</a></div></article><article><span>֏</span><div><h3>${ht("Exchange rate today", "Курс драма сегодня")}</h3><p>${ht("Compare banks and exchange offices in Yerevan.", "Сравните банки и обменники Еревана.")}</p><a class="text-link" href="https://rate.am/" target="_blank" rel="noreferrer">rate.am ↗</a></div></article><article><span>${ICON.car}</span><div><h3>${ht("Upper Lars border", "Граница Верхний Ларс")}</h3><p>${ht("Gnanq doesn’t show live border status. Weather and queues change quickly; check official updates before departure.", "Gnanq не показывает текущий статус границы. Погода и очереди быстро меняются — проверяйте официальные сведения перед выездом.")}</p><a class="text-link" href="https://www.rs.ge/" target="_blank" rel="noreferrer">${ht("Georgia Revenue Service", "Служба доходов Грузии")} ↗</a></div></article><article><span>${ICON.nav}</span><div><h3>Yandex Go</h3><p>${ht("A ride from the airport or around Yerevan. Confirm your fare in the app.", "Поездка из аэропорта или по Еревану. Проверяйте стоимость в приложении.")}</p><a class="text-link" href="https://go.yandex/" target="_blank" rel="noreferrer">${ht("Open Yandex Go", "Открыть Yandex Go")} ↗</a></div></article><article><span>բ</span><div><h3>${ht("A few useful words", "Полезные слова")}</h3><dl class="phrases"><div><dt>Barev · Բարև</dt><dd>${ht("Hello", "Здравствуйте")}</dd></div><div><dt>Shnorhakalutyun · Շնորհակալություն</dt><dd>${ht("Thank you", "Спасибо")}</dd></div><div><dt>Inch arje? · Ի՞նչ արժե</dt><dd>${ht("How much?", "Сколько стоит?")}</dd></div><div><dt>Ayo / Voch · Այո / Ոչ</dt><dd>${ht("Yes / No", "Да / Нет")}</dd></div></dl></div></article></div></div>`;
  $("#haiqDialog").showModal();
}
const araHistory = [];
function tripSummary() {
  return state.plan
    .slice(0, 7)
    .map((day, i) => {
      const p = dayPlan(day);
      return `Day ${i + 1}: ${p.stops.map((s) => s.entity.name).join(", ")}`;
    })
    .join("\n");
}
// Google lists weekdayDescriptions Monday first; JS getDay() starts on Sunday.
function todayHoursLine(google, date = new Date()) {
  const lines = google?.weekdayDescriptions;
  if (!Array.isArray(lines) || lines.length !== 7) return "";
  return String(lines[(date.getDay() + 6) % 7] || "");
}
// Real hours and ratings Arev may quote. Only places Google returned data for.
function livePlacesSummary() {
  return Object.keys(state.googlePlaces || {})
    .map((id) => {
      const google = state.googlePlaces[id]?.google;
      if (!google) return "";
      const open = google.openNow === true ? "open" : google.openNow === false ? "closed" : "?";
      const hours = todayHoursLine(google).replace(/^[^:]+:\s*/, "") || "?";
      const rating = google.rating
        ? `${google.rating}★ (${google.userRatingCount || 0})`
        : "no rating";
      return `${id} | ${open} | ${hours} | ${rating}`;
    })
    .filter(Boolean)
    .join("\n");
}
function runAraActions(actions) {
  const done = [];
  for (const action of Array.isArray(actions) ? actions : []) {
    const entity = getEntityById(action?.placeId);
    if (!entity) continue;
    if (action.type === "add_to_plan") {
      const want = Number(action.day) - 1;
      const dayIndex = Number.isInteger(want) && state.plan[want] ? want : currentDayIndex();
      if (!state.plan[dayIndex]) continue;
      if (!inPlan(entity.id)) addToDay(entity.id, dayIndex);
      else showToast(ht(`${entity.name} is already in your trip`, `${entity.name} уже в поездке`));
      done.push("add");
    } else if (action.type === "show_on_map") {
      $("#conciergeDialog")?.close();
      openScreen("mapScreen");
      const dayIndex = state.plan.findIndex((day) => day.stops.includes(entity.id));
      if (dayIndex >= 0) selectStop(entity.id, dayIndex);
      else openEntityDetail(entity.id);
      done.push("map");
    } else if (action.type === "open_place") {
      $("#conciergeDialog")?.close();
      openEntityDetail(entity.id);
      done.push("place");
    }
  }
  return done;
}
/* ---------- AI consent: nothing leaves the device for Arev until the user agrees ---------- */
const AI_CONSENT_KEY = "gnanq-ai-consent-v1";
const hasAiConsent = () => readStored(AI_CONSENT_KEY, null) === true;
function setAiConsent(on) {
  if (on) return writeStored(AI_CONSENT_KEY, true);
  try {
    localStorage.removeItem(AI_CONSENT_KEY);
  } catch {
    /* storage unavailable: consent was never saved either */
  }
}
const noConsentReply = () =>
  ht(
    "Without your permission Arev can’t answer. You can allow it any time and ask again.",
    "Без вашего разрешения Арев не может ответить. Вы можете разрешить это в любой момент и спросить снова.",
  );
function legalLinksHtml() {
  return `<button class="text-link" data-legal="privacy">${ht("Privacy", "Конфиденциальность")}</button> · <button class="text-link" data-legal="support">${ht("Support", "Поддержка")}</button>`;
}
function showLegal(kind) {
  const page = kind === "support" ? "support" : "privacy";
  $("#haiqDetail").innerHTML =
    `<iframe class="legal-frame" src="/${page}.html?lang=${haiq.lang === "ru" ? "ru" : "en"}" title="${page === "support" ? ht("Support", "Поддержка") : ht("Privacy", "Конфиденциальность")}"></iframe>`;
  $("#haiqDialog").showModal();
}
function renderAraFoot() {
  const el = $("#araFoot");
  if (!el) return;
  el.innerHTML = `<p class="ara-foot-links">${legalLinksHtml()}${
    hasAiConsent()
      ? ` · <button class="text-link" data-ai-consent="revoke">${ht("Stop sharing questions with AI", "Не отправлять вопросы ИИ")}</button>`
      : ""
  }</p>`;
}
function showAiConsent() {
  $("#chatLog").querySelector(".ai-consent")?.remove();
  const card = document.createElement("div");
  card.className = "ai-consent";
  card.innerHTML = `<h3>${ht("Before Arev answers", "Прежде чем Арев ответит")}</h3><p>${ht(
    "To answer, Gnanq sends your question, the last messages of this chat (up to 8: your earlier questions and Arev’s replies from this session), a short summary of your trip plan (places and days) and the opening hours and ratings of those places to our server, which passes them to Anthropic, the AI provider. Nothing is sent unless you agree. You can withdraw at any time in this chat.",
    "Чтобы ответить, Gnanq отправляет на наш сервер ваш вопрос, последние сообщения чата (до 8: ваши прошлые вопросы и ответы Арева в этом сеансе), краткое описание плана поездки (места и дни), а также часы работы и рейтинги этих мест; сервер передаёт их Anthropic, провайдеру ИИ. Без вашего согласия ничего не отправляется. Согласие можно отозвать в любой момент в этом чате.",
  )}</p><p>${legalLinksHtml()}</p><div class="ai-consent-actions"><button class="btn-primary" data-ai-consent="yes">${ht("I agree", "Согласен")}</button><button class="text-link" data-ai-consent="no">${ht("Not now", "Не сейчас")}</button></div>`;
  $("#chatLog").appendChild(card);
  $("#chatLog").scrollTop = $("#chatLog").scrollHeight;
}
async function askAra(text) {
  if (!hasAiConsent()) return noConsentReply();
  try {
    const res = await fetch(apiUrl("/api/public/ara-chat"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        lang: haiq.lang,
        history: araHistory.slice(-8),
        trip: tripSummary(),
        live: livePlacesSummary(),
      }),
      signal: AbortSignal.timeout(25000),
    });
    const data = res.ok ? await res.json() : null;
    if (data && data.status === "ok" && (data.reply || data.actions?.length)) {
      const reply = data.reply || ht("Done!", "Готово!");
      araHistory.push({ role: "user", text }, { role: "assistant", text: reply });
      // Let the reply appear first, then act.
      setTimeout(() => runAraActions(data.actions), 350);
      return reply;
    }
  } catch {
    /* network error or timeout: say so below */
  }
  return aiUnavailableReply();
}
// Honest message when the AI cannot answer: never a canned text presented as Arev's answer.
const aiUnavailableReply = () =>
  ht(
    "Arev’s AI is not available right now, so I can’t answer this. Nothing was made up. Please try again later; Nearby, My Trip and Book work as usual.",
    "ИИ Арева сейчас недоступен, поэтому я не могу ответить. Ничего придуманного вместо ответа нет. Попробуйте позже; «Рядом», «Моя поездка» и «Бронь» работают как обычно.",
  );
function araGreeting() {
  // Only claim a route exists when the traveller has built one; the sample plan is not "your route".
  if (!state.userBuilt)
    return ht(
      "Barev! I’m Arev. You don’t have a trip plan yet: build one in My plan, or look around in Nearby. Ask me about food, rain, day trips or your first day in Armenia.",
      "Барев! Я Арев. Плана поездки у вас пока нет: соберите его во вкладке «Мой план» или загляните в «Рядом». Спросите меня про еду, дождь, поездки или первый день в Армении.",
    );
  return ht(
    "Barev! I’m Arev. Your route is ready in My plan, and I’ve picked a few discoveries in Nearby. Ask me about food, rain, day trips or your first day in Armenia.",
    "Барев! Я Арев. Ваш маршрут готов во вкладке «Мой план», а в «Рядом» есть мои рекомендации. Спросите про еду, дождь, поездки или первый день в Армении.",
  );
}
const ruWords = {
  Today: "Сегодня",
  Planner: "Планировщик",
  "My Trip": "Моя поездка",
  "My plan": "Мой план",
  Map: "Карта",
  Book: "Бронь",
  Explore: "Обзор",
  "Near me": "Рядом",
  Tours: "Туры",
  Arev: "Арев",
  "Ask Arev": "Спросить Арева",
  "Your local friend": "Ваш местный друг",
  "Sample replies · not live AI": "Примеры ответов · не настоящий ИИ",
  "Where should Armenia take you?": "Куда вас приведёт Армения?",
  "A few choices. AI shapes the days, the route and what needs booking.":
    "Несколько решений — и маршрут с остановками готов.",
  When: "Когда",
  "Start date": "Дата начала",
  "Who’s going": "Кто едет",
  "Who's going": "Кто едет",
  Budget: "Бюджет",
  Interests: "Интересы",
  Solo: "Один",
  Couple: "Пара",
  Friends: "Друзья",
  Family: "Семья",
  "Smart value": "Экономно",
  Comfortable: "Комфортно",
  Premium: "Премиум",
  History: "История",
  Nature: "Природа",
  Food: "Еда",
  Wine: "Вино",
  Hiking: "Походы",
  Nightlife: "Ночная жизнь",
  "Transport, pace & must-sees": "Транспорт, темп и главные места",
  "Fewer options": "Меньше опций",
  "Getting around": "Транспорт",
  "No car": "Без машины",
  "Own or rental car": "Своя или арендованная машина",
  Pace: "Темп",
  Relaxed: "Спокойный",
  Balanced: "Умеренный",
  "Full days": "Насыщенный",
  "Must-sees": "Обязательные места",
  "Build my trip": "Создать поездку",
  "Day by day": "День за днём",
  "Bookings & transport": "Бронирования и транспорт",
  "Saved places": "Сохранённые места",
  "Needs attention": "Требует внимания",
  "Not booked": "Не забронировано",
  Booked: "Забронировано",
  Flexible: "Гибко",
  "Whole trip": "Вся поездка",
  "Whole route": "Весь маршрут",
  "Whole route on map": "Весь маршрут на карте",
  "Pick a start date — or leave it flexible": "Выберите дату начала — или оставьте гибкой",
  "Open map": "Открыть карту",
  Navigate: "Навигация",
  Save: "Сохранить",
  Saved: "Сохранено",
  Price: "Цена",
  "Time needed": "Время посещения",
  Rating: "Рейтинг",
  "In your trip": "В вашей поездке",
  "How it fits your trip": "Как впишется в поездку",
  "Start over with a fresh trip": "Начать новую поездку",
  "Bookmark places from the map or details to keep them here.":
    "Сохраняйте места на карте, чтобы видеть их здесь.",
  "Building your trip": "Создаём поездку",
  "Balancing driving time, food stops and your must-sees":
    "Планируем дороги, обеды и главные места",
  "Edit preferences": "Изменить предпочтения",
  "Make it slower": "Помедленнее",
  "Spend less": "Снизить расходы",
  "More nature": "Больше природы",
  "Less driving": "Меньше дороги",
  "Apply change": "Применить",
  Cancel: "Отмена",
  "Adjust stop": "Изменить остановку",
  "Move earlier": "Раньше",
  "Move later": "Позже",
  "Remove from day": "Убрать из дня",
  "Replace this stop": "Заменить остановку",
  "Route-aware suggestions": "Идеи для маршрута",
};
const moreRussian = {
  "ARMENIA TRAVEL GUIDE": "ПУТЕВОДИТЕЛЬ ПО АРМЕНИИ",
  "Yerevan, Armenia": "Ереван, Армения",
  "Republic Square": "Площадь Республики",
  Cascade: "Каскад",
  "Cascade Complex": "Комплекс Каскад",
  Matenadaran: "Матенадаран",
  Garni: "Гарни",
  "Garni Temple": "Храм Гарни",
  Geghard: "Гегард",
  "Geghard Monastery": "Монастырь Гегард",
  "Khor Virap": "Хор Вирап",
  Noravank: "Нораванк",
  Tatev: "Татев",
  Yerevan: "Ереван",
  Sevan: "Севан",
  Dilijan: "Дилижан",
  "Mirzoyan Library": "Библиотека Мирзояна",
  "Est. spend": "Пример расходов",
  "est. spend": "Пример расходов",
  booked: "забронировано",
  "to resolve": "требует решения",
  "Your route is ready": "Ваш маршрут готов",
  "Save to My Trip": "Сохранить в Мою поездку",
  "Saved to My Trip": "Сохранено в Мою поездку",
  "Edit trip": "Изменить поездку",
  Edit: "Изменить",
  Arrival: "Прибытие",
  Duration: "Длительность",
  "Leg time": "Время в пути",
  "From previous stop": "От прошлой остановки",
  "Today’s route": "Маршрут на сегодня",
  "Your Armenia trip": "Ваша поездка в Армению",
  "Your trip, shaped around you": "Поездка в вашем ритме",
  "Your Armenia, day by day": "Ваша Армения, день за днём",
  Transport: "Транспорт",
  "Back to trip": "К поездке",
  "Return to Yerevan": "Возвращение в Ереван",
  Website: "Сайт",
  "Booking status": "Статус бронирования",
  "Transport not booked": "Транспорт не забронирован",
  "Stay not booked": "Жильё не забронировано",
  "Yerevan essentials": "Главное в Ереване",
  "Yerevan city day": "День в Ереване",
  "City layers": "Слои города",
};
Object.assign(ruWords, moreRussian, {
  days: "дней",
  day: "день",
  "days in Armenia": "дней в Армении",
  "Arrival setup and logistics": "Прилёт и обустройство",
  "Free day in Yerevan": "Свободный день в Ереване",
  "Garni and Geghard": "Гарни и Гегард",
  "Khor Virap and Noravank": "Хор Вирап и Нораванк",
  "Lake Sevan and Dilijan": "Севан и Дилижан",
  "Tatev long-drive option": "Татев (долгая дорога)",
  "Yerevan first day": "Первый день в Ереване",
  "Yerevan food and cafes": "Еда и кафе Еревана",
  "Check availability": "Проверить наличие",
  "Find a driver": "Найти водителя",
  "Reduce driving": "Меньше дороги",
  "Review day": "Посмотреть день",
});
// Whole-sentence patterns built from data (My plan header and "Needs attention").
const ruName = (x) => ruWords[x] || x;
const ruPatterns = [
  [/^My Trip · (\d+) days · dates flexible$/, (m, n) => `Моя поездка · ${n} дн. · даты гибкие`],
  [/^My Trip · (.+)$/, (m, r) => `Моя поездка · ${r}`],
  [/^(.+) · next (.+) at (\d\d:\d\d)$/, (m, t, p, h) => `${ruName(t)} · далее ${ruName(p)} в ${h}`],
  [/^You still need transport to (.+)$/, (m, p) => `Нужен транспорт до: ${ruName(p)}`],
  [
    /^Day (\d+) has (.+) of driving$/,
    (m, d, t) =>
      `День ${d}: в дороге ${t
        .replace(/(\d+) ?min/, "$1 мин")
        .replace(/(\d)h/, "$1 ч")
        .replace(/(\d+)m$/, "$1 мин")}`,
  ],
  [
    /^(.+) may close before you arrive at (\d\d:\d\d)$/,
    (m, p, h) => `${ruName(p)} может закрыться до вашего прихода в ${h}`,
  ],
  [/^Your stay at (.+) isn't booked yet$/, (m, p) => `Жильё ${p} ещё не забронировано`],
];
function localizeHaiq() {
  document.documentElement.lang = haiq.lang;
  document.querySelectorAll("[data-lang]").forEach((b) => {
    b.classList.toggle("active", b.dataset.lang === haiq.lang);
    b.setAttribute("aria-pressed", String(b.dataset.lang === haiq.lang));
  });
  const walker = document.createTreeWalker(
    document.querySelector(".app-shell"),
    NodeFilter.SHOW_TEXT,
  );
  let node;
  while ((node = walker.nextNode())) {
    const raw = node.textContent,
      key = raw.trim();
    if (!node._en) node._en = raw;
    const original = node._en.trim();
    if (haiq.lang === "ru") {
      if (ruWords[original]) node.textContent = raw.replace(key, ruWords[original]);
      else if (/^Day \d+ of \d+$/.test(original))
        node.textContent = original.replace("Day", "День").replace("of", "из");
      else if (/^\d+ days?$/.test(original)) node.textContent = original.replace(/days?/, "дней");
      else if (/^\d+ stops?$/.test(original))
        node.textContent = original.replace(/stops?/, "остановок");
      else {
        const hit = ruPatterns.find(([re]) => re.test(original));
        if (hit) node.textContent = original.replace(hit[0], hit[1]);
      }
    } else node.textContent = node._en;
  }
  $("#chatInput").placeholder = ht("Ask Arev about Armenia…", "Спросите Арева об Армении…");
  document.querySelector('[data-i18n="Your local friend"]').textContent = ht(
    "Your local friend",
    "Ваш местный друг",
  );
  document.querySelector('[data-i18n="Sample replies · not live AI"]').textContent = ht(
    "AI guide · double-check prices and opening hours",
    "ИИ-гид · цены и часы работы лучше уточнять",
  );
}
/* ---------- My plan (redesign): day schema on top, one day at a time, Arev's tip, decisions ---------- */
const ruDayTitle = (title) => {
  const t = cleanTitle(title);
  return haiq.lang === "ru" ? ruWords[t] || t : t;
};
const CAT_LABEL = {
  attractions: ["Sight", "Место"],
  "restaurants-cafes": ["Food", "Еда"],
  hotels: ["Stay", "Жильё"],
  tours: ["Tour", "Тур"],
};
// Forecast for a trip day: only when that date is inside Open-Meteo's 16-day forecast.
function dayWeather(i) {
  if (!tripStart() || !haiq.daily) return "";
  const date = new Date(tripStart());
  date.setUTCDate(date.getUTCDate() + i);
  const w = haiq.daily[date.toISOString().slice(0, 10)];
  if (!w) return "";
  const icon = (WEATHER_CODES.find(([codes]) => codes.includes(w.code)) || [0, ico3d("temp")])[1];
  return `${icon} ${Math.round(w.temp)}°`;
}
const fmtDurL = (m) =>
  haiq.lang === "ru"
    ? fmtDur(m)
        .replace(/(\d+) min/, "$1 мин")
        .replace(/(\d+)h/, "$1 ч")
        .replace(/(\d+)m$/, "$1 мин")
    : fmtDur(m);
function dayLabel(i) {
  if (tripPhase() === "live" && i === currentDayIndex()) return ht("Today", "Сегодня");
  if (!tripStart()) return ht("Day", "День");
  const start = tripStart();
  const date = new Date(start);
  date.setUTCDate(date.getUTCDate() + i);
  return date.toLocaleDateString(haiq.lang === "ru" ? "ru-RU" : "en-GB", {
    weekday: "short",
    timeZone: "UTC",
  });
}
function dayNumber(i) {
  if (!tripStart()) return i + 1;
  const date = new Date(tripStart());
  date.setUTCDate(date.getUTCDate() + i);
  return date.getUTCDate();
}
function planHeroChips(n) {
  const chips = [];
  if (tripStart()) {
    const loc = haiq.lang === "ru" ? "ru-RU" : "en-GB";
    const a = new Date(tripStart());
    const z = new Date(tripStart());
    z.setUTCDate(z.getUTCDate() + n - 1);
    const sameMonth = a.getUTCMonth() === z.getUTCMonth();
    const end = z.toLocaleDateString(loc, { day: "numeric", month: "long", timeZone: "UTC" });
    chips.push(
      sameMonth
        ? `${a.getUTCDate()} – ${end}`
        : `${a.toLocaleDateString(loc, { day: "numeric", month: "short", timeZone: "UTC" })} – ${end}`,
    );
  } else chips.push(ht("Dates flexible", "Даты гибкие"));
  chips.push(
    ht(`${n} ${n === 1 ? "day" : "days"}`, `${n} ${n === 1 ? "день" : n < 5 ? "дня" : "дней"}`),
  );
  const w = dayWeather(Math.min(haiq.planDay ?? 0, n - 1));
  if (w) chips.push(w);
  return chips.map((c) => `<span>${escapeHtml(c)}</span>`).join("");
}
// Short Russian descriptions of our own places (same facts as the English text in entities.js).
const RU_DESC = {
  "cascade-complex":
    "Огромная лестница под открытым небом, современное искусство и вид на город. Рядом кафе и центр Гафесчяна.",
  "republic-square": "Главная площадь из розового туфа: музеи, фонтаны, вечерние прогулки.",
  matenadaran: "Музей и институт древних рукописей — одно из главных мест Еревана.",
  "garni-temple": "Знаменитый античный храм, обычно вместе с Гегардом и «Симфонией камней».",
  "geghard-monastery": "Монастырь ЮНЕСКО, частично высеченный в скале, в живописном ущелье.",
  "khor-virap": "Известный монастырь у турецкой границы с классическим видом на Арарат.",
  noravank: "Монастырь в каньоне красных скал, часто вместе с винодельнями Арени и Хор Вирапом.",
  "sevanavank-lake-sevan": "Высокогорное озеро, монастырь Севанаванк и рыбные рестораны рядом.",
  "dilijan-national-park":
    "Лесные тропы, монастыри, свежий воздух — один из лучших выездов на природу.",
  "tatev-monastery":
    "Большой монастырь на юге, туда ведёт горная дорога или канатная дорога «Крылья Татева».",
  "lavash-restaurant": "Известный армянский ресторан: классические блюда и выпечка лаваша.",
  "sherep-restaurant": "Армянский ресторан у площади Республики, открытая кухня, понятное меню.",
  dolmama: "Давно работающий ресторан изысканной армянской кухни, фирменная долма.",
  "tavern-yerevan": "Сеть традиционных армянских ресторанов в центре, большое местное меню.",
  "in-vino": "Небольшой винный бар на улице Сарьяна: армянские и зарубежные вина.",
  "mirzoyan-library": "Кафе, фотобиблиотека и дворик с творческой атмосферой.",
  "gouroo-club-garden": "Популярное кафе-ресторан: бранчи, сад, международная кухня.",
  "crumbs-bread-factory": "Пекарня-кафе: завтраки, хлеб, выпечка, кофе.",
};
Object.assign(ruWords, {
  "Yerevan walk": "Прогулка по Еревану",
  "Tufenkian Old Dilijan": "Туфенкян Старый Дилижан",
  "Tufenkian Historic Yerevan Hotel": "Отель Туфенкян Исторический Ереван",
  "Confirm check-in time and availability with the hotel.":
    "Уточните в отеле время заезда и наличие мест.",
  "Check opening hours and reservation requirements with the restaurant.":
    "Уточните часы работы и нужна ли бронь.",
  "Paid entry · bring some cash in dram.": "Вход платный · возьмите немного наличных драмов.",
  "Late arrival · light fades early in shoulder season.":
    "Поздний приезд · в межсезонье темнеет рано.",
  "Wear proper shoes · paths can be uneven.": "Удобная обувь · тропы бывают неровными.",
  "Check admission and opening hours before visiting; dress modestly for churches.":
    "Проверьте часы работы и вход заранее; в храмы — в закрытой одежде.",
  Sherep: "Шереп",
  Lavash: "Лаваш",
  Dolmama: "Долмама",
  "Tavern Yerevan": "Таверна Ереван",
  "In Vino": "Ин Вино",
  Garni: "Гарни",
  Geghard: "Гегард",
  "Khor Virap": "Хор Вирап",
  Noravank: "Нораванк",
  "Lake Sevan + Sevanavank": "Севан и Севанаванк",
  Dilijan: "Дилижан",
  Tatev: "Татев",
  Matenadaran: "Матенадаран",
  "Mirzoyan Library": "Библиотека Мирзояна",
  "Gouroo Club & Garden": "Гуру Клаб и сад",
  "Crumbs Bread Factory": "Крамбс",
});
const entityDesc = (e) => (haiq.lang === "ru" ? RU_DESC[e.id] : null) || e.shortDescription || "";
function planDateLabel(i, long) {
  if (!tripStart()) return ht(`Day ${i + 1}`, `День ${i + 1}`);
  const d = new Date(tripStart());
  d.setUTCDate(d.getUTCDate() + i);
  return d.toLocaleDateString(
    haiq.lang === "ru" ? "ru-RU" : "en-GB",
    long
      ? { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }
      : { weekday: "short", day: "numeric", timeZone: "UTC" },
  );
}
function drawPlanMap(tp, color = "#6e1b2d") {
  const el = $("#planMap");
  if (!el) return;
  loadLeaflet()
    .then(() => {
      if (!document.body.contains(el)) return;
      haiq.planMap?.remove();
      const pts = tp.stops.map((s) => coords(s.entity)).filter(Boolean);
      const map = L.map(el, {
        zoomControl: false,
        attributionControl: true,
        dragging: true,
        scrollWheelZoom: false,
      });
      haiq.planMap = map;
      planTiles().addTo(map);
      if (!pts.length) return map.setView([BASE.lat, BASE.lng], 12);
      L.polyline(
        pts.map((p) => [p.lat, p.lng]),
        { color, weight: 4, opacity: 0.85, lineCap: "round", lineJoin: "round" },
      ).addTo(map);
      pts.forEach((p, k) =>
        L.marker([p.lat, p.lng], {
          icon: L.divIcon({
            html: `<b style="background:${color}">${k + 1}</b>`,
            className: "plan-pin",
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
        }).addTo(map),
      );
      map.fitBounds(
        pts.map((p) => [p.lat, p.lng]),
        { paddingTopLeft: [30, 40 + safeTop()], paddingBottomRight: [30, 50], maxZoom: 15 },
      );
    })
    .catch(() => {
      el.innerHTML = `<p class="plan-map-off">${ht("Map is unavailable offline", "Карта недоступна без интернета")}</p>`;
    });
}
const DAY_COLORS = ["#6E1B2D", "#B45309", "#1F4E79", "#3F7A55", "#7C5CBF", "#0E7490", "#9D174D"];
// Standard OpenStreetMap tiles (no key needed), shown in true colours (no sepia filter).
const planTiles = () =>
  watchTiles(
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }),
  );
// Fallback when tiles do not load (e.g. OSM blocks the app): text + links instead of a grey box.
function tileFallbackHtml(lat, lng) {
  const g = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  const y = `https://yandex.com/maps/?ll=${lng},${lat}&z=12`;
  return `<div class="tile-fallback"><p>${ht("The map picture could not load. Open the area in a map app:", "Не удалось загрузить карту. Откройте этот район в приложении карт:")}</p><a href="${g}" target="_blank" rel="noopener">Google Maps</a><a href="${y}" target="_blank" rel="noopener">${ht("Yandex Maps", "Яндекс Карты")}</a></div>`;
}
function watchTiles(layer) {
  let ok = 0;
  let bad = 0;
  layer.on("tileload", () => {
    ok++;
  });
  layer.on("tileerror", () => {
    bad++;
    const host = layer._map && layer._map.getContainer();
    if (ok === 0 && bad >= 3 && host && !host.querySelector(".tile-fallback")) {
      const c = layer._map.getCenter();
      host.insertAdjacentHTML("beforeend", tileFallbackHtml(c.lat, c.lng));
    }
  });
  return layer;
}
const safeTop = () =>
  parseInt(getComputedStyle(document.documentElement).getPropertyValue("--safe-t")) || 0;
function drawTripMap() {
  const el = $("#planMap");
  if (!el) return;
  loadLeaflet()
    .then(() => {
      if (!document.body.contains(el)) return;
      haiq.planMap?.remove();
      const map = L.map(el, { zoomControl: false, scrollWheelZoom: false });
      haiq.planMap = map;
      planTiles().addTo(map);
      const all = [];
      state.plan.forEach((d, k) => {
        const pts = dayPlan(d)
          .stops.map((st) => coords(st.entity))
          .filter(Boolean);
        if (!pts.length) return;
        const color = DAY_COLORS[k % DAY_COLORS.length];
        L.polyline(
          pts.map((p) => [p.lat, p.lng]),
          { color, weight: 4, opacity: 0.85, lineCap: "round", lineJoin: "round" },
        ).addTo(map);
        pts.forEach((p) => {
          L.marker([p.lat, p.lng], {
            icon: L.divIcon({
              html: `<b style="background:${color}">${k + 1}</b>`,
              className: "plan-pin",
              iconSize: [26, 26],
              iconAnchor: [13, 13],
            }),
          }).addTo(map);
          all.push([p.lat, p.lng]);
        });
      });
      if (all.length)
        map.fitBounds(all, {
          paddingTopLeft: [30, 40 + safeTop()],
          paddingBottomRight: [30, 50],
          maxZoom: 13,
        });
      else map.setView([BASE.lat, BASE.lng], 9);
    })
    .catch(() => {
      el.innerHTML = `<p class="plan-map-off">${ht("Map is unavailable offline", "Карта недоступна без интернета")}</p>`;
    });
}
const placeLabel = (e) => (haiq.lang === "ru" && ruWords[shortName(e)]) || shortName(e);
function issueAction(it) {
  if (/stay|hotel|жиль/i.test(it.text)) return [ico("bed"), ht("Find a stay", "Найти жильё")];
  if (/driv|дорог/i.test(it.text)) return [ico("clock"), ht("Make it lighter", "Сделать легче")];
  return [ico("car"), ht("Find a driver", "Найти водителя")];
}
function planOverviewHtml() {
  return state.plan
    .map((d, k) => {
      const tp = dayPlan(d);
      const first = tp.stops[0]?.entity;
      const names = tp.stops.map((st) => escapeHtml(placeLabel(st.entity)));
      const move =
        d.driveLevel === "none"
          ? `${ico("walk")} ${ht("on foot", "пешком")}`
          : `${ico("car")} ${ht("car or tour", "машина или тур")}`;
      return `<button class="pp-day" data-plan-day="${k}"><span class="pp-day-photo">${first ? img(first, "") : ""}<em>${ht(`Day ${k + 1}`, `День ${k + 1}`)}${tripStart() ? ` · ${escapeHtml(planDateLabel(k))}` : ""}</em><b>${escapeHtml(ruDayTitle(d.title))}</b></span><span class="pp-day-list">${names.join(" → ") || ht("Free day", "Свободный день")}</span><span class="pp-chip">${move}</span></button>`;
    })
    .join("");
}
// My plan — simple day-by-day list like Wanderlog (approved Lovable prototype).
// Map on top, day pills, stop rows with "⋯" (move / delete), "+ Add a place to this day".
// Every sheet closes after its action; a toast offers Undo.
const dayColor = (k) => DAY_COLORS[k % DAY_COLORS.length];
const dayPill = (k) =>
  `${ht(`Day ${k + 1}`, `День ${k + 1}`)}${tripStart() ? ` ${planDateLabel(k)}` : ""}`;
const clock = (m) =>
  `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// Directions in Yandex Maps (Russian) or Google Maps (English)
function routeUrl(a, b, walk) {
  return haiq.lang === "ru"
    ? `https://yandex.ru/maps/?rtext=${a.lat},${a.lng}~${b.lat},${b.lng}&rtt=${walk ? "pd" : "auto"}`
    : `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=${walk ? "walking" : "driving"}`;
}
const kmText = (km) =>
  km < 1
    ? ht(`${Math.round(km * 1000)} m`, `${Math.round(km * 1000)} м`)
    : ht(`${Math.round(km)} km`, `${Math.round(km)} км`);
// One move between two stops: mode, minutes, road km (≈ 1.3 × straight line)
function moveInfo(a, b, leg) {
  const km = haversine(coords(a), coords(b));
  const walk = km < 1.5;
  return {
    walk,
    mins: walk ? Math.max(3, Math.round((km / 4.5) * 60)) : leg,
    km: walk ? km * 1.2 : km * 1.3,
  };
}
// The road from Yerevan (or the last hotel) to the first stop and back counts too.
// Inside the city there is no such leg: people start from wherever they stay.
const ROAD_MIN_KM = 8;
function homeLegs(tp) {
  const first = tp.stops[0];
  const last = tp.stops.at(-1);
  if (!first) return {};
  const leg = (a, b, mins) => {
    const km = haversine(a, b);
    return km < ROAD_MIN_KM ? null : { mins, km: km * 1.3 };
  };
  return {
    out: leg(tp.origin, coords(first.entity), first.leg),
    back: tp.returnLeg ? leg(coords(last.entity), BASE, tp.returnLeg) : null,
  };
}
function dayTotals(tp) {
  const home = homeLegs(tp);
  let mins = (home.out?.mins || 0) + (home.back?.mins || 0);
  let km = (home.out?.km || 0) + (home.back?.km || 0);
  tp.stops.forEach((st, j) => {
    const nxt = tp.stops[j + 1];
    if (!nxt) return;
    const m = moveInfo(st.entity, nxt.entity, nxt.leg);
    mins += m.mins;
    km += m.km;
  });
  return { mins, km };
}
function recoRow(k) {
  // Strict: a day trip gets places on its way, never a cafe back in Yerevan
  const list = recommendFor(state.plan[k], undefined, true).slice(0, 6);
  if (!list.length) return "";
  return `<div class="lp-reco"><p>${ht("Recommended for this day", "Рекомендуем на этот день")}</p><div class="lp-reco-row">${list
    .map(
      (e) =>
        `<div class="lp-reco-card"><button class="lp-reco-ph detail-button" data-id="${e.id}">${img(e)}</button><button class="lp-reco-name detail-button" data-id="${e.id}">${escapeHtml(placeLabel(e))}</button><button class="lp-reco-add" data-add-pick="${e.id}" data-add-pick-day="${k}" aria-label="${ht("Add", "Добавить")}">＋</button></div>`,
    )
    .join("")}</div></div>`;
}
function planStopsHtml(k) {
  const day = state.plan[k];
  const tp = dayPlan(day);
  if (!tp.stops.length)
    return `<div class="lp-empty">${ht("Free day — add a place", "Свободный день — добавьте место")}</div>`;
  const home = homeLegs(tp);
  const road = (text, leg, a, b) =>
    leg
      ? `<div class="lp-move"><i></i><span>${ico("car")} ${text} · ${fmtDurL(leg.mins)} · ${kmText(leg.km)}</span><a href="${routeUrl(a, b, false)}" target="_blank" rel="noreferrer">${ht("Directions", "Маршрут")} ↗</a></div>`
      : "";
  const from = tp.origin.id === "yerevan-base" ? ht("Yerevan", "Еревана") : tp.origin.name;
  const before = road(
    ht(`From ${from}`, `Из ${from}`),
    home.out,
    tp.origin,
    coords(tp.stops[0].entity),
  );
  const after = road(
    ht("Back to Yerevan", "Обратно в Ереван"),
    home.back,
    coords(tp.stops.at(-1).entity),
    BASE,
  );
  const rows = tp.stops
    .map((st, j) => {
      const e = st.entity;
      const nxt = tp.stops[j + 1];
      let move = "";
      if (nxt) {
        const m = moveInfo(e, nxt.entity, nxt.leg);
        move = `<div class="lp-move"><i></i><span>${m.walk ? ico("walk") : ico("car")} ${ht(`${m.mins} min`, `${m.mins} мин`)} · ${kmText(m.km)}</span><a href="${routeUrl(coords(e), coords(nxt.entity), m.walk)}" target="_blank" rel="noreferrer">${ht("Directions", "Маршрут")} ↗</a></div>`;
      }
      const flash = haiq.flashId === e.id ? " flash" : "";
      return `<div class="lp-stop${flash}" data-stop-row="${k}:${j}" data-stop-id="${e.id}"><button class="lp-grip" data-grip="${k}:${j}" aria-label="${ht("Drag to reorder", "Потяните, чтобы поменять порядок")}">⋮⋮</button><button class="lp-thumb detail-button" data-id="${e.id}">${img(e)}<i style="background:${dayColor(k)}">${j + 1}</i></button><button class="lp-copy detail-button" data-id="${e.id}"><b>${escapeHtml(placeLabel(e))}</b><small>${clock(st.arrive)}–${clock(st.depart)}</small></button><button class="lp-more" data-stop-menu="${k}" data-stop-pid="${e.id}" aria-label="${ht("Stop actions", "Действия с местом")}">⋯</button></div>${move}`;
    })
    .join("");
  return before + rows + after;
}
// A place counts as "with a photo" only with its own one (Google or our /assets), not a stock picture.
function hasRealPhoto(e) {
  return Boolean(googleFor(e)?.photos?.[0]?.url || /^\/assets\//.test(e.image || ""));
}
// Up to 3 places with photos for a day block: 1 big + up to 2 small. Places without a photo
// (most restaurants) are skipped, so they never leave an empty hole.
function dayPhotoStops(entities) {
  return entities.filter(hasRealPhoto).slice(0, 3);
}
function dayPhotoBlock(entities) {
  const ph = dayPhotoStops(entities);
  if (!ph.length) return "";
  return `<span class="lp-ov-ph n${ph.length}">${ph.map((e) => img(e)).join("")}</span>`;
}
// "All days": one card per day — photo block 220px, "День 1 · вс, 10", title, places with times; tap opens the day
function overviewDay(k) {
  const tp = dayPlan(state.plan[k]);
  const list = tp.stops
    .map((st) => `<li><span>${clock(st.arrive)}</span>${escapeHtml(placeLabel(st.entity))}</li>`)
    .join("");
  return `<button class="lp-ov" data-plan-day="${k}">${dayPhotoBlock(tp.stops.map((st) => st.entity))}<span class="lp-ov-top"><i style="background:${dayColor(k)}"></i>${escapeHtml(dayPill(k).replace(/^(\S+ \S+) /, "$1 · "))}</span><b>${escapeHtml(ruDayTitle(state.plan[k].title))}</b>${
    list
      ? `<ul class="lp-ov-list">${list}</ul>`
      : `<small>${ht("Free day — tap to add places", "Свободный день — нажмите, чтобы добавить места")}</small>`
  }</button>`;
}
function isTripComplete() {
  return tripPhase() === "Trip complete";
}
// "Choose new dates": the same plan (order, own changes) starts on another day; nothing is rebuilt.
function movePlanTo(iso) {
  state.startDate = iso;
  haiq.newDates = false;
  haiq.planTab = undefined;
  haiq.planDay = 0;
  persistTrip();
  renderAll();
  openScreen("tripScreen");
}
// Shown in My plan and Today when the trip dates are in the past; places stay saved.
function pastTripCardHtml() {
  return `<section class="lp-past"><h2>${ht("This trip is already over", "Эта поездка уже прошла")}</h2><p>${ht("Your places are saved. Pick a new first day and the plan moves to it.", "Ваши места сохранены. Выберите новый первый день, и план перенесётся на эти даты.")}</p><button class="lux-cta" data-wiz-start data-new-dates>${ht("Choose new dates", "Выбрать новые даты")}</button></section>`;
}
// "My plan" opens on "All days" when the trip has more than one day. Once the user picks
// a day (haiq.planTab = "day") the tab keeps it for the rest of the session.
function planViewMode(n = state.plan.length) {
  return haiq.planTab || (n > 1 ? "overview" : "day");
}
function dayTotalLine(k) {
  const tp = dayPlan(state.plan[k]);
  const t = dayTotals(tp);
  if (!t.mins) return "";
  return `<p class="lp-total">${ht(`On the road ${fmtDurL(t.mins)} · ≈ ${kmText(t.km)}`, `В пути ${fmtDurL(t.mins)} · ≈ ${kmText(t.km)}`)}</p>`;
}
function stayCard() {
  if (haiq.hideStay) return "";
  return `<div class="lp-stay"><button class="lp-stay-x" data-stay-hide aria-label="${ht("Hide", "Скрыть")}">✕</button><b>${ico("bed")} ${ht("Where will you stay?", "Где будете жить?")}</b><p>${ht("Hotels and apartments in Yerevan — book on Booking.com.", "Отели и апартаменты в Ереване — бронь на Booking.com.")}</p><a class="lp-stay-btn" href="https://www.booking.com/searchresults.html?ss=Yerevan" target="_blank" rel="noreferrer">${ht("Find a stay", "Найти жильё")} ↗</a></div>`;
}
function planShareText() {
  const lines = [ht("My trip to Armenia — Gnanq", "Моя поездка в Армению — Gnanq"), ""];
  state.plan.forEach((d, k) => {
    lines.push(`${dayPill(k)} · ${ruDayTitle(d.title)}`);
    dayPlan(d).stops.forEach((st, j) =>
      lines.push(`  ${j + 1}. ${placeLabel(st.entity)} — ${clock(st.arrive)}`),
    );
    lines.push("");
  });
  return lines.join("\n").trim();
}
async function sharePlan() {
  const text = planShareText();
  try {
    if (navigator.share) return await navigator.share({ title: "Gnanq", text });
  } catch (err) {
    if (err?.name === "AbortError") return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast(ht("Plan copied — paste it into a chat", "План скопирован — вставьте его в чат"));
  } catch {
    showToast(ht("Couldn't share the plan", "Не получилось поделиться планом"));
  }
}
const ARA_PLAN_QS = () => [
  ht("Where to eat near my plan?", "Где поесть рядом с моим планом?"),
  ht("Make today lighter", "Сделай день легче"),
  ht("What if it rains?", "Что делать, если дождь?"),
  ht("How do I get to Garni?", "Как добраться до Гарни?"),
];
function openAraFromPlan() {
  renderAraFoot();
  $("#conciergeDialog").showModal();
  const log = $("#chatLog");
  if (log && !log.querySelector(".lp-ara-qs"))
    log.insertAdjacentHTML(
      "afterbegin",
      `<div class="lp-ara-qs"><p>${ht("Try asking:", "Спросите, например:")}</p>${ARA_PLAN_QS()
        .map(
          (q) => `<button type="button" data-ara-q="${escapeHtml(q)}">↳ ${escapeHtml(q)}</button>`,
        )
        .join("")}</div>`,
    );
}
function renderHaiqPlan() {
  const root = $("#tripRoot");
  if (!root) return;
  if (!state.plan.length) {
    root.innerHTML = `<div class="plan-empty"><h1 class="display-sm">${ht("No trip yet", "Поездки пока нет")}</h1><p>${ht("Pick dates and places — Arev will lay them out by day.", "Выберите даты и места — Арев разложит их по дням.")}</p><button class="lux-cta" data-wiz-start>${ht("Build my trip", "Собрать поездку")}</button></div>`;
    return;
  }
  const n = state.plan.length;
  const i = Math.min(haiq.planDay ?? currentDayIndex(), n - 1);
  const all = planViewMode(n) === "overview";
  const title =
    (state.planner.region || "daytrips") === "yerevan"
      ? ht("Yerevan", "Ереван")
      : ht("Armenia", "Армения");
  const range = tripStart()
    ? `${planDateLabel(0, true)} – ${planDateLabel(n - 1, true)}`
    : ht("dates flexible", "даты гибкие");
  const days = (all ? state.plan.map((_, k) => k) : [i])
    .map((k) =>
      all
        ? overviewDay(k)
        : `<section class="lp-day"><h2 class="lp-day-big">${escapeHtml(ruDayTitle(state.plan[k].title))}</h2>${dayTotalLine(k)}${planStopsHtml(k)}${recoRow(k)}<button class="lp-add" data-add-day="${k}">＋ ${ht("Add a place", "Добавить место")}</button>${stayCard()}</section>`,
    )
    .join("");
  const saved = state.saved.map(getEntityById).filter(Boolean);
  root.innerHTML = `
    <div class="pp lp">
      ${state.userBuilt ? "" : `<button class="pp-sample" data-wiz-start>${ico("spark")} ${ht("This is a sample. Build your own →", "Это пример. Соберите свой →")}</button>`}
      <div class="lp-head"><div><h1 class="pp-h1">${ht(`${title}: ${n} ${n === 1 ? "day" : "days"}`, `${title}: ${n} ${n === 1 ? "день" : n < 5 ? "дня" : "дней"}`)}</h1><p class="pp-sub">${escapeHtml(range)}</p></div><button class="lp-icon lp-share" data-plan-share aria-label="${ht("Share", "Поделиться")}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7h14v-7"/></svg></button></div>
      <div class="lp-actions"><button data-map-open>${ico("map")} ${ht("Map", "Карта")}</button><button data-wiz-start>${ico("edit")} ${ht("Change", "Изменить")}</button><button data-plan-ara>${ico("spark")} ${ht("Arev", "Арев")}</button></div>
      ${isTripComplete() ? pastTripCardHtml() : ""}
      <div class="pp-pills lp-pills"><button class="${all ? "on" : ""}" data-plan-overview>${ht("All days", "Все дни")}</button>${state.plan.map((_, k) => `<button class="${!all && k === i ? "on" : ""}" data-plan-day="${k}"><i style="background:${!all && k === i ? "#fff" : dayColor(k)}"></i>${escapeHtml(dayPill(k))}</button>`).join("")}</div>
      ${days}
      ${saved.length ? `<h2 class="pp-h2">${ht("Saved for later", "Сохранено на потом")}</h2><div class="saved-row">${saved.map((e) => `<div class="saved-item"><button class="detail-button" data-id="${e.id}">${img(e)}<span>${escapeHtml(placeLabel(e))}</span></button><button class="saved-remove" data-unsave="${e.id}" aria-label="Remove">${ICON.close}</button></div>`).join("")}</div>` : ""}
      <button class="bw-link pp-new" data-wiz-start>${ht("Start a new trip", "Начать новую поездку")}</button>
    </div>`;
  closePlanMap();
  $(".lp-pills .on")?.scrollIntoView({ inline: "center", block: "nearest" });
}
// Bottom sheets
function lpSheet(inner, tall) {
  closeLpSheet();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="lp-sheet" data-sheet-close role="dialog" aria-modal="true"><div class="lp-sheet-card${tall ? " tall" : ""}"><span class="lp-grab"></span>${inner}</div></div>`,
  );
  localizeHaiq();
}
function closeLpSheet() {
  document.querySelectorAll(".lp-sheet").forEach((x) => x.remove());
}
function stopMenuSheet(k, id) {
  const e = getEntityById(id);
  lpSheet(
    `<p class="lp-sheet-t">${escapeHtml(placeLabel(e))}</p><button class="lp-act" data-sheet-move="${k}" data-sheet-pid="${id}">${ico("move")} ${ht("Move to another day", "Перенести в другой день")}</button><button class="lp-act danger" data-sheet-del="${k}" data-sheet-pid="${id}">${ico("trash")} ${ht("Delete", "Удалить")}</button><button class="lp-act muted" data-sheet-close>${ht("Cancel", "Отмена")}</button>`,
  );
}
function moveDaySheet(k, id) {
  lpSheet(
    `<div class="lp-sheet-top"><p class="lp-sheet-t">${ht("Move to which day?", "В какой день перенести?")}</p><button class="lp-x" data-sheet-close aria-label="${ht("Cancel", "Отмена")}">✕</button></div>${state.plan
      .map(
        (d, j) =>
          `<button class="lp-act lp-dayopt" ${j === k ? "disabled" : `data-move-to="${j}" data-move-from="${k}" data-move-pid="${id}"`}><i style="background:${dayColor(j)}"></i><span>${escapeHtml(dayPill(j))}<small>${escapeHtml(ruDayTitle(d.title))}</small></span>${j === k ? `<em>${ht("currently here", "сейчас здесь")}</em>` : ""}</button>`,
      )
      .join("")}`,
  );
}
const ADD_IDS = () => [...PICK_PLACE_IDS, ...PICK_FOOD_IDS];
function addPlaceSheet(k) {
  const used = new Set(state.plan.flatMap((d) => d.stops));
  const tab = haiq.addTab || "sight";
  const pool = (tab === "sight" ? PICK_PLACE_IDS : PICK_FOOD_IDS)
    .map(getEntityById)
    .filter((e) => e && !used.has(e.id));
  const left = ADD_IDS().filter((id) => !used.has(id)).length;
  lpSheet(
    `<div class="lp-sheet-top"><p class="lp-sheet-t">${ht("Add to", "Добавить в")} ${escapeHtml(dayPill(k))}</p><button class="lp-x" data-sheet-close aria-label="${ht("Cancel", "Отмена")}">✕</button></div>${
      left
        ? `<div class="lp-tabs"><button class="${tab === "sight" ? "on" : ""}" data-add-tab="sight" data-add-tab-day="${k}">${ht("Sights", "Места")}</button><button class="${tab === "food" ? "on" : ""}" data-add-tab="food" data-add-tab-day="${k}">${ht("Food", "Еда")}</button></div><div class="lp-grid">${pool.map((e) => placeTile(e, false, `data-add-pick="${e.id}" data-add-pick-day="${k}"`, "＋")).join("") || `<p class="lp-none">${ht("All of these are already in your plan", "Все эти места уже в плане")}</p>`}</div>`
        : `<p class="lp-none">${ht("All places are already in your plan", "Все места уже в вашем плане")}</p>`
    }`,
    true,
  );
}
// A place tile: photo + name always visible; ⓘ opens the place card.
function placeTile(e, on, attrs, badge) {
  return `<div class="lp-tile${on ? " on" : ""}"><button class="lp-tile-main" ${attrs} aria-pressed="${on}"><span class="lp-tile-ph">${img(e)}<em>${on ? "✓" : badge}</em></span><b>${escapeHtml(placeLabel(e))}</b><small>${escapeHtml(entityDesc(e))}</small></button><button class="lp-info detail-button" data-id="${e.id}" aria-label="${ht("About this place", "Об этом месте")}">i</button></div>`;
}
// Toast with Undo
function planSnapshot() {
  return state.plan.map((d) => [...d.stops]);
}
function planToast(msg, snap) {
  $(".lp-toast")?.remove();
  clearTimeout(haiq.toastTimer);
  haiq.undoSnap = snap;
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="lp-toast" role="status"><span>${escapeHtml(msg)}</span><button data-plan-undo>${ht("Undo", "Отменить")}</button></div>`,
  );
  haiq.toastTimer = setTimeout(() => $(".lp-toast")?.remove(), 4500);
}
function afterPlanEdit(dayIdx, flashId) {
  state.userBuilt = true;
  persistTrip();
  if (dayIdx != null) {
    haiq.planDay = dayIdx;
    haiq.planTab = "day";
  }
  haiq.flashId = flashId || null;
  clearTimeout(haiq.flashTimer);
  if (flashId) haiq.flashTimer = setTimeout(() => (haiq.flashId = null), 2000);
  renderHaiqPlan();
  localizeHaiq();
  if (flashId)
    $(`.lp-stop[data-stop-id="${flashId}"]`)?.scrollIntoView({
      block: "center",
      behavior: "smooth",
    });
}
document.addEventListener(
  "click",
  (ev) => {
    const b = ev.target.closest(
      "[data-stop-menu],[data-sheet-move],[data-sheet-del],[data-sheet-close],[data-move-to],[data-add-day],[data-add-tab],[data-add-pick],[data-plan-undo],[data-wiz-tab],[data-wiz-popular],[data-plan-share],[data-plan-ara],[data-ara-q],[data-stay-hide],[data-map-open],[data-map-close]",
    );
    if (!b) return;
    if (b.hasAttribute("data-sheet-close") && b.classList.contains("lp-sheet") && ev.target !== b)
      return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const d = b.dataset;
    if (d.stopMenu != null) return stopMenuSheet(Number(d.stopMenu), d.stopPid);
    if (b.hasAttribute("data-plan-share")) return sharePlan();
    if (b.hasAttribute("data-plan-ara")) return openAraFromPlan();
    if (d.araQ) {
      $("#chatInput").value = d.araQ;
      b.closest(".lp-ara-qs")?.remove();
      return $("#chatForm").requestSubmit();
    }
    if (b.hasAttribute("data-stay-hide")) {
      haiq.hideStay = true;
      return b.closest(".lp-stay")?.remove();
    }
    if (b.hasAttribute("data-map-open")) return openPlanMap();
    if (b.hasAttribute("data-map-close")) return closePlanMap();
    if (d.sheetMove != null) return moveDaySheet(Number(d.sheetMove), d.sheetPid);
    if (d.sheetDel != null) {
      const snap = planSnapshot();
      const k = Number(d.sheetDel);
      state.plan[k].stops = state.plan[k].stops.filter((x) => x !== d.sheetPid);
      closeLpSheet();
      afterPlanEdit(null);
      return planToast(ht("Removed", "Удалено"), snap);
    }
    if (d.moveTo != null) {
      const snap = planSnapshot();
      const to = Number(d.moveTo);
      const id = d.movePid;
      state.plan.forEach((x) => (x.stops = x.stops.filter((s) => s !== id)));
      state.plan[to].stops.push(id);
      closeLpSheet();
      afterPlanEdit(to, id);
      return planToast(ht(`Moved to Day ${to + 1}`, `Перенесено в День ${to + 1}`), snap);
    }
    if (d.addDay != null) {
      haiq.addTab = "sight";
      return addPlaceSheet(Number(d.addDay));
    }
    if (d.addTab) {
      haiq.addTab = d.addTab;
      return addPlaceSheet(Number(d.addTabDay));
    }
    if (d.addPick) {
      const snap = planSnapshot();
      const k = Number(d.addPickDay);
      const id = d.addPick;
      state.plan.forEach((x) => (x.stops = x.stops.filter((s) => s !== id)));
      state.plan[k].stops.push(id);
      closeLpSheet();
      afterPlanEdit(k, id);
      return planToast(ht("Added", "Добавлено"), snap);
    }
    if (b.hasAttribute("data-plan-undo")) {
      const snap = haiq.undoSnap;
      $(".lp-toast")?.remove();
      if (!snap) return;
      state.plan.forEach((x, k) => (x.stops = snap[k] || []));
      haiq.undoSnap = null;
      return afterPlanEdit(null);
    }
    if (b.hasAttribute("data-sheet-close")) return closeLpSheet();
    if (d.wizTab) {
      haiq.wizTab = d.wizTab;
      return renderPlanner();
    }
    if (b.hasAttribute("data-wiz-popular")) {
      state.planner.anchors = [...POPULAR_IDS];
      return renderPlanner();
    }
  },
  true,
);
// Full-screen map; the close button sits below the notch (safe area).
function openPlanMap() {
  closePlanMap();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="plan-map-full" role="dialog" aria-modal="true" aria-label="${ht("Map", "Карта")}"><div id="planMap" class="wl-map"></div><button class="plan-map-close" data-map-close aria-label="${ht("Close map", "Закрыть карту")}">✕</button></div>`,
  );
  renderPlanMapOnly();
}
function closePlanMap() {
  document.querySelectorAll(".plan-map-full").forEach((x) => x.remove());
  haiq.planMap?.remove();
  haiq.planMap = null;
}
function renderPlanMapOnly() {
  const n = state.plan.length;
  const i = Math.min(haiq.planDay ?? currentDayIndex(), n - 1);
  if (planViewMode(n) === "overview") drawTripMap();
  else drawPlanMap(dayPlan(state.plan[i]), dayColor(i));
}
// Drag a stop up/down by its handle (within one day)
document.addEventListener("pointerdown", (ev) => {
  const g = ev.target.closest("[data-grip]");
  if (!g) return;
  const [k, j] = g.dataset.grip.split(":").map(Number);
  const geo = () => state.plan[k].stops.filter((id) => isGeo(getEntityById(id)));
  let idx = j;
  let y0 = ev.clientY;
  g.setPointerCapture(ev.pointerId);
  g.closest(".lp-stop").classList.add("drag");
  const move = (e2) => {
    const dy = e2.clientY - y0;
    const list = geo();
    const to = dy > 64 && idx < list.length - 1 ? idx + 1 : dy < -64 && idx > 0 ? idx - 1 : idx;
    if (to === idx) return;
    const id = list[idx];
    const other = list[to];
    const s = state.plan[k].stops;
    const a = s.indexOf(id);
    const c = s.indexOf(other);
    [s[a], s[c]] = [s[c], s[a]];
    idx = to;
    y0 = e2.clientY;
    haiq.flashId = null;
    renderHaiqPlan();
    $(`.lp-stop[data-stop-id="${id}"]`)?.classList.add("drag");
  };
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    state.userBuilt = true;
    persistTrip();
    renderHaiqPlan();
    localizeHaiq();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
});
// Place card: "+ Add to plan" opens a day picker (like Wanderlog), instead of a silent "Save".
function planPickSheet(id) {
  const e = getEntityById(id);
  if (!e || !state.plan.length) return "";
  const colors = ["#6E1B2D", "#B45309", "#1F4E79", "#3F7A55", "#7C5CBF", "#0E7490", "#9D174D"];
  return `<div class="pick-sheet" role="dialog" aria-label="${ht("Add to plan", "Добавить в план")}"><div class="pick-card"><div class="pick-head"><button class="bw-back" data-pick-close>‹ ${ht("Back", "Назад")}</button><b>${ht("Move", "Перенести")} «${escapeHtml((haiq.lang === "ru" && ruWords[shortName(e)]) || shortName(e))}»</b><span></span></div><p class="pick-label">${ht("To which day", "В какой день")}</p>${state.plan
    .map((d, k) => {
      const has = d.stops.includes(id);
      return `<button class="pick-day" ${has ? "disabled" : `data-pick-day="${k}" data-pick-id="${id}"`}><i style="background:${colors[k % colors.length]}"></i><span><b>${escapeHtml(planDateLabel(k, true))}</b><small>${tripStart() ? `${ht(`Day ${k + 1}`, `День ${k + 1}`)} · ` : ""}${escapeHtml(ruDayTitle(d.title))}</small></span>${has ? `<em>✓ ${ht("already there", "уже в этом дне")}</em>` : ""}</button>`;
    })
    .join(
      "",
    )}<p class="pick-label">${ht("Or", "Или")}</p><button class="pick-day" data-save="${id}"><i class="pick-save">${ico("save")}</i><span><b class="no-cap">${isSaved(id) ? ht("Remove from saved", "Убрать из сохранённого") : ht("Save for later", "Сохранить на потом")}</b></span></button></div></div>`;
}
renderMyTrip = renderHaiqPlan;

/* ---------- Build a trip: 4 short steps (dates → where → places → Arev builds) ---------- */
// Answers from the first-launch questions seed the planner once.
function seedPlannerFromPrefs() {
  if (state.userBuilt || haiq.seeded) return;
  haiq.seeded = true;
  const prefs = readStored("haiq-prefs", null);
  if (!prefs) return;
  const group = { solo: "solo", couple: "couple", friends: "friends", family: "family" }[prefs.who];
  if (group) state.planner.group = group;
  const map = {
    history: ["history"],
    food: ["food", "wine"],
    nature: ["nature"],
    shows: ["nightlife"],
    night: ["nightlife"],
    shopping: [],
  };
  const ints = [...new Set((prefs.likes || []).flatMap((l) => map[l] || []))].filter(
    (x) => interestToTags[x],
  );
  if (ints.length) state.planner.interests = ints;
  const days = { "1-2": 2, "3-5": 5, week: 7, local: 3 }[prefs.days];
  if (days) state.planner.days = days;
}
function wizCalendar(p) {
  const loc = haiq.lang === "ru" ? "ru-RU" : "en-GB";
  const today = armeniaToday();
  const base =
    haiq.calMonth || (p.startDate ? p.startDate.slice(0, 7) : today.toISOString().slice(0, 7));
  const [y, m] = base.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const start = p.startDate ? Date.parse(p.startDate + "T00:00:00Z") : null;
  const end = start != null ? start + (p.days - 1) * 86400000 : null;
  const cells = [];
  for (let k = 0; k < lead; k++) cells.push("<span></span>");
  for (let d = 1; d <= daysIn; d++) {
    const t = Date.UTC(y, m - 1, d);
    const iso = new Date(t).toISOString().slice(0, 10);
    const past = t < today.getTime();
    const inR = start != null && t >= start && t <= end;
    const cls = [
      inR ? "in" : "",
      t === start ? "s" : "",
      t === end ? "e" : "",
      past ? "past" : "",
    ].join(" ");
    cells.push(
      `<button class="${cls}" ${past ? "disabled" : `data-cal-day="${iso}"`}>${d}</button>`,
    );
  }
  const wd =
    haiq.lang === "ru"
      ? ["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"]
      : ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
  const title = `${first.toLocaleDateString(loc, { month: "long", timeZone: "UTC" })} ${y}`;
  let picked = "";
  if (start != null) {
    const f = (t, o) => new Date(t).toLocaleDateString(loc, { ...o, timeZone: "UTC" });
    picked = `<div class="lux-picked"><div><small>${ht("You picked", "Вы выбрали")}</small><b>${f(start, { day: "numeric", month: "short" })} – ${f(end, { day: "numeric", month: "long" })} · ${p.days} ${ht(p.days === 1 ? "day" : "days", p.days === 1 ? "день" : p.days < 5 ? "дня" : "дней")}</b></div><span>${ht("Tap a date to change", "Нажмите дату, чтобы изменить")}</span></div>`;
  }
  return `<div class="lux-cal"><div class="lux-cal-head"><b>${title}</b><span><button data-cal-nav="-1" aria-label="‹">‹</button><button data-cal-nav="1" aria-label="›">›</button></span></div><div class="lux-cal-wd">${wd.map((w) => `<span>${w}</span>`).join("")}</div><div class="lux-cal-grid">${cells.join("")}</div></div>${picked || (haiq.newDates ? "" : `<p class="lux-hint">${ht("Tap the first day, then the last (up to 7 days)", "Нажмите первый день, потом последний (до 7 дней)")}</p>`)}`;
}
// "What is this trip about?" — big chips, like Wanderlog's trip preferences.
const TRIP_TOPICS = [
  ["history", ico3d("church"), ["Top sights & history", "Главное и история"]],
  ["food", ico3d("food"), ["Food", "Еда"]],
  ["wine", ico3d("wine"), ["Wine", "Вино"]],
  ["nature", ico3d("mountain"), ["Nature", "Природа"]],
  ["nightlife", ico3d("moon"), ["Evenings & bars", "Вечера и бары"]],
  ["hiking", ico3d("hike"), ["Hiking", "Походы"]],
];
const POPULAR_IDS = [
  "republic-square",
  "cascade-complex",
  "garni-temple",
  "geghard-monastery",
  "khor-virap",
  "sevanavank-lake-sevan",
  "lavash-restaurant",
  "dolmama",
];
const YEREVAN_IDS = new Set(["cascade-complex", "republic-square", "matenadaran"]);
const PICK_PLACE_IDS = [
  "republic-square",
  "cascade-complex",
  "matenadaran",
  "garni-temple",
  "geghard-monastery",
  "khor-virap",
  "noravank",
  "sevanavank-lake-sevan",
  "dilijan-national-park",
  "tatev-monastery",
];
const PICK_FOOD_IDS = [
  "lavash-restaurant",
  "sherep-restaurant",
  "dolmama",
  "tavern-yerevan",
  "in-vino",
  "mirzoyan-library",
  "gouroo-club-garden",
  "crumbs-bread-factory",
];
// Places that match the chosen topics go first.
function pickScore(e, interests) {
  const tags = new Set(interests.flatMap((i) => interestToTags[i] || []));
  return (e.tags || []).filter((t) => tags.has(t)).length;
}
function pickRow(e, on) {
  return `<button class="wl-pick ${on ? "on" : ""}" data-plan-anchor="${e.id}" aria-pressed="${on}">${img(e, "wl-pick-img")}<span class="wl-pick-copy"><b>${escapeHtml(placeLabel(e))}</b><small>${escapeHtml(entityDesc(e))}</small></span><i>${on ? "✓" : ""}</i></button>`;
}
function wizStepHead(step, total) {
  return `<div class="bw-top"><button class="bw-back" data-wiz-back>‹ ${ht("Back", "Назад")}</button><div class="bw-steps">${Array.from({ length: total }, (_, k) => `<span class="${k <= step ? "on" : ""}"></span>`).join("")}</div></div>`;
}
function renderWizard() {
  const root = $("#plannerRoot");
  if (!root) return;
  if (haiq.catalogOpen) return renderCatalog();
  seedPlannerFromPrefs();
  const p = state.planner;
  const step = Math.min(haiq.wiz || 0, 3);
  let body = "";
  let cta = "";
  if (step === 0 && haiq.newDates) {
    body = `<h1>${ht("When does the trip start?", "Когда начнётся поездка?")}</h1><p class="bw-sub">${ht("Tap the first day. Your places stay as they are.", "Нажмите первый день. Места в плане не изменятся.")}</p>${wizCalendar(p)}`;
    cta = `<button class="bw-cta" ${p.startDate ? "data-move-plan" : "disabled"}>${ht("Move my plan", "Перенести план")}</button>`;
  } else if (step === 0) {
    body = `<h1>${ht("When are you in Armenia?", "Когда вы в Армении?")}</h1><p class="bw-sub">${ht("Tap the first day, then the last", "Нажмите первый день, потом последний")}</p>${wizCalendar(p)}`;
    cta = `<button class="bw-cta" data-wiz-next>${ht("Next", "Дальше")}</button><button class="bw-link" data-wiz-nodates>${ht("Not sure about dates yet", "Даты пока не знаю")}</button>`;
  } else if (step === 1) {
    body = `<h1>${ht("What is this trip about?", "О чём будет поездка?")}</h1><p class="bw-sub">${ht("Pick as many as you like", "Можно выбрать несколько")}</p><div class="wl-topics">${TRIP_TOPICS.map(
      ([k, icon, t]) => {
        const on = p.interests.includes(k);
        return `<button class="wl-topic ${on ? "on" : ""}" data-wiz-int="${k}" aria-pressed="${on}"><span>${icon}</span>${ht(t[0], t[1])}</button>`;
      },
    ).join("")}</div>`;
    cta = `<button class="bw-cta" data-wiz-next>${ht("Next", "Дальше")}</button>`;
  } else {
    const tab = haiq.wizTab || "sight";
    const byScore = (ids) =>
      ids
        .map(getEntityById)
        .filter(Boolean)
        .map((e, i) => ({ e, i, sc: pickScore(e, p.interests) }))
        .sort((x, y) => y.sc - x.sc || x.i - y.i)
        .map((x) => x.e);
    const count = (ids) => p.anchors.filter((id) => ids.includes(id)).length;
    const cs = count(PICK_PLACE_IDS);
    const cf = count(PICK_FOOD_IDS);
    const list = byScore(tab === "sight" ? PICK_PLACE_IDS : PICK_FOOD_IDS);
    body = `<h1>${ht("Choose places", "Выберите места")}</h1><p class="bw-sub">${ht("Tap a photo to pick it. Arev puts them into days.", "Нажмите на фото, чтобы выбрать. Арев разложит по дням.")}</p><div class="lp-tabs"><button class="${tab === "sight" ? "on" : ""}" data-wiz-tab="sight">${ht("Sights", "Места")}${cs ? ` (${cs})` : ""}</button><button class="${tab === "food" ? "on" : ""}" data-wiz-tab="food">${ht("Food", "Еда")}${cf ? ` (${cf})` : ""}</button></div><button class="lp-popular" data-wiz-popular>${ht("Select all popular", "Выбрать всё популярное")}</button><div class="lp-grid">${list.map((e) => placeTile(e, p.anchors.includes(e.id), `data-plan-anchor="${e.id}"`, "")).join("")}</div>`;
    const n = p.anchors.length;
    cta = `<button class="bw-cta" ${n ? "data-wiz-next" : "disabled"}>${n ? ht(`${n} selected · Next →`, `Выбрано ${n} · Дальше →`) : ht("Select at least one place", "Выберите хотя бы одно место")}</button>`;
  }
  if (step === 3) {
    const n = p.anchors.length;
    const fill = p.fill !== false;
    body = `<h1>${ht("Build a day-by-day plan?", "Собрать план по дням?")}</h1><p class="bw-sub">${ht("Arev groups your places by area and day. You can change everything later.", "Арев разложит места по районам и дням. Всё можно поменять потом.")}</p><div class="wl-wiz-map"><div id="wizMap"></div><span class="lp-wiz-count">${ht(`${n} places`, `${n} ${n === 1 ? "место" : n < 5 ? "места" : "мест"}`)}</span></div><button class="lux-switch lp-fill${fill ? " on" : ""}" data-wiz-fill aria-pressed="${fill}"><span>${ht("Add more places to fill my days", "Добавить ещё места, чтобы заполнить дни")}</span><i></i></button>`;
    cta = `<button class="bw-cta" data-plan-build>${ico("spark")} ${ht("Arev, build my plan", "Арев, собери план")}</button><button class="bw-link" data-plan-build data-wiz-self>${ht("I'll do it myself", "Сделаю сам")}</button>`;
  }
  root.innerHTML = `<div class="bw">${wizStepHead(step, 4)}${body}<div class="bw-cta-wrap">${cta}</div></div>`;
  if (step === 3) drawWizMap();
}
function drawWizMap() {
  const el = $("#wizMap");
  if (!el) return;
  const ids = state.planner.anchors.length ? state.planner.anchors : PICK_PLACE_IDS.slice(0, 5);
  loadLeaflet()
    .then(() => {
      if (!document.body.contains(el)) return;
      haiq.wizMap?.remove();
      const map = L.map(el, { zoomControl: false, scrollWheelZoom: false, dragging: false });
      haiq.wizMap = map;
      planTiles().addTo(map);
      const pts = ids.map((id) => coords(getEntityById(id))).filter(Boolean);
      pts.forEach((pt) =>
        L.marker([pt.lat, pt.lng], {
          icon: L.divIcon({
            html: "<b></b>",
            className: "plan-dot wiz-dot",
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
        }).addTo(map),
      );
      if (pts.length)
        map.fitBounds(
          pts.map((pt) => [pt.lat, pt.lng]),
          { padding: [30, 30], maxZoom: 13 },
        );
      else map.setView([BASE.lat, BASE.lng], 9);
    })
    .catch(() => {
      el.innerHTML = `<p class="plan-map-off">${ht("Map is unavailable offline", "Карта недоступна без интернета")}</p>`;
    });
}
// "Arev is building your plan" — shown while the plan is assembled (like Wanderlog).
function renderBuilding() {
  const root = $("#plannerRoot");
  const p = state.planner;
  const steps = [
    ht("Creating your trip", "Создаю поездку"),
    ht("Applying your interests", "Учитываю ваши интересы"),
    ht(`Mapping ${p.anchors.length || 5} places`, `Ставлю на карту мест: ${p.anchors.length || 5}`),
    p.fill === false ? null : ht("Filling the gaps", "Заполняю пустые места"),
    ht("Optimising the route", "Строю удобный маршрут"),
  ].filter(Boolean);
  root.innerHTML = `<div class="bw wl-build"><img src="${araSrc()}" alt="" width="72" height="72"><h1>${ht("Arev is building your plan", "Арев собирает ваш план")}</h1><ul>${steps.map((t, k) => `<li style="animation-delay:${k * 0.45}s"><i style="animation-delay:${k * 0.45 + 0.35}s">✓</i>${t}</li>`).join("")}</ul></div>`;
}
// Every place the person picked must end up in the plan, on the day where it fits best.
function placeMissingAnchors() {
  const inPlan = new Set(state.plan.flatMap((d) => d.stops));
  state.planner.anchors
    .filter((id) => !inPlan.has(id))
    .forEach((id) => {
      const ent = getEntityById(id);
      if (!ent || !coords(ent) || !state.plan.length) return;
      let best = null;
      state.plan.forEach((day, k) => {
        const ins = insertionFor(ent, day);
        if (ins && (!best || ins.extra < best.extra)) best = { k, pos: ins.pos, extra: ins.extra };
      });
      const day = state.plan[best.k];
      day.stops = previewIds(day, { kind: "add", id, pos: best.pos });
      day.estimatedCost = estimateDailyCost(day, currentInputs());
    });
}
document.addEventListener("input", (e) => {
  if (!e.target.matches("[data-near-q]")) return;
  haiq.nearQ = e.target.value.trim();
  haiq.placesN = 0;
  $("#exploreRoot").classList.toggle("searching", !!haiq.nearQ);
  // Only the list changes, so the keyboard and the cursor stay where they are.
  const id = haiq.explore || "near";
  $("#exploreRoot .explore-body").innerHTML = exploreBody(
    id,
    `${id}:${haiq.lang}`,
    EXPLORE.find((c) => c[0] === id),
  );
});
document.addEventListener("change", (e) => {
  if (!e.target.matches("[data-place-city]")) return;
  const c = PLACE_CITIES.find((x) => x[0] === e.target.value);
  if (!c) return;
  haiq.city = c[0];
  haiq.geo = { lat: c[3], lng: c[4], center: true, city: c[0] };
  haiq.placesN = 0;
  repaintPlaces();
});
document.addEventListener("input", (e) => {
  if (!e.target.matches("[data-catalog-q]")) return;
  haiq.catalogQ = e.target.value;
  const pos = e.target.selectionStart;
  renderCatalog();
  localizeHaiq();
  const inp = $("[data-catalog-q]");
  inp.focus();
  inp.setSelectionRange(pos, pos);
});
// "Build my plan" from picked places only: group by area (like the Lovable prototype).
// Yerevan places together, Garni+Geghard, Khor Virap+Noravank, Sevan+Dilijan, Tatev alone;
// max 4 sights a day, a food place at lunch on Yerevan days, free days at the end.
function buildPickedPlan() {
  const inputs = getPlannerInputs();
  const n = Math.max(1, Math.min(7, inputs.days || state.plan.length || 1));
  const cl = (id) => tripClusters.find((c) => c.id === id);
  const AREA = ["yerevan", "garni-geghard", "ararat-vayots-dzor", "sevan-dilijan", "tatev-syunik"];
  const areaOf = (id) => AREA.slice(1).find((a) => cl(a)?.baseStops.includes(id)) || "yerevan";
  const ids = [...new Set(state.planner.anchors)].filter((id) => getEntityById(id));
  const food = ids.filter((id) => PICK_FOOD_IDS.includes(id));
  const sights = ids.filter((id) => !PICK_FOOD_IDS.includes(id));
  let buckets = [];
  AREA.forEach((a) => {
    const list = sights.filter((id) => areaOf(id) === a);
    const size = a === "tatev-syunik" ? 1 : 4;
    for (let i = 0; i < list.length; i += size)
      buckets.push({ area: a, sights: list.slice(i, i + size), food: [] });
  });
  if (!buckets.length && food.length) buckets.push({ area: "yerevan", sights: [], food: [] });
  while (buckets.length > n) {
    let best = null;
    for (let i = 0; i < buckets.length; i++)
      for (let j = i + 1; j < buckets.length; j++) {
        const t = buckets[i].area === "tatev-syunik" || buckets[j].area === "tatev-syunik";
        const sc = (t ? 100 : 0) + buckets[i].sights.length + buckets[j].sights.length;
        if (!best || sc < best.sc) best = { i, j, sc };
      }
    buckets[best.i].sights.push(...buckets[best.j].sights);
    buckets.splice(best.j, 1);
  }
  const rest = [...food];
  // Every food place we suggest is in Yerevan. Lunch and dinner go to Yerevan days first,
  // then to a free day; only what is left becomes dinner after a day trip.
  const city = buckets.filter((b) => b.area === "yerevan" && b.sights.length);
  [1, 2].forEach((max) =>
    city.forEach((b) => {
      // A second meal only when there is enough to see between the two.
      if (rest.length && b.food.length < max && b.sights.length >= max * 2 - 1)
        b.food.push(rest.shift());
    }),
  );
  while (rest.length && buckets.length && buckets.length < n)
    buckets.push({ area: "yerevan", sights: [], food: rest.splice(0, 2) });
  while (rest.length && buckets.length) {
    const t =
      [...buckets]
        .filter((b) => b.area !== "tatev-syunik")
        .sort((x, y) => x.food.length - y.food.length || x.sights.length - y.sights.length)[0] ||
      buckets[0];
    t.food.push(rest.shift());
  }
  let yerevanDays = 0;
  const days = buckets.map((b) => {
    const st = [...b.sights];
    if (b.food.length) {
      // Out of town there is no going back to Yerevan for lunch: food is the last stop.
      const outOfTown = b.sights.some((id) => areaOf(id) !== "yerevan");
      const at = st.length >= 2 && !outOfTown ? 2 : st.length;
      st.splice(at, 0, b.food[0]);
      st.push(...b.food.slice(1));
    }
    const cid =
      b.area !== "yerevan"
        ? b.area
        : b.sights.length
          ? yerevanDays++
            ? "yerevan-free"
            : "yerevan-arrival"
          : "yerevan-food";
    return { cluster: cl(cid), stops: st };
  });
  while (days.length < n) days.push({ cluster: cl("yerevan-free"), stops: [] });
  return days.map(({ cluster, stops }) => {
    const day = {
      clusterId: cluster.id,
      title: cluster.title,
      region: cluster.region,
      note: cluster.note,
      driveLevel: cluster.driveLevel,
      transportNote:
        cluster.driveLevel !== "none" ? "Tour/driver recommended" : "Walk/taxi within Yerevan",
      stops,
    };
    day.estimatedCost = estimateDailyCost(day, inputs);
    return day;
  });
}
// "Fill my days": each day with fewer than 3 places gets the nearest unused places (max 4 a day).
function fillThinDays() {
  const used = new Set(state.plan.flatMap((d) => d.stops));
  const usedClusters = new Set(state.plan.map((d) => d.clusterId));
  state.plan.forEach((d) => {
    const want = 3 - d.stops.filter((id) => isGeo(getEntityById(id))).length;
    if (want <= 0) return;
    let added = 0;
    // First pass: at most one food place a day; second pass: lunch and dinner, never three in a row
    const foods = () => d.stops.filter((id) => PICK_FOOD_IDS.includes(id)).length;
    [1, 2].forEach((maxFood) =>
      recommendFor(d, used, true).forEach((e) => {
        if (added >= want) return;
        if (PICK_FOOD_IDS.includes(e.id) && foods() >= maxFood) return;
        d.stops.push(e.id);
        used.add(e.id);
        added++;
      }),
    );
    // A filled "free day" becomes a named Yerevan day
    if (d.clusterId === "yerevan-free" && d.stops.length) {
      const c = ["yerevan-arrival", "yerevan-food"]
        .map((id) => tripClusters.find((x) => x.id === id))
        .find((x) => x && !usedClusters.has(x.id));
      if (c) {
        usedClusters.add(c.id);
        Object.assign(d, { clusterId: c.id, title: c.title, region: c.region, note: c.note });
      }
    }
  });
}
// Places not yet in the plan, nearest to this day first (an empty day: its own area, else Yerevan).
function recommendFor(day, used = new Set(state.plan.flatMap((d) => d.stops)), strict = false) {
  const own = tripClusters.find((c) => c.id === day.clusterId);
  // Same-area places first (Khor Virap for the Noravank day), then the nearest ones
  const sameArea = (own?.baseStops || [])
    .map(getEntityById)
    .filter(
      (e) =>
        e && !used.has(e.id) && coords(e) && PICK_PLACE_IDS.concat(PICK_FOOD_IDS).includes(e.id),
    );
  const pts = day.stops.map((id) => coords(getEntityById(id))).filter(Boolean);
  if (!pts.length && own)
    own.baseStops.forEach((id) => coords(getEntityById(id)) && pts.push(coords(getEntityById(id))));
  const c = pts.length
    ? {
        lat: pts.reduce((a, q) => a + q.lat, 0) / pts.length,
        lng: pts.reduce((a, q) => a + q.lng, 0) / pts.length,
      }
    : BASE;
  const hasFood = day.stops.some((id) => PICK_FOOD_IDS.includes(id));
  const inCity = haversine(c, BASE) < 8;
  const near = [...PICK_PLACE_IDS, ...PICK_FOOD_IDS]
    .map(getEntityById)
    .filter((e) => e && !used.has(e.id) && coords(e) && !sameArea.includes(e))
    // When filling automatically, food goes only into Yerevan days
    .filter((e) => !strict || inCity || !PICK_FOOD_IDS.includes(e.id))
    // ...and a day trip is not padded with a museum back in Yerevan (or the other way round)
    .filter((e) => !strict || haversine(coords(e), BASE) < 8 === inCity)
    .map((e) => ({ e, km: haversine(c, coords(e)) }))
    .filter((x) => x.km < (strict ? 25 : 60))
    .map((x) => ({ ...x, d: x.km + (PICK_FOOD_IDS.includes(x.e.id) && hasFood ? 25 : 0) }))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.e);
  return [...sameArea, ...near];
}
// Before the main "build" handler runs: the region follows the picked places; "I'll do it myself" keeps only them.
document.addEventListener(
  "click",
  (e) => {
    const t = e.target.closest("[data-plan-build]");
    if (!t) return;
    const a = state.planner.anchors;
    if (t.hasAttribute("data-wiz-self")) state.planner.fill = false;
    else if (state.planner.fill !== false || !a.length) state.planner.fill = true;
    state.planner.region = a.some(
      (id) => id === "tatev-monastery" || id === "dilijan-national-park",
    )
      ? "all"
      : a.length && a.every((id) => YEREVAN_IDS.has(id) || PICK_FOOD_IDS.includes(id))
        ? "yerevan"
        : "daytrips";
  },
  true,
);
/* ---------- Catalog: "What to see" (like Mindtrip) ---------- */
function catalogCard(e) {
  const mine = state.userBuilt;
  const inDay = mine ? state.plan.findIndex((d) => d.stops.includes(e.id)) : -1;
  const picked = !mine && state.planner.anchors.includes(e.id);
  const from = coords(e);
  const near = from && haversine(BASE, from) < 6;
  const drive =
    from && !near
      ? `${ico("car")} ≈ ${fmtDurL(legMinutes(BASE, from))}`
      : `${ico("walk")} ${ht("in the centre", "центр")}`;
  const btn =
    inDay >= 0
      ? `<span class="ct-in">✓ ${ht(`Day ${inDay + 1}`, `День ${inDay + 1}`)}</span>`
      : picked
        ? `<span class="ct-in">✓ ${ht("Picked", "Выбрано")}</span>`
        : `<span class="ct-add">＋ ${ht("Add", "В план")}</span>`;
  return `<div class="ct-card"><button class="ct-photo" data-quick-add="${e.id}" aria-label="${ht("Add to plan", "В план")}">${img(e, "")}${btn}</button><button class="ct-copy detail-button" data-id="${e.id}"><b>${escapeHtml(placeLabel(e))}</b><small>${drive}${e.estimatedPrice === "Free" ? ` · ${ht("free", "бесплатно")}` : ""}</small></button></div>`;
}
// One tap: Arev puts the place into the day where it adds the least travel (or the day the person opened).
function quickAdd(id) {
  const ent = getEntityById(id);
  if (!ent) return null;
  let best = null;
  state.plan.forEach((day, k) => {
    if (haiq.catalogDay != null && k !== haiq.catalogDay) return;
    const ins = coords(ent) ? insertionFor(ent, day) : { pos: dayPlan(day).stops.length, extra: 0 };
    if (ins && (!best || ins.extra < best.extra)) best = { k, pos: ins.pos, extra: ins.extra };
  });
  if (!best) return null;
  const day = state.plan[best.k];
  day.stops = previewIds(day, { kind: "add", id, pos: best.pos });
  day.estimatedCost = estimateDailyCost(day, currentInputs());
  state.saved = state.saved.filter((x) => x !== id);
  persistSaved();
  persistTrip();
  return best.k;
}
function showAddedBar(id, k) {
  $(".added-bar")?.remove();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="added-bar" role="status"><span>✓ ${ht(`Added to Day ${k + 1}`, `Добавлено в день ${k + 1}`)}</span><button data-pick-open="${id}">${ht("Change", "Изменить")}</button></div>`,
  );
  clearTimeout(showAddedBar.t);
  showAddedBar.t = setTimeout(() => $(".added-bar")?.remove(), 4000);
}
function renderCatalog() {
  const root = $("#plannerRoot");
  const qy = (haiq.catalogQ || "").toLowerCase();
  const tab = haiq.catalogTab || "all";
  const match = (e) =>
    !qy ||
    `${e.name} ${shortName(e)} ${ruWords[shortName(e)] || ""} ${entityDesc(e)} ${e.cityRegion}`
      .toLowerCase()
      .includes(qy);
  const list = (ids) => ids.map(getEntityById).filter((e) => e && match(e));
  const sights = list([
    "khor-virap",
    "geghard-monastery",
    "garni-temple",
    "noravank",
    "sevanavank-lake-sevan",
    "dilijan-national-park",
    "tatev-monastery",
  ]);
  const city = list(["cascade-complex", "republic-square", "matenadaran"]);
  const food = list([
    "lavash-restaurant",
    "dolmama",
    "sherep-restaurant",
    "tavern-yerevan",
    "in-vino",
    "mirzoyan-library",
    "gouroo-club-garden",
    "crumbs-bread-factory",
  ]);
  const row = (title, items) =>
    items.length
      ? `<h2 class="ct-h">${title}</h2><div class="ct-row">${items.map(catalogCard).join("")}</div>`
      : "";
  const sections =
    (tab === "all" || tab === "places"
      ? row(ht("Must-see outside Yerevan", "Главное за городом"), sights) +
        row(ht("Yerevan on foot", "Ереван пешком"), city)
      : "") + (tab === "all" || tab === "food" ? row(ht("Food & wine", "Еда и вино"), food) : "");
  const count = new Set(state.plan.flatMap((d) => d.stops.filter((id) => isGeo(getEntityById(id)))))
    .size;
  root.innerHTML = `<div class="bw ct"><div class="bw-top"><button class="bw-back" data-catalog-close aria-label="${ht("Back", "Назад")}">‹</button><b class="ct-title">${haiq.catalogDay != null && state.userBuilt ? ht(`Add to Day ${haiq.catalogDay + 1}`, `Добавить в день ${haiq.catalogDay + 1}`) : ht("What to see", "Что посмотреть")}</b></div>
    <label class="ct-search">${ico("search")}<input type="search" data-catalog-q value="${escapeHtml(haiq.catalogQ || "")}" placeholder="${ht("Monasteries, wine, Sevan…", "Монастыри, вино, Севан…")}"></label>
    <h1 class="ct-country">${ht("Armenia", "Армения")}</h1>
    <div class="ct-tabs">${[
      ["all", ht("For you", "Для вас")],
      ["places", ht("Places", "Места")],
      ["food", ht("Food", "Еда")],
    ]
      .map(
        ([k, t]) =>
          `<button class="${tab === k ? "on" : ""}" data-catalog-tab="${k}">${t}</button>`,
      )
      .join("")}</div>
    ${sections || `<p class="bw-sub">${ht("Nothing found.", "Ничего не нашлось.")}</p>`}
    ${
      state.userBuilt
        ? `<div class="ct-bar"><span>${ht("In plan", "В плане")} <b>${count}</b> ${ht("places", "мест")} · ${state.plan.length} ${ht("days", "дн.")}</span><button data-catalog-close>${ht("Open plan", "Открыть план")}</button></div>`
        : `<div class="ct-bar"><span>${ht("Picked", "Выбрано")} <b>${state.planner.anchors.length}</b> ${ht("places", "мест")}</span><button data-catalog-build>${ht("Build my plan", "Собрать план")}</button></div>`
    }</div>`;
}
// Full-screen modes: the wizard and the plan hero hide the app header.
function syncLuxMode() {
  const active = $(".screen.active")?.id;
  const wiz = active === "plannerScreen";
  document.documentElement.classList.toggle("wiz-mode", wiz);
  document.documentElement.classList.toggle(
    "hero-mode",
    active === "tripScreen" && state.plan.length > 0,
  );
}

renderToday = renderHaiqToday;
// Book sections inside the app: [id, icon, EN, RU, [partner EN, RU, URL] | null]
const BOOK_SECTIONS = [
  ["tours", "tours", "Tours", "Туры", null],
  [
    "hotels",
    "hotel",
    "Hotels",
    "Отели",
    [
      "Dates and prices on Booking",
      "Даты и цены на Booking",
      "https://www.booking.com/searchresults.html?ss=Armenia",
    ],
  ],
  ["ski", "ski", "Mountains", "Горы", null],
  ["winetours", "winery", "Wineries", "Винодельни", null],
  ["spa", "spa", "Spa", "Спа", null],
  [
    "theatre",
    "ticket",
    "Events",
    "Билеты",
    ["Tickets on Tomsarkgh", "Билеты на Tomsarkgh", "https://www.tomsarkgh.am/"],
  ],
  ["sky", "active", "Active", "Активно", null],
  [
    "cars",
    "car",
    "Cars",
    "Авто",
    [
      "Compare prices on Localrent",
      "Сравнить цены на Localrent",
      "https://localrent.com/en/armenia/yerevan/",
    ],
  ],
];
function bookTilesHtml() {
  return `<div class="pl-tiles bk-tiles">${BOOK_SECTIONS.map(([id, icon, en, ru]) => `<button class="pl-tile" data-book-open="${id}"><span class="pl-ic tone-${icon}" aria-hidden="true">${ico3d(icon)}</span><b>${ht(en, ru)}</b></button>`).join("")}</div>`;
}
// Facts: armenia.travel (skiing, snowboarding, cafés), spyur.am (phone, village), sputnik8 (gondolas, rental).
function mylerCardHtml(ru, more = true) {
  return `<article class="ml-card"><span class="ml-ico" aria-hidden="true">${ico3d("ski")}</span><p>${ht("Winter in the mountains", "Зима в горах")}</p><h2>MyLer Mountain Resort</h2><p class="ml-txt">${ht("Ski resort near Aparan, in Yeghipatrush: gondolas, skis and snowboards, cafés.", "Горнолыжный курорт у Апарана, в Египатруше: канатки, лыжи и сноуборд, кафе.")}</p><div class="ml-act">${
    ru
      ? `<a class="main" href="${MORE_TOURS.find((t) => t[0] === "ski")[4]}" target="_blank" rel="noreferrer">Тур из Еревана ↗</a><a href="https://myler.am/" target="_blank" rel="noreferrer">Сайт</a>`
      : `<a class="main" href="https://myler.am/" target="_blank" rel="noreferrer">Resort website ↗</a>`
  }<a href="tel:+37412717717" aria-label="${ht("Call MyLer", "Позвонить в MyLer")}">${ico("phone")}</a></div>${more ? `<button class="ml-more" data-book-open="ski">${ht("All ski places and ropeways", "Все горы и канатки")} ›</button>` : ""}</article>`;
}
function renderBookView(id, ru) {
  const [, , en, rus, partner] = BOOK_SECTIONS.find((x) => x[0] === id) || BOOK_SECTIONS[0];
  const title =
    id === "tours"
      ? ht("All tours", "Все туры")
      : id === "ski"
        ? ht("Mountains & snow", "Горы и снег")
        : ht(en, rus);
  const f = haiq.tourFilter || "all";
  const body =
    id === "tours"
      ? `<div class="explore-chips" role="tablist">${TOUR_FILTERS.map(([k, e, r]) => `<button class="explore-chip ${k === f ? "active" : ""}" role="tab" aria-selected="${k === f}" data-tour-filter="${k}">${ht(e, r)}</button>`).join("")}</div><div class="at-list">${allToursHtml(f, ru) || `<p class="explore-empty">${ht("Nothing here yet.", "Здесь пока пусто.")}</p>`}</div>${f === "all" ? `<h2 class="bk-h2">${ht("Tour companies in Armenia", "Турфирмы в Армении")}</h2><p class="pl-note">${ht("Call them directly and ask for a tour for your dates.", "Можно позвонить напрямую и спросить тур на ваши даты.")}</p>${placeListHtml("agencies")}` : ""}`
      : `${partner ? `<a class="pl-partner" href="${partner[2]}" target="_blank" rel="noreferrer">${ht(partner[0], partner[1])} ↗</a>` : ""}${id === "ski" ? `${mylerCardHtml(ru, false)}<h2 class="bk-h2">${ht("Trips", "Поездки")}</h2><div class="at-list">${allToursHtml("winter", ru)}</div><h2 class="bk-h2">${ht("Resorts and ropeways", "Курорты и канатки")}</h2>` : ""}<div class="pl-bar">${cityPickerHtml()}</div>${placeListHtml(id, { booking: id === "hotels" })}`;
  $("#dealsRoot").innerHTML =
    `<button class="pl-back" data-book-open="">${ico("back")}${ht("Book", "Бронь")}</button><header class="screen-head"><h1 class="display-sm">${title}</h1></header>${body}<p class="mock-note">${ht("Gnanq takes no payment. Prices, payment and cancellation are on the partner site.", "Gnanq не принимает оплату. Цены, оплата и отмена — на сайте партнёра.")}</p>${placesNoteHtml()}`;
  const chips = $("#dealsRoot .explore-chips");
  const on = chips?.querySelector(".active");
  if (on) chips.scrollLeft = Math.max(0, on.offsetLeft - 24);
  localizeHaiq();
}
// Book: real partner sites. The traveller pays there; Gnanq takes no payment.
function renderHaiqBook() {
  const ph = (id) => {
    const e = getEntityById(id);
    return e ? img(e, "") : "";
  };
  const ru = haiq.lang === "ru";
  if (haiq.bookView) return renderBookView(haiq.bookView, ru);
  const tourRows = BOOK_ROWS.map(([title, ids], r) => {
    const cards = ids.map((i) => tourCardHtml(TOUR_ROUTES[i], ru)).join("");
    if (!cards) return "";
    const all =
      r === 0
        ? `<button class="bk-all" data-book-open="tours">${ht("All tours", "Все туры")} ›</button>`
        : "";
    return `<div class="bk-head"><h2 class="bk-h2">${title[ru ? 1 : 0]}</h2>${all}</div><div class="tour-rail">${cards}</div>`;
  }).join("");
  // Booking link with the trip dates, when the plan has them and they are not over
  const start = isTripComplete() ? null : tripStart();
  const n = state.plan.length;
  const iso = (d) => d.toISOString().slice(0, 10);
  const stayUrl =
    start && n
      ? `https://www.booking.com/searchresults.html?ss=Yerevan&checkin=${iso(start)}&checkout=${iso(new Date(start.getTime() + n * 864e5))}`
      : "https://www.booking.com/searchresults.html?ss=Yerevan";
  // "For your trip": a stay for the plan dates + a tour for the first day out of Yerevan
  const TOUR_FOR = {
    "garni-geghard": 0,
    "sevan-dilijan": 1,
    "ararat-vayots-dzor": 2,
    "tatev-syunik": 3,
  };
  const k = state.userBuilt ? state.plan.findIndex((d) => TOUR_FOR[d.clusterId] != null) : -1;
  const tour = k >= 0 ? TOUR_ROUTES[TOUR_FOR[state.plan[k].clusterId]] : null;
  const mine =
    state.userBuilt && n
      ? `<h2 class="bk-h2">${ht("For your trip", "Для вашей поездки")}</h2><div class="bk-mine">${
          `<a class="bk-mini" href="${stayUrl}" target="_blank" rel="noreferrer"><span class="bk-ic">${ico3d("bed")}</span><b>${ht("Stay", "Жильё")}</b><small>${start ? `${planDateLabel(0, true)} – ${planDateLabel(n - 1, true)}` : ht("Yerevan", "Ереван")}</small></a>` +
          (tour
            ? `<a class="bk-mini" href="${tour[ru ? 4 : 3]}" target="_blank" rel="noreferrer"><span class="bk-ic">${ico3d("compass")}</span><b>${ht(`Tour for day ${k + 1}`, `Тур на день ${k + 1}`)}</b><small>${escapeHtml(tour[1][ru ? 1 : 0])}</small></a>`
            : "") +
          `<a class="bk-mini" href="https://www.airalo.com/armenia-esim" target="_blank" rel="noreferrer"><span class="bk-ic">${ico3d("sim")}</span><b>eSIM</b><small>${ht("internet on arrival", "интернет с прилёта")}</small></a>`
        }</div>`
      : "";
  $("#dealsRoot").innerHTML =
    `<header class="screen-head"><p class="eyebrow">Gnanq · ${ht("BOOK", "БРОНЬ")}</p><h1 class="display-sm">${ht("Book your trip", "Забронировать")}</h1></header>${bookTilesHtml()}${mine}${mylerCardHtml(ru)}${tourRows}<h2 class="bk-h2">${ht("Stay, eSIM, car", "Жильё, eSIM, авто")}</h2><div class="bk-list">` +
    bookRowHtml(
      ph("cascade-complex"),
      ht("Places to stay", "Жильё"),
      ht("Hotels and apartments in Yerevan", "Отели и апартаменты в Ереване"),
      stayUrl,
    ) +
    bookRowHtml(
      `<span class="bk-art bk-esim"><svg viewBox="0 0 64 64" width="40" height="40" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="18" y="6" width="28" height="52" rx="6"/><path d="M27 48h10"/><path d="M24 30c5-5 11-5 16 0M27.5 34c3-3 6-3 9 0"/><circle cx="32" cy="38" r="1.5" fill="#fff"/></svg></span>`,
      ht("eSIM for Armenia", "eSIM для Армении"),
      ht("Mobile internet from the moment you land", "Мобильный интернет сразу после прилёта"),
      "https://www.airalo.com/armenia-esim",
    ) +
    bookRowHtml(
      ph("sevanavank-lake-sevan"),
      ht("Car hire", "Прокат авто"),
      ht("Compare local rental companies", "Сравнить местные прокаты"),
      "https://localrent.com/en/armenia/yerevan/",
    ) +
    `</div><p class="mock-note">${ht("Gnanq takes no payment. Prices, payment and cancellation are on the partner site.", "Gnanq не принимает оплату. Цены, оплата и отмена — на сайте партнёра.")}</p><p class="legal-links">${legalLinksHtml()}</p>`;
  localizeHaiq();
}
renderDeals = renderHaiqBook;
const originalRenderAll = renderAll;
renderAll = function () {
  originalRenderAll();
  localizeHaiq();
};
// Entrance animation: plays once when a tab or category opens, never on a background refresh.
let enterTimer = 0;
function playEnter(id) {
  const el = document.getElementById(id);
  if (!el) return;
  clearTimeout(enterTimer);
  $$(".screen.enter").forEach((x) => x.classList.remove("enter"));
  void el.offsetWidth;
  el.classList.add("enter");
  enterTimer = setTimeout(() => el.classList.remove("enter"), 1200);
}
const originalScreen = openScreen;
openScreen = function (id) {
  if (id === "dealsScreen" && haiq.bookView) {
    haiq.bookView = null;
    renderDeals();
  }
  originalScreen(id);
  playEnter(id);
  if (id === "exploreScreen") renderExploreScreen();
  if (id === "exploreScreen") autoLocate();
  localizeHaiq();
  syncLuxMode();
};
renderPlanner = function () {
  if (state.plannerView === "building") {
    renderBuilding();
    localizeHaiq();
    return syncLuxMode();
  }
  renderWizard();
  localizeHaiq();
  syncLuxMode();
};
const originalMap = renderMap;
renderMap = function (fit = false) {
  originalMap(fit);
  localizeHaiq();
};
const originalDetail = openEntityDetail;
openEntityDetail = function (id) {
  originalDetail(id);
  const ent = getEntityById(id);
  const actions = $("#entityDetail .detail-actions");
  if (
    ent &&
    actions &&
    state.plan.length &&
    ["attractions", "restaurants-cafes"].includes(ent.category)
  ) {
    actions.querySelector("[data-add-to-day]")?.remove();
    const inPlanDay = state.plan.findIndex((d) => d.stops.includes(id));
    actions.insertAdjacentHTML(
      "afterbegin",
      !state.userBuilt
        ? `<button class="btn-primary plan-add-btn" data-wiz-start data-wiz-with="${id}">＋ ${ht("Plan a trip with this place", "Собрать поездку с этим местом")}</button>`
        : inPlanDay >= 0
          ? `<button class="btn-primary plan-add-btn" data-pick-open="${id}">✓ ${ht(`In plan · Day ${inPlanDay + 1}`, `В плане · день ${inPlanDay + 1}`)}</button>`
          : `<button class="btn-primary plan-add-btn" data-pick-open="${id}">＋ ${ht("Add to plan", "В план")}</button>`,
    );
    actions.querySelector("[data-save]")?.remove();
  }
  if (haiq.lang === "ru") {
    const walker = document.createTreeWalker($("#entityDetail"), NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const k = n.textContent.trim();
      if (ruWords[k]) n.textContent = n.textContent.replace(k, ruWords[k]);
      else {
        const t = k
          .replace(/^Day (\d+) · stop (\d+) of (\d+)$/, "День $1 · место $2 из $3")
          .replace(
            /^Arrive (\S+) · (.+) here$/,
            (m, a, b) =>
              `Прибытие ${a} · ${b
                .replace(/(\d+)h (\d+)m/, "$1 ч $2 мин")
                .replace(/(\d+)h/, "$1 ч")
                .replace(/(\d+) min/, "$1 мин")} на месте`,
          )
          .replace(/^(\d+) min from (.+)$/, (m, a, b) =>
            /^Yerevan/.test(b) ? `${a} мин от центра Еревана` : `${a} мин от ${ruWords[b] || b}`,
          )
          .replace(/^Attraction · (.+)$/i, "Место · $1")
          .replace(/^Restaurant · (.+)$/i, "Ресторан · $1")
          .replace(/^Free$/, "Бесплатно")
          .replace(/^(\d+)h$/, "$1 ч")
          .replace(/^(\d+)h (\d+)m$/, "$1 ч $2 мин")
          .replace(/^(\d+) min$/, "$1 мин")
          .replace(/\b(\d+)h (\d+)m\b/g, "$1 ч $2 мин")
          .replace(/\b(\d+)h\b/g, "$1 ч")
          .replace(/Yerevan/g, "Ереван");
        if (t !== k) n.textContent = n.textContent.replace(k, t);
      }
    }
    const why = $("#entityDetail .detail-why");
    if (why && RU_DESC[id]) why.textContent = RU_DESC[id];
  }
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.lang) {
    haiq.lang = b.dataset.lang;
    writeStored("haiq-lang", haiq.lang);
    renderAll();
    $("#chatLog").innerHTML = "";
    addMessage("assistant", araGreeting());
    return;
  }
  // Place card → day picker
  if (b.dataset.pickOpen) {
    document.querySelectorAll(".pick-sheet").forEach((x) => x.remove());
    $(".added-bar")?.remove();
    if (!state.plan.length) return openEntityDetail(b.dataset.pickOpen);
    const host = $("#entityDialog").open ? $("#entityDialog") : document.body;
    host.insertAdjacentHTML("beforeend", planPickSheet(b.dataset.pickOpen));
    return localizeHaiq();
  }
  if (b.hasAttribute("data-pick-close"))
    return document.querySelectorAll(".pick-sheet").forEach((x) => x.remove());
  if (b.dataset.pickDay) {
    const k = Number(b.dataset.pickDay);
    const id = b.dataset.pickId;
    const ent = getEntityById(id);
    const day = state.plan[k];
    if (!ent || !day) return;
    state.plan.forEach((d) => (d.stops = d.stops.filter((x) => x !== id)));
    const pos = coords(ent) ? insertionFor(ent, day).pos : dayPlan(day).stops.length;
    day.stops = previewIds(day, { kind: "add", id, pos });
    $(".added-bar")?.remove();
    day.estimatedCost = estimateDailyCost(day, currentInputs());
    state.saved = state.saved.filter((x) => x !== id);
    persistSaved();
    persistTrip();
    document.querySelectorAll(".pick-sheet").forEach((x) => x.remove());
    if ($("#entityDialog").open) $("#entityDialog").close();
    if (haiq.catalogOpen) {
      renderCatalog();
      localizeHaiq();
      return showToast(ht(`Added to Day ${k + 1}`, `Добавлено в день ${k + 1}`));
    }
    haiq.planDay = k;
    haiq.planTab = "day";
    renderAll();
    openScreen("tripScreen");
    window.scrollTo({ top: 0 });
    return showToast(ht(`Added to Day ${k + 1}`, `Добавлено в день ${k + 1}`));
  }
  // My plan + Build a trip
  if (b.hasAttribute("data-plan-overview")) {
    haiq.planTab = "overview";
    renderMyTrip();
    return localizeHaiq();
  }
  if (b.dataset.planDay) {
    haiq.planDay = Number(b.dataset.planDay);
    haiq.planTab = "day";
    haiq.issuesOpen = false;
    renderMyTrip();
    return localizeHaiq();
  }
  if (b.dataset.planTab) {
    haiq.issuesOpen = false;
    renderMyTrip();
    return localizeHaiq();
  }
  if (b.dataset.calNav) {
    const base =
      haiq.calMonth || (state.planner.startDate || armeniaToday().toISOString()).slice(0, 7);
    const [y, m] = base.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + Number(b.dataset.calNav), 1));
    haiq.calMonth = d.toISOString().slice(0, 7);
    return renderPlanner();
  }
  if (b.dataset.calDay) {
    const t = Date.parse(b.dataset.calDay + "T00:00:00Z");
    const s0 = state.planner.startDate ? Date.parse(state.planner.startDate + "T00:00:00Z") : null;
    if (haiq.newDates) {
      state.planner.startDate = b.dataset.calDay;
      state.planner.days = state.plan.length;
    } else if (haiq.calPending && s0 != null && t >= s0) {
      state.planner.days = Math.min(7, Math.round((t - s0) / 86400000) + 1);
      haiq.calPending = false;
    } else {
      state.planner.startDate = b.dataset.calDay;
      state.planner.days = 1;
      haiq.calPending = true;
    }
    return renderPlanner();
  }
  if (b.hasAttribute("data-plan-issues")) {
    haiq.issuesOpen = !haiq.issuesOpen;
    renderMyTrip();
    localizeHaiq();
    if (haiq.issuesOpen) $(".lux-issues")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  if (b.hasAttribute("data-move-plan")) return movePlanTo(state.planner.startDate);
  if (b.hasAttribute("data-wiz-start")) {
    haiq.newDates = b.hasAttribute("data-new-dates");
    if (haiq.newDates) {
      state.planner.startDate = "";
      haiq.calMonth = null;
      haiq.calPending = false;
    }
    haiq.wiz = 0;
    haiq.catalogOpen = false;
    haiq.catalogDay = null;
    if (!state.userBuilt) state.planner.anchors = b.dataset.wizWith ? [b.dataset.wizWith] : [];
    if ($("#entityDialog").open) $("#entityDialog").close();
    state.plannerView = "form";
    openScreen("plannerScreen");
    renderPlanner();
    return window.scrollTo({ top: 0 });
  }
  const wizGo = (step) => {
    haiq.wiz = step;
    renderPlanner();
    window.scrollTo({ top: 0 });
  };
  if (b.hasAttribute("data-wiz-next")) return wizGo(Math.min(3, (haiq.wiz || 0) + 1));
  if (b.hasAttribute("data-wiz-all")) {
    const all = [...PICK_PLACE_IDS, ...PICK_FOOD_IDS].filter((id) => getEntityById(id));
    const allOn = all.every((id) => state.planner.anchors.includes(id));
    state.planner.anchors = allOn ? [] : all;
    renderPlanner();
    return;
  }
  if (b.hasAttribute("data-wiz-fill")) {
    state.planner.fill = state.planner.fill === false;
    return renderPlanner();
  }
  if (b.dataset.quickAdd) {
    const id = b.dataset.quickAdd;
    if (!state.userBuilt) {
      const list = state.planner.anchors;
      state.planner.anchors = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      renderCatalog();
      return localizeHaiq();
    }
    const has = state.plan.findIndex((d) => d.stops.includes(id));
    if (has >= 0) {
      document.body.insertAdjacentHTML("beforeend", planPickSheet(id));
      return localizeHaiq();
    }
    const k = quickAdd(id);
    renderCatalog();
    localizeHaiq();
    if (k != null) showAddedBar(id, k);
    return;
  }
  if (b.hasAttribute("data-catalog-build")) {
    haiq.catalogOpen = false;
    haiq.catalogDay = null;
    state.plannerView = "form";
    haiq.wiz = 2;
    renderPlanner();
    return window.scrollTo({ top: 0 });
  }
  if (b.dataset.wizInt) {
    const i = b.dataset.wizInt;
    const list = state.planner.interests;
    state.planner.interests = list.includes(i) ? list.filter((x) => x !== i) : [...list, i];
    return renderPlanner();
  }
  if (b.hasAttribute("data-wiz-ara")) {
    if (!state.planner.anchors.length)
      state.planner.anchors = [
        "republic-square",
        "cascade-complex",
        "garni-temple",
        "geghard-monastery",
        "khor-virap",
      ];
    return $(".bw-cta[data-plan-build]")?.click();
  }
  if (b.hasAttribute("data-catalog-open")) {
    haiq.catalogOpen = true;
    haiq.catalogDay = b.dataset.catalogDay != null ? Number(b.dataset.catalogDay) : null;
    state.plannerView = "form";
    openScreen("plannerScreen");
    renderPlanner();
    return window.scrollTo({ top: 0 });
  }
  if (b.hasAttribute("data-catalog-close")) {
    haiq.catalogOpen = false;
    $(".added-bar")?.remove();
    if (haiq.catalogDay != null) {
      haiq.planDay = haiq.catalogDay;
      haiq.planTab = "day";
    }
    haiq.catalogDay = null;
    return openScreen(state.plan.length ? "tripScreen" : "homeScreen");
  }
  if (b.dataset.catalogTab) {
    haiq.catalogTab = b.dataset.catalogTab;
    renderCatalog();
    return localizeHaiq();
  }
  if (b.hasAttribute("data-wiz-nodates")) {
    state.planner.startDate = "";
    return wizGo(1);
  }
  if (b.hasAttribute("data-wiz-back")) {
    if (!haiq.wiz) return openScreen(state.plan.length ? "tripScreen" : "homeScreen");
    return wizGo(haiq.wiz - 1);
  }
  if (b.hasAttribute("data-first-day")) return showFirstDay();
  if (b.dataset.exploreGo) {
    haiq.explore = b.dataset.exploreGo;
    haiq.nearQ = "";
    haiq.placesN = 0;
    openScreen("exploreScreen");
    window.scrollTo({ top: 0 });
    return;
  }
  if (b.hasAttribute("data-explore-more")) {
    haiq.exploreMore = !haiq.exploreMore;
    renderExploreScreen();
    return;
  }
  if (b.dataset.exploreTab) {
    const tab = b.dataset.exploreTab;
    haiq.explore = tab;
    haiq.nearQ = "";
    haiq.placesN = 0;
    playEnter("exploreScreen");
    const y = window.scrollY;
    renderExploreScreen();
    const body = b.closest(".screen")?.querySelector(".explore-body");
    const chipsH = b.closest(".screen")?.querySelector(".explore-chips")?.offsetHeight || 0;
    const listTop = body ? body.getBoundingClientRect().top + window.scrollY - chipsH - 8 : 0;
    window.scrollTo({ top: Math.min(y, Math.max(0, listTop)) });
    return;
  }
  if (b.hasAttribute("data-near-locate")) return locateMe(true);
  if (b.hasAttribute("data-places-more")) {
    haiq.placesN = (haiq.placesN || PAGE) + PAGE;
    return repaintPlaces();
  }
  if (b.dataset.bookOpen != null) {
    haiq.bookView = b.dataset.bookOpen;
    haiq.tourFilter = b.dataset.tourKind || "all";
    haiq.placesN = 0;
    renderDeals();
    playEnter("dealsScreen");
    return window.scrollTo({ top: 0 });
  }
  if (b.dataset.tourFilter) {
    haiq.tourFilter = b.dataset.tourFilter;
    return renderDeals();
  }
  if (b.hasAttribute("data-near-open")) {
    haiq.nearOpen = !haiq.nearOpen;
    return renderExploreScreen();
  }
  if (b.hasAttribute("data-open-concierge")) {
    // The greeting depends on whether a plan exists now, not at launch.
    const log = $("#chatLog");
    if (log.children.length === 1) log.firstElementChild.textContent = araGreeting();
    setTimeout(() => $("#chatInput").focus(), 50);
  }
});

/* ---------- first-launch welcome ---------- */
const WELCOME_KEY = "haiq-welcome-v1";
function welcomeHtml() {
  const rows = [
    [
      ico3d("spark"),
      ht("A trip plan in 4 steps", "План поездки за 4 шага"),
      ht(
        "Pick dates and places — Arev puts them into days on a map.",
        "Выберите даты и места — Арев разложит их по дням на карте.",
      ),
    ],
    [
      ico3d("compass"),
      ht("What to do today", "Что делать сегодня"),
      ht(
        "Food, wine, day trips, museums — with hours and route.",
        "Еда, вино, поездки, музеи — с часами работы и маршрутом.",
      ),
    ],
    [
      ico3d("money"),
      ht("Money, SIM, taxi", "Деньги, SIM, такси"),
      ht(
        "Where to exchange, which SIM, how to get around.",
        "Где обменять, какую SIM взять, как передвигаться.",
      ),
    ],
    [
      `<img src="${araSrc()}" alt="">`,
      ht("Arev answers in RU & EN", "Арев отвечает на RU и EN"),
      ht("Ask anything about Armenia, any time.", "Спросите что угодно об Армении, в любое время."),
    ],
  ];
  return `<div class="welcome"><span class="haiq-logo-mark welcome-mark"><img src="/legacy/ic/logo.webp" alt="" width="192" height="192"></span><h1>${ht("Barev! This is Gnanq", "Барев! Это Gnanq")}</h1><p class="welcome-lead">${ht("Your pocket guide to Armenia. Free, no registration.", "Ваш карманный гид по Армении. Бесплатно и без регистрации.")}</p><ul class="welcome-list">${rows.map(([i, t, d]) => `<li><span class="welcome-ico">${i}</span><div><strong>${t}</strong><small>${d}</small></div></li>`).join("")}</ul><div class="welcome-lang lang-switch"><button data-lang="en" class="${haiq.lang === "en" ? "active" : ""}">English</button><button data-lang="ru" class="${haiq.lang === "ru" ? "active" : ""}">Русский</button></div><button class="primary-button welcome-go" data-welcome-done>${ht("Start", "Начать")}</button></div>`;
}
// Three quick questions after the welcome card. Answers stay on the phone ("haiq-prefs").
const ONB = [
  {
    key: "who",
    multi: false,
    q: ["Who are you with in Armenia?", "С кем вы в Армении?"],
    sub: ["So Arev suggests the right places", "Чтобы Арев советовал подходящие места"],
    opts: [
      ["solo", ico3d("suitcase"), "Solo", "Один / одна"],
      ["couple", ico3d("heart"), "As a couple", "Вдвоём"],
      ["friends", ico3d("party"), "With friends", "С друзьями"],
      ["family", ico3d("family"), "With family & kids", "С семьёй и детьми"],
    ],
  },
  {
    key: "likes",
    multi: true,
    q: ["What do you enjoy?", "Что вам интересно?"],
    sub: ["Pick a few", "Можно выбрать несколько"],
    opts: [
      ["history", ico3d("church"), "History", "История"],
      ["food", ico3d("wine"), "Food & wine", "Еда и вино"],
      ["nature", ico3d("mountain"), "Nature", "Природа"],
      ["shows", ico3d("theatre"), "Concerts & shows", "Концерты"],
      ["shopping", ico3d("shop"), "Shopping", "Шопинг"],
      ["night", ico3d("moon"), "Nightlife", "Ночная жизнь"],
    ],
  },
  {
    key: "days",
    multi: false,
    q: ["How long are you here?", "Сколько дней вы здесь?"],
    sub: ["Arev will spread places across days", "Арев разложит места по дням"],
    opts: [
      ["1-2", ico3d("sun"), "1–2 days", "1–2 дня"],
      ["3-5", ico3d("calendar"), "3–5 days", "3–5 дней"],
      ["week", ico3d("compass"), "A week or more", "Неделя и больше"],
      ["local", ico3d("home"), "I live in Armenia", "Я живу в Армении"],
    ],
  },
];
const onb = { step: -1, ans: readStored("haiq-prefs", null) || { who: "", likes: [], days: "" } };
function onbHtml() {
  const s = ONB[onb.step],
    L = haiq.lang === "ru" ? 1 : 0,
    val = onb.ans[s.key];
  const on = (id) => (s.multi ? (val || []).includes(id) : val === id);
  const ready = s.multi ? (val || []).length > 0 : !!val;
  return `<div class="welcome onb"><div class="onb-top"><div class="onb-bars">${ONB.map((_, i) => `<span class="${i <= onb.step ? "on" : ""}"></span>`).join("")}</div><button class="onb-skip" data-onb-skip>${ht("Skip", "Пропустить")}</button></div><p class="onb-step"><img src="${araSrc()}" alt="" width="44" height="44">${ht(`Question ${onb.step + 1} of 3`, `Вопрос ${onb.step + 1} из 3`)}</p><h1>${s.q[L]}</h1><p class="welcome-lead">${s.sub[L]}</p><div class="onb-opts ${s.multi ? "grid" : ""}">${s.opts.map(([id, e, en, ru]) => `<button class="onb-opt ${on(id) ? "on" : ""}" data-onb-pick="${id}" aria-pressed="${on(id)}"><span>${e}</span>${ht(en, ru)}<i></i></button>`).join("")}</div><p class="onb-note">${ht("No registration. Answers stay on your phone.", "Без регистрации. Ответы остаются только на телефоне.")}</p><button class="primary-button welcome-go" data-onb-next ${ready ? "" : "disabled"}>${onb.step === 2 ? ht("Done", "Готово") : ht("Next", "Дальше")}</button></div>`;
}
function closeWelcome() {
  writeStored(WELCOME_KEY, true);
  writeStored("haiq-prefs", onb.ans);
  $("#welcomeOverlay")?.remove();
}
function showWelcome() {
  if (readStored(WELCOME_KEY, false)) return;
  const el = document.createElement("div");
  el.className = "welcome-overlay";
  el.id = "welcomeOverlay";
  el.innerHTML = welcomeHtml();
  document.body.append(el);
}
document.addEventListener("click", (e) => {
  const overlay = $("#welcomeOverlay");
  if (!overlay) return;
  const draw = () => (overlay.innerHTML = onb.step < 0 ? welcomeHtml() : onbHtml());
  if (e.target.closest("[data-welcome-done]")) {
    onb.step = 0;
    draw();
  } else if (e.target.closest("[data-onb-skip]")) {
    closeWelcome();
  } else if (e.target.closest("[data-onb-next]")) {
    if (onb.step >= ONB.length - 1) return closeWelcome();
    onb.step += 1;
    draw();
  } else if (e.target.closest("[data-onb-pick]")) {
    const id = e.target.closest("[data-onb-pick]").dataset.onbPick,
      s = ONB[onb.step];
    if (s.multi) {
      const list = onb.ans[s.key] || [];
      onb.ans[s.key] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    } else onb.ans[s.key] = id;
    draw();
  } else if (e.target.closest("#welcomeOverlay [data-lang]")) {
    setTimeout(draw, 0);
  }
});

/* ---------- boot ---------- */
document
  .querySelector(".app-shell")
  .insertAdjacentHTML(
    "afterbegin",
    `<header class="haiq-header"><a class="haiq-logo" href="/" aria-label="Gnanq home"><span class="haiq-logo-mark"><img src="/legacy/ic/logo.webp" alt="" width="192" height="192"></span><span><strong>Gnanq<span class="logo-dot">.</span></strong><small>ARMENIA TRAVEL GUIDE</small></span></a><div class="haiq-header-right"><span class="location-label">${ICON.pin} Yerevan, Armenia</span><button class="header-ara" data-open-concierge aria-label="Ask Arev"><img src="${araSrc()}" alt="" width="60" height="60">Arev</button><div class="lang-switch" aria-label="Language"><button data-lang="en" class="active" aria-pressed="true">EN</button><button data-lang="ru" aria-pressed="false">RU</button></div></div></header>`,
  );
{
  const saved = readStored("haiq-lang", null);
  const deviceRu = /^(ru|hy|uk|be|kk)/i.test(navigator.language || "");
  haiq.lang = saved === "ru" || saved === "en" ? saved : deviceRu ? "ru" : "en";
}
if (!state.plan.length) buildPlan(false);
persistTrip();
addMessage("assistant", araGreeting());
installNativeShell();
initSheetDrag();
setSheet("half");
document.body.dataset.screen = "homeScreen";
renderAll();
loadWeather();
showWelcome();
export {
  state,
  dayPlan,
  currentDayIndex,
  tripPhase,
  routeSuggestions,
  openEntityDetail,
  buildPlan,
  renderAll,
  refreshGeneratedPlan,
};
