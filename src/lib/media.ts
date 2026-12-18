import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, head } from "@vercel/blob";
import { sql, storageKind } from "@/lib/db";
import { isListingId } from "@/lib/listings";
import {
  MEDIA_LIMIT,
  kindForType,
  limitFor,
  normalizeType,
  safeFileName,
  tooBigMessage,
  type MediaCount,
  type MediaKind,
} from "@/lib/media-kinds";

export type UploadMode = "blob" | "local" | "unavailable";

export type HouseMedia = {
  id: string;
  listingId: string;
  kind: MediaKind;
  contentType: string;
  name: string;
  bytes: number;
  url: string;
  createdAt: string;
};

type MediaRow = {
  id: string;
  listing_id: string;
  kind: string;
  content_type: string;
  name: string;
  bytes: number | string;
  storage: string;
  locator: string;
  created_at: string;
};

export class MediaError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "MediaError";
    this.status = status;
  }
}

const MEDIA_FIELDS = `
  id, listing_id, kind, content_type, name, bytes, storage, locator, created_at
`;

export function uploadMode(): UploadMode {
  if ((process.env.BLOB_READ_WRITE_TOKEN?.trim() ?? "") !== "") return "blob";
  if (storageKind() === "d1") return "unavailable";
  return "local";
}

export async function listMedia(listingId: string): Promise<HouseMedia[]> {
  if (!isListingId(listingId)) return [];
  const rows = await sql<MediaRow>(
    `select ${MEDIA_FIELDS} from listing_media where listing_id = ? order by created_at asc, name asc`,
    [listingId],
  );
  return rows.map(toPublic);
}

export async function summarizeMedia(): Promise<Record<string, MediaCount>> {
  const rows = await sql<{ listing_id: string; kind: string; n: number | string }>(
    "select listing_id, kind, count(*) as n from listing_media group by listing_id, kind",
  );
  const counts: Record<string, MediaCount> = {};
  for (const row of rows) {
    const current = counts[row.listing_id] ?? { photos: 0, videos: 0 };
    const amount = Number(row.n);
    if (row.kind === "photo") current.photos = amount;
    if (row.kind === "video") current.videos = amount;
    counts[row.listing_id] = current;
  }
  return counts;
}

export async function readMediaFile(id: string): Promise<{ row: MediaRow; filePath: string } | { redirect: string } | null> {
  if (!isListingId(id)) return null;
  const rows = await sql<MediaRow>(`select ${MEDIA_FIELDS} from listing_media where id = ?`, [id]);
  const row = rows[0];
  if (!row) return null;
  if (row.storage === "blob") {
    if (!isPublicBlobUrl(row.locator)) return null;
    return { redirect: row.locator };
  }
  return { row, filePath: localPath(row.id) };
}

export async function saveLocalMedia(listingId: string, file: File): Promise<HouseMedia> {
  if (uploadMode() !== "local") {
    throw new MediaError("Photo and video uploads aren't connected on this deploy yet.", 503);
  }
  await assertHouse(listingId);
  const contentType = normalizeType(file.type, file.name);
  const kind = kindForType(contentType);
  if (!kind) throw new MediaError("Use a jpeg, png, webp, gif, heic, mp4, mov, or webm.");
  if (file.size <= 0) throw new MediaError("That file is empty.");
  if (file.size > limitFor(kind)) throw new MediaError(tooBigMessage(kind));
  await assertRoom(listingId);

  const id = randomUUID();
  const directory = path.join(process.cwd(), ".data", "media");
  await mkdir(directory, { recursive: true });
  await writeFile(localPath(id), Buffer.from(await file.arrayBuffer()));
  try {
    return await insertRow({
      id,
      listingId,
      kind,
      contentType,
      name: safeFileName(file.name),
      bytes: file.size,
      storage: "local",
      locator: id,
    });
  } catch (error) {
    await rm(localPath(id), { force: true });
    throw error;
  }
}

export async function attachBlob(listingId: string, url: string, name: string): Promise<HouseMedia> {
  if (uploadMode() !== "blob") {
    throw new MediaError("Photo and video uploads aren't connected on this deploy yet.", 503);
  }
  if (!isPublicBlobUrl(url)) throw new MediaError("That file didn't finish uploading.");
  await assertHouse(listingId);
  const info = await head(url);
  const existing = (await findByLocator(url)) ?? (info.url === url ? null : await findByLocator(info.url));
  if (existing) {
    if (existing.listing_id !== listingId) throw new MediaError("That file belongs to another house.");
    return toPublic(existing);
  }
  if (!info.pathname.startsWith(`houses/${listingId}/`) || info.pathname.includes("..")) {
    throw new MediaError("That file doesn't belong to this house.");
  }
  const contentType = normalizeType(info.contentType, name || info.pathname);
  const kind = kindForType(contentType);
  if (!kind) {
    await del(url).catch(() => undefined);
    throw new MediaError("Use a jpeg, png, webp, gif, heic, mp4, mov, or webm.");
  }
  if (info.size > limitFor(kind)) {
    await del(url).catch(() => undefined);
    throw new MediaError(tooBigMessage(kind));
  }
  await assertRoom(listingId);

  return insertRow({
    id: randomUUID(),
    listingId,
    kind,
    contentType,
    name: safeFileName(name || info.pathname.split("/").pop() || "upload"),
    bytes: info.size,
    storage: "blob",
    locator: info.url,
  });
}

export async function deleteMedia(listingId: string, mediaId: string): Promise<boolean> {
  if (!isListingId(listingId) || !isListingId(mediaId)) return false;
  const rows = await sql<MediaRow>(
    `select ${MEDIA_FIELDS} from listing_media where id = ? and listing_id = ?`,
    [mediaId, listingId],
  );
  const row = rows[0];
  if (!row) return false;
  await forgetStored(row);
  await sql("delete from listing_media where id = ?", [mediaId]);
  return true;
}

export async function removeAllMedia(listingId: string): Promise<void> {
  if (!isListingId(listingId)) return;
  const rows = await sql<MediaRow>(`select ${MEDIA_FIELDS} from listing_media where listing_id = ?`, [listingId]);
  for (const row of rows) {
    await forgetStored(row);
  }
  if (rows.length > 0) await sql("delete from listing_media where listing_id = ?", [listingId]);
}

function localPath(id: string): string {
  return path.join(process.cwd(), ".data", "media", id);
}

function isPublicBlobUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

function toPublic(row: MediaRow): HouseMedia {
  const kind = row.kind === "video" ? "video" : "photo";
  return {
    id: row.id,
    listingId: row.listing_id,
    kind,
    contentType: row.content_type,
    name: row.name,
    bytes: Number(row.bytes) || 0,
    url: row.storage === "blob" ? row.locator : `/api/media/${row.id}`,
    createdAt: row.created_at,
  };
}

async function findByLocator(locator: string): Promise<MediaRow | null> {
  const rows = await sql<MediaRow>(`select ${MEDIA_FIELDS} from listing_media where locator = ?`, [locator]);
  return rows[0] ?? null;
}

async function assertHouse(listingId: string): Promise<void> {
  if (!isListingId(listingId)) throw new MediaError("That house isn't on the list anymore.", 404);
  const rows = await sql<{ id: string }>("select id from listings where id = ?", [listingId]);
  if (!rows[0]) throw new MediaError("Save the house first, then add photos and videos.", 404);
}

async function assertRoom(listingId: string): Promise<void> {
  const rows = await sql<{ n: number | string }>(
    "select count(*) as n from listing_media where listing_id = ?",
    [listingId],
  );
  if (Number(rows[0]?.n ?? 0) >= MEDIA_LIMIT) {
    throw new MediaError("This house already has 20 photos and videos.");
  }
}

async function insertRow(input: {
  id: string;
  listingId: string;
  kind: MediaKind;
  contentType: string;
  name: string;
  bytes: number;
  storage: "local" | "blob";
  locator: string;
}): Promise<HouseMedia> {
  try {
    const rows = await sql<MediaRow>(
      `insert into listing_media (
         id, listing_id, kind, content_type, name, bytes, storage, locator
       ) values (?, ?, ?, ?, ?, ?, ?, ?)
       returning ${MEDIA_FIELDS}`,
      [
        input.id,
        input.listingId,
        input.kind,
        input.contentType,
        input.name,
        input.bytes,
        input.storage,
        input.locator,
      ],
    );
    return toPublic(rows[0]);
  } catch (error) {
    const again = await findByLocator(input.locator);
    if (again) return toPublic(again);
    throw error;
  }
}

async function forgetStored(row: MediaRow): Promise<void> {
  if (row.storage === "blob") {
    if (isPublicBlobUrl(row.locator)) await del(row.locator).catch(() => undefined);
    return;
  }
  await rm(localPath(row.id), { force: true });
}
