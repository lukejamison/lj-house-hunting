import { NextResponse } from "next/server";
import { GeocodeError, reverseAddress, searchAddresses } from "@/lib/geocode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? "";
  const lat = url.searchParams.get("lat");
  const lng = url.searchParams.get("lng");

  try {
    if (lat != null && lng != null) {
      const latitude = Number(lat);
      const longitude = Number(lng);
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
        return json({ error: "That spot is off the map." }, 400);
      }
      if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        return json({ error: "That spot is off the map." }, 400);
      }
      const result = await reverseAddress(latitude, longitude);
      return json({ result });
    }

    const results = await searchAddresses(query);
    return json({ results });
  } catch (error) {
    if (error instanceof GeocodeError) return json({ error: error.message }, 502);
    console.error("Address search failed");
    return json({ error: "Address search is unavailable right now." }, 502);
  }
}
