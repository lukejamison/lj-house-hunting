import { NextResponse } from "next/server";
import { DatabaseConfigError } from "@/lib/db";
import { castVote, clearVote } from "@/lib/votes";
import { isVoteChoice, normalizeVoterName } from "@/lib/vote-kinds";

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

async function readName(request: Request): Promise<{ name: string; key: string; choice?: string } | { error: string }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: "That vote wasn't readable." };
  }
  if (!body || typeof body !== "object") return { error: "That vote wasn't readable." };
  const record = body as { name?: unknown; choice?: unknown };
  if (typeof record.name !== "string") return { error: "Add your name, then vote." };
  const name = normalizeVoterName(record.name);
  if (!name.ok) return name;
  return {
    name: name.name,
    key: name.key,
    choice: typeof record.choice === "string" ? record.choice : undefined,
  };
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const parsed = await readName(request);
  if ("error" in parsed) return json({ error: parsed.error }, 400);
  if (!parsed.choice || !isVoteChoice(parsed.choice)) {
    return json({ error: "Pick yes, maybe, or no." }, 400);
  }
  try {
    const votes = await castVote(id, parsed.key, parsed.name, parsed.choice);
    if (!votes) return json({ error: "That house isn't on the list anymore." }, 404);
    return json({ votes });
  } catch (error) {
    return failure(error, "Couldn't save that vote.");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const parsed = await readName(request);
  if ("error" in parsed) return json({ error: parsed.error }, 400);
  try {
    const votes = await clearVote(id, parsed.key);
    if (!votes) return json({ error: "That house isn't on the list anymore." }, 404);
    return json({ votes });
  } catch (error) {
    return failure(error, "Couldn't remove that vote.");
  }
}
