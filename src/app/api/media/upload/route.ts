import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { DatabaseConfigError } from "@/lib/db";
import { attachBlob, MediaError } from "@/lib/media";
import {
  ALLOWED_CONTENT_TYPES,
  VIDEO_BYTES,
  mediaPathname,
} from "@/lib/media-kinds";
import { isListingId } from "@/lib/listings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type UploadPayload = { listingId: string; name: string };

function readPayload(raw: string | null): UploadPayload {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw ?? "");
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== "object") {
    throw new MediaError("Choose a saved house first.");
  }
  const listingId = "listingId" in parsed && typeof parsed.listingId === "string" ? parsed.listingId : "";
  const name = "name" in parsed && typeof parsed.name === "string" ? parsed.name : "upload";
  if (!isListingId(listingId)) throw new MediaError("Choose a saved house first.");
  return { listingId, name: name.slice(0, 120) };
}

export async function POST(request: Request) {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "That upload couldn't be read." }, { status: 400 });
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const payload = readPayload(clientPayload);
        const expected = mediaPathname(payload.listingId, payload.name);
        if (pathname !== expected || pathname.includes("..")) {
          throw new MediaError("That file doesn't belong to this house.");
        }
        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: VIDEO_BYTES,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify(payload),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const payload = readPayload(tokenPayload ?? null);
        await attachBlob(payload.listingId, blob.url, payload.name);
      },
    });
    return NextResponse.json(jsonResponse);
  } catch (error) {
    if (error instanceof MediaError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof DatabaseConfigError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    const message = error instanceof Error ? error.message : "Couldn't upload that file.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
