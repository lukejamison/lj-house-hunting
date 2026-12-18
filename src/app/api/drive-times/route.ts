import { NextResponse } from "next/server";
import { DRIVE_PLACES, tripsFromDurations, type DriveTrip } from "@/lib/drive-places";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const CACHE_MS = 90_000;

type Cached = {
  at: number;
  trips: DriveTrip[];
  live: boolean;
};

const cache = new Map<string, Cached>();

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const latitude = Number(url.searchParams.get("lat"));
  const longitude = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    return json({ error: "That spot is off the map." }, 400);
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return json({ error: "That spot is off the map." }, 400);
  }

  const token = process.env.MAPBOX_TOKEN;
  if (!token) return json({ error: "Drive times need the map token." }, 503);

  const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    return json({ trips: hit.trips, live: hit.live });
  }

  try {
    const traffic = await matrix("driving-traffic", latitude, longitude, token);
    const trafficTrips = traffic.code === "Ok" ? tripsFromDurations(traffic.row) : [];
    if (trafficTrips.length > 0) {
      cache.set(key, { at: Date.now(), trips: trafficTrips, live: true });
      return json({ trips: trafficTrips, live: true });
    }

    const typical = await matrix("driving", latitude, longitude, token);
    const typicalTrips = typical.code === "Ok" ? tripsFromDurations(typical.row) : [];
    if (typicalTrips.length === 0) {
      return json({ error: "Drive times aren't available right now." }, 502);
    }
    cache.set(key, { at: Date.now(), trips: typicalTrips, live: false });
    return json({ trips: typicalTrips, live: false });
  } catch {
    console.error("Drive times failed");
    return json({ error: "Drive times aren't available right now." }, 502);
  }
}

async function matrix(
  profile: "driving-traffic" | "driving",
  latitude: number,
  longitude: number,
  token: string,
): Promise<{ code: string; row: unknown }> {
  const points = [
    `${longitude.toFixed(6)},${latitude.toFixed(6)}`,
    ...DRIVE_PLACES.map((place) => `${place.longitude.toFixed(6)},${place.latitude.toFixed(6)}`),
  ].join(";");
  const destinations = DRIVE_PLACES.map((_, index) => String(index + 1)).join(";");
  const endpoint =
    `https://api.mapbox.com/directions-matrix/v1/mapbox/${profile}/${points}` +
    `?sources=0&destinations=${destinations}&annotations=duration&access_token=${encodeURIComponent(token)}`;
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
  const body = (await response.json().catch(() => null)) as { code?: unknown; durations?: unknown } | null;
  const code = body && typeof body.code === "string" ? body.code : "";
  const row = body && Array.isArray(body.durations) ? body.durations[0] : null;
  return { code, row };
}
