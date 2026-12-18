import { NextResponse } from "next/server";
import { DatabaseConfigError } from "@/lib/db";
import { listingsMissingParcels, rememberParcel } from "@/lib/listings";
import type { Listing } from "@/lib/houses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST() {
  try {
    const pending = await listingsMissingParcels(6);
    const listings: Listing[] = [];
    const queue = [...pending];
    await Promise.all(
      Array.from({ length: Math.min(3, queue.length) }, async () => {
        while (queue.length > 0) {
          const listing = queue.shift();
          if (!listing) return;
          const updated = await rememberParcel(listing.id);
          if (updated) listings.push(updated);
        }
      }),
    );
    const remaining = (await listingsMissingParcels(1)).length;
    return json({ listings, remaining });
  } catch (error) {
    if (error instanceof DatabaseConfigError) {
      return json({ error: error.message, storage: "unconfigured" }, 503);
    }
    console.error("Couldn't match houses to lots");
    return json({ error: "Couldn't match houses to lots." }, 500);
  }
}
