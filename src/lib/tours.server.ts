import { guardRequest } from "./api-guard.server";

// Viator Partner API (Basic access): /products/search only. The key lives in the server
// environment (VIATOR_API_KEY) and is never put in a response. Without it, or on any
// failure, the answer is {unavailable:true} and the app keeps its own tour cards.
// Rules (research c-1u): cache results at most 1 hour; photos stay on Viator URLs (no copies);
// productUrl is passed through untouched (it carries the partner attribution); no review text.

const SEARCH_URL = "https://api.viator.com/partner/products/search";
const CACHE_TTL_MS = 1000 * 60 * 30; // Viator allows up to 1 hour
const MAX_TOURS = 6;
const WANT_WIDTH = 640;

export type Tour = {
  code: string;
  title: string;
  photo: string | null;
  rating: number | null;
  reviews: number | null;
  durationMinutes: number | null;
  priceFrom: number | null;
  currency: string;
  productUrl: string;
  partner: true;
  ratingSource: string;
};

const globalScope = globalThis as unknown as {
  __haiqToursCache?: { at: number; key: string; tours: Tour[] };
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function httpsUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    return new URL(v).protocol === "https:" ? v : null;
  } catch {
    return null;
  }
}

function viatorLink(v: unknown): string | null {
  const url = httpsUrl(v);
  if (!url) return null;
  const host = new URL(url).hostname;
  return host === "viator.com" || host.endsWith(".viator.com") ? url : null;
}

function pickPhoto(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  const list = images.filter(isObj);
  const image = list.find((i) => i["isCover"] === true) || list[0];
  if (!image || !Array.isArray(image["variants"])) return null;
  const variants = image["variants"]
    .filter(isObj)
    .map((v) => ({ url: httpsUrl(v["url"]), width: isNum(v["width"]) ? v["width"] : 0 }))
    .filter((v): v is { url: string; width: number } => !!v["url"]);
  if (!variants.length) return null;
  variants.sort((a, b) => Math.abs(a.width - WANT_WIDTH) - Math.abs(b.width - WANT_WIDTH));
  return variants[0]?.url ?? null;
}

function durationMinutes(d: unknown): number | null {
  if (!isObj(d)) return null;
  return isNum(d["fixedDurationInMinutes"]) && d["fixedDurationInMinutes"] > 0
    ? d["fixedDurationInMinutes"]
    : null;
}

/** Turns a Viator /products/search answer into our tours. Any field may be missing. */
export function normalizeTours(data: unknown): Tour[] {
  if (!isObj(data) || !Array.isArray(data["products"])) return [];
  const tours: Tour[] = [];
  for (const p of data["products"]) {
    if (!isObj(p) || typeof p["productCode"] !== "string" || typeof p["title"] !== "string")
      continue;
    const productUrl = viatorLink(p["productUrl"]);
    if (!productUrl) continue;
    const reviews = isObj(p["reviews"]) ? p["reviews"] : {};
    const pricing = isObj(p["pricing"]) ? p["pricing"] : {};
    const summary = isObj(pricing["summary"]) ? pricing["summary"] : {};
    const currency = typeof pricing["currency"] === "string" ? pricing["currency"] : "USD";
    const count = reviews["totalReviews"];
    const average = reviews["combinedAverageRating"];
    const total = isNum(count) && count > 0 ? count : null;
    tours.push({
      code: p["productCode"],
      title: p["title"],
      photo: pickPhoto(p["images"]),
      rating: total && isNum(average) ? average : null,
      reviews: total,
      durationMinutes: durationMinutes(p["duration"]),
      priceFrom:
        isNum(summary["fromPrice"]) && summary["fromPrice"] > 0 ? summary["fromPrice"] : null,
      currency,
      productUrl,
      partner: true,
      ratingSource: "Viator, Tripadvisor",
    });
    if (tours.length >= MAX_TOURS) break;
  }
  return tours;
}

const unavailable = () =>
  Response.json({ unavailable: true }, { headers: { "Cache-Control": "no-store" } });

export async function toursRequest(request: Request): Promise<Response> {
  const blocked = guardRequest(request, 30);
  if (blocked) return blocked;
  const apiKey = process.env["VIATOR_API_KEY"];
  const destination = process.env["VIATOR_DESTINATION_ID"];
  if (!apiKey || !destination) return unavailable();
  const cached = globalScope.__haiqToursCache;
  if (cached && cached.key === destination && Date.now() - cached.at < CACHE_TTL_MS)
    return Response.json({ tours: cached.tours }, { headers: { "Cache-Control": "no-store" } });
  try {
    const response = await fetch(SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json;version=2.0",
        "Accept-Language": "en-US",
        "exp-api-key": apiKey,
      },
      body: JSON.stringify({
        filtering: { destination },
        sorting: { sort: "TRAVELER_RATING", order: "DESCENDING" },
        pagination: { start: 1, count: MAX_TOURS },
        currency: "USD",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      console.error(`Viator search failed [${response.status}]`);
      return unavailable();
    }
    const tours = normalizeTours(await response.json());
    if (!tours.length) return unavailable();
    globalScope.__haiqToursCache = { at: Date.now(), key: destination, tours };
    return Response.json({ tours }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Viator search error");
    return unavailable();
  }
}
