import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { DatabaseConfigError } from "@/lib/db";
import { readMediaFile } from "@/lib/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\w.\- ()]+/g, "").trim() || "file";
  return `inline; filename="${ascii}"`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ mediaId: string }> },
) {
  const { mediaId } = await context.params;
  try {
    const found = await readMediaFile(mediaId);
    if (!found) return new NextResponse("That file is gone.", { status: 404 });
    if ("redirect" in found) return NextResponse.redirect(found.redirect, 302);

    const info = await stat(found.filePath);
    const size = info.size;
    const headers = {
      "Content-Type": found.row.content_type,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": contentDisposition(found.row.name),
    };
    const range = request.headers.get("range");
    if (!range) {
      const stream = Readable.toWeb(createReadStream(found.filePath)) as ReadableStream;
      return new NextResponse(stream, {
        status: 200,
        headers: { ...headers, "Content-Length": String(size) },
      });
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const start = match[1] ? Number(match[1]) : 0;
    let end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= size || start > end) {
      return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    end = Math.min(end, size - 1);
    const stream = Readable.toWeb(createReadStream(found.filePath, { start, end })) as ReadableStream;
    return new NextResponse(stream, {
      status: 206,
      headers: {
        ...headers,
        "Content-Length": String(end - start + 1),
        "Content-Range": `bytes ${start}-${end}/${size}`,
      },
    });
  } catch (error) {
    if (error instanceof DatabaseConfigError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Couldn't read that file.");
    return new NextResponse("Couldn't read that file.", { status: 500 });
  }
}
