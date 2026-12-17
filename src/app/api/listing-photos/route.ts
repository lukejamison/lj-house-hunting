import { NextResponse } from "next/server";
import { getListing, isListingId, updateListing } from "@/lib/listings";
import { isZillowListingUrl } from "@/lib/zillow-link";
import { firstListingPhoto } from "@/lib/zillow-photo";
import type { Listing } from "@/lib/houses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    return json({ error: "Those houses weren't readable." }, 400);
  }
  const ids =
    body && typeof body === "object" && "ids" in body && Array.isArray(body.ids)
      ? body.ids.filter((id): id is string => typeof id === "string" && isListingId(id)).slice(0, 12)
      : [];
  if (ids.length === 0) return json({ listings: [] });

  const listings: Listing[] = [];
  const queue = [...ids];
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length > 0) {
        const id = queue.shift();
        if (!id) return;
        const current = await getListing(id);
        if (!current || current.photoUrl || !isZillowListingUrl(current.listingUrl)) continue;
        const photoUrl = await firstListingPhoto(current.listingUrl);
        if (!photoUrl) continue;
        const updated = await updateListing(id, { photoUrl });
        if (updated) listings.push(updated);
      }
    }),
  );
  return json({ listings });
}
