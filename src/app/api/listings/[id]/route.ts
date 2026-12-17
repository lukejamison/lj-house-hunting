import { NextResponse } from "next/server";
import { DatabaseConfigError } from "@/lib/db";
import { parseListingPatch } from "@/lib/listing-input";
import { deleteListing, updateListing } from "@/lib/listings";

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "The house details weren't readable." }, 400);
  }

  const parsed = parseListingPatch(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  try {
    const listing = await updateListing(id, parsed.value);
    if (!listing) return json({ error: "That house isn't on the list anymore." }, 404);
    return json({ listing });
  } catch (error) {
    return failure(error, "Couldn't update that house.");
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    const removed = await deleteListing(id);
    if (!removed) return json({ error: "That house isn't on the list anymore." }, 404);
    return json({ ok: true });
  } catch (error) {
    return failure(error, "Couldn't remove that house.");
  }
}
