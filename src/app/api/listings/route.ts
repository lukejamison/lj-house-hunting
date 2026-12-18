import { NextResponse } from "next/server";
import { DatabaseConfigError, storageKind } from "@/lib/db";
import { parseListingInput } from "@/lib/listing-input";
import { createListing, listListings } from "@/lib/listings";
import { summarizeMedia } from "@/lib/media";
import { listVotes } from "@/lib/votes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function failure(error: unknown, fallback: string) {
  if (error instanceof DatabaseConfigError) {
    return json({ error: error.message, storage: "unconfigured" }, 503);
  }
  console.error(fallback);
  return json({ error: fallback }, 500);
}

export async function GET() {
  try {
    const [listings, mediaCounts, votes] = await Promise.all([
      listListings(),
      summarizeMedia(),
      listVotes(),
    ]);
    return json({ listings, mediaCounts, votes, storage: storageKind() });
  } catch (error) {
    return failure(error, "Couldn't load houses.");
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "The house details weren't readable." }, 400);
  }

  const parsed = parseListingInput(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  try {
    const listing = await createListing(parsed.value);
    return json({ listing }, 201);
  } catch (error) {
    return failure(error, "Couldn't save that house.");
  }
}
