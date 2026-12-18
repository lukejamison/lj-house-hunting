import { NextResponse } from "next/server";
import { DatabaseConfigError } from "@/lib/db";
import { attachBlob, listMedia, MediaError, saveLocalMedia, uploadMode } from "@/lib/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function failure(error: unknown, fallback: string) {
  if (error instanceof MediaError) return json({ error: error.message }, error.status);
  if (error instanceof DatabaseConfigError) return json({ error: error.message }, 503);
  console.error(fallback);
  return json({ error: fallback }, 500);
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    const media = await listMedia(id);
    return json({ media, uploads: uploadMode() });
  } catch (error) {
    return failure(error, "Couldn't load photos and videos.");
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const contentType = request.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return json({ error: "Choose a photo or video." }, 400);
      const media = await saveLocalMedia(id, file);
      return json({ media }, 201);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "That upload couldn't be read." }, 400);
    }
    const url = body && typeof body === "object" && "url" in body && typeof body.url === "string" ? body.url : "";
    const name = body && typeof body === "object" && "name" in body && typeof body.name === "string" ? body.name : "upload";
    if (!url) return json({ error: "That file didn't finish uploading." }, 400);
    const media = await attachBlob(id, url, name);
    return json({ media }, 201);
  } catch (error) {
    return failure(error, "Couldn't save that file.");
  }
}
