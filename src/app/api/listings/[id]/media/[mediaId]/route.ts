import { NextResponse } from "next/server";
import { DatabaseConfigError } from "@/lib/db";
import { deleteMedia, MediaError } from "@/lib/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; mediaId: string }> },
) {
  const { id, mediaId } = await context.params;
  try {
    const removed = await deleteMedia(id, mediaId);
    if (!removed) return json({ error: "That file is already gone." }, 404);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof MediaError) return json({ error: error.message }, error.status);
    if (error instanceof DatabaseConfigError) return json({ error: error.message }, 503);
    console.error("Couldn't remove that file.");
    return json({ error: "Couldn't remove that file." }, 500);
  }
}
