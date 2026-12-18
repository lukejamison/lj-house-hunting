import { NextResponse } from "next/server";
import { GeocodeError, searchAddresses } from "@/lib/geocode";
import { fetchZillowFacts } from "@/lib/zillow-details";
import { ZillowLinkError, parseZillowLink } from "@/lib/zillow-link";
import { firstListingPhoto } from "@/lib/zillow-photo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "That link wasn't readable." }, 400);
  }

  const url =
    body && typeof body === "object" && "url" in body && typeof body.url === "string" ? body.url : "";

  try {
    const parsed = parseZillowLink(url);
    const [hits, photoUrl, facts] = await Promise.all([
      searchAddresses(parsed.addressQuery),
      firstListingPhoto(parsed.listingUrl),
      fetchZillowFacts(parsed.listingUrl),
    ]);
    const hit = hits[0];
    if (!hit) {
      return json(
        {
          error: `The link includes “${parsed.addressQuery},” but that address couldn't be placed on the map. Search for it instead.`,
        },
        422,
      );
    }
    return json({
      address: hit.address,
      place: hit.place,
      latitude: hit.latitude,
      longitude: hit.longitude,
      listingUrl: parsed.listingUrl,
      photoUrl,
      parcel: hit.parcel ?? null,
      price: facts?.price ?? "",
      beds: facts?.beds ?? "",
      baths: facts?.baths ?? "",
      sqft: facts?.sqft ?? "",
      notes: facts?.notes ?? "",
      detailsReady: facts !== null,
    });
  } catch (error) {
    if (error instanceof ZillowLinkError) return json({ error: error.message }, 400);
    if (error instanceof GeocodeError) return json({ error: error.message }, 502);
    console.error("Listing link failed");
    return json({ error: "Couldn't read that link." }, 500);
  }
}
