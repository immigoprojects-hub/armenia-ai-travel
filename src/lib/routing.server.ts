import { armeniaEntities } from "../../public/legacy/entities.js";
import { guardRequest } from "./api-guard.server";

export type RoadRoute = {
  status: "ok";
  provider: "openrouteservice";
  geometry: [number, number][];
  legs: { minutes: number; distanceMeters: number }[];
  minutes: number;
  distanceMeters: number;
};
const base = { lat: 40.1792, lng: 44.5133 };
const cache = new Map<string, { expires: number; value: RoadRoute }>();
const pending = new Map<string, Promise<RoadRoute>>();

// A failure that says why, so logs and the app can tell a bad key from a missing road.
class RouteProviderError extends Error {
  constructor(
    readonly reason: "provider_auth" | "rate_limited" | "no_route" | "provider_error",
    readonly providerStatus: number,
    readonly providerCode?: number,
  ) {
    super(`Routing provider returned ${providerStatus}`);
  }
}
const reasonFor = (status: number, code?: number): RouteProviderError["reason"] =>
  status === 401 || status === 403
    ? "provider_auth"
    : status === 429
      ? "rate_limited"
      : status === 404 || code === 2010 || code === 2009
        ? "no_route"
        : "provider_error";
// api.openrouteservice.org now answers 410 Gone; the service lives on HeiGIT's host.
const ORS_DIRECTIONS_URL = "https://api.heigit.org/openrouteservice/v2/directions";
const geoCategories = new Set(["attractions", "restaurants-cafes", "hotels"]);

export async function routeRequest(request: Request): Promise<Response> {
  const rejected = guardRequest(request, 40);
  if (rejected) return rejected;
  let body: { ids?: unknown; profile?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ status: "invalid_request" }, { status: 400 });
  }
  const ids = body.ids;
  const profile = body.profile;
  if (
    !Array.isArray(ids) ||
    ids.length < 2 ||
    ids.length > 15 ||
    !["driving-car", "foot-walking"].includes(String(profile))
  ) {
    return Response.json({ status: "invalid_request" }, { status: 400 });
  }
  const points = ids.map((id) =>
    id === "yerevan-base"
      ? base
      : armeniaEntities.find((e) => e.id === id && geoCategories.has(e.category))?.coordinates,
  );
  if (points.some((p) => !p)) return Response.json({ status: "invalid_stop" }, { status: 400 });
  const key = JSON.stringify([profile, ids]);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return Response.json(hit.value);
  const apiKey = process.env["ORS_API_KEY"];
  if (!apiKey)
    return Response.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  try {
    let task = pending.get(key);
    if (!task) {
      task = (async () => {
        const response = await fetch(`${ORS_DIRECTIONS_URL}/${profile}/geojson`, {
          method: "POST",
          headers: { Authorization: apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({
            coordinates: points.map((p) => [p!.lng, p!.lat]),
            // Default snapping radius is 350 m: a sight off the road network would fail the
            // whole day. -1 lets the provider snap to the nearest road at any distance.
            radiuses: points.map(() => -1),
            // ORS only returns per-leg `segments` when instructions are on.
            instructions: true,
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) {
          // Only the provider's numeric error code is read; its text may echo request data.
          const detail = await response.json().catch(() => null);
          const code = Number(detail?.error?.code);
          throw new RouteProviderError(
            reasonFor(response.status, code),
            response.status,
            Number.isFinite(code) ? code : undefined,
          );
        }
        const data = await response.json();
        const feature = data.features?.[0];
        const segments = feature?.properties?.segments;
        if (!feature?.geometry?.coordinates?.length || segments?.length !== ids.length - 1)
          throw new Error(
            `Invalid route response (${feature?.geometry?.coordinates?.length ?? 0} points, ${segments?.length ?? 0}/${ids.length - 1} segments)`,
          );
        const legs = segments.map((s: { duration?: number; distance?: number }) => ({
          minutes: Math.max(0, Math.ceil((s.duration ?? 0) / 60)),
          distanceMeters: s.distance ?? 0,
        }));
        const summary = feature.properties.summary ?? {};
        const value: RoadRoute = {
          status: "ok",
          provider: "openrouteservice",
          geometry: feature.geometry.coordinates.map((p: number[]) => [p[1], p[0]]),
          legs,
          minutes: Math.ceil((summary.duration ?? 0) / 60),
          distanceMeters: summary.distance ?? 0,
        };
        if (cache.size >= 300) cache.delete(cache.keys().next().value!);
        cache.set(key, { expires: Date.now() + 3600000, value });
        return value;
      })();
      pending.set(key, task);
    }
    return Response.json(await task, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (error) {
    const reason = error instanceof RouteProviderError ? error.reason : "provider_error";
    console.error(
      "Route unavailable",
      error instanceof Error ? error.message : "Unknown error",
      error instanceof RouteProviderError
        ? { reason, providerCode: error.providerCode }
        : error instanceof Error
          ? error.name
          : "",
    );
    return Response.json(
      { status: "unavailable", reason },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    pending.delete(key);
  }
}
