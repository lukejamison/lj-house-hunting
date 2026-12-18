export const PHOTO_BYTES = 15 * 1024 * 1024;
export const VIDEO_BYTES = 100 * 1024 * 1024;
export const MEDIA_LIMIT = 20;

const KINDS = {
  "image/jpeg": "photo",
  "image/png": "photo",
  "image/webp": "photo",
  "image/gif": "photo",
  "image/heic": "photo",
  "image/heif": "photo",
  "image/heic-sequence": "photo",
  "video/mp4": "video",
  "video/webm": "video",
  "video/quicktime": "video",
  "video/x-m4v": "video",
} as const;

export const ALLOWED_CONTENT_TYPES = Object.keys(KINDS);

export type MediaKind = "photo" | "video";

export type MediaCount = { photos: number; videos: number };

const EXTENSIONS: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

export function kindForType(contentType: string): MediaKind | null {
  const normalized = contentType.toLowerCase().split(";")[0]?.trim() ?? "";
  if (normalized === "image/jpg") return "photo";
  return KINDS[normalized as keyof typeof KINDS] ?? null;
}

export function typeFromName(name: string): string {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSIONS[extension] ?? "";
}

export function normalizeType(contentType: string, name: string): string {
  const kind = kindForType(contentType);
  if (kind) {
    const normalized = contentType.toLowerCase().split(";")[0]?.trim() ?? "";
    return normalized === "image/jpg" ? "image/jpeg" : normalized;
  }
  return typeFromName(name);
}

export function safeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "upload";
  const cleaned = base.replace(/[^\w.\- ()]+/g, "").trim().slice(0, 80);
  return cleaned || "upload";
}

export function mediaPathname(listingId: string, fileName: string): string {
  return `houses/${listingId}/${safeFileName(fileName)}`;
}

export function formatMediaCount(count: MediaCount | undefined): string {
  if (!count) return "";
  const parts: string[] = [];
  if (count.photos === 1) parts.push("1 photo");
  else if (count.photos > 1) parts.push(`${count.photos} photos`);
  if (count.videos === 1) parts.push("1 video");
  else if (count.videos > 1) parts.push(`${count.videos} videos`);
  return parts.join(" · ");
}

export function limitFor(kind: MediaKind): number {
  return kind === "photo" ? PHOTO_BYTES : VIDEO_BYTES;
}

export function tooBigMessage(kind: MediaKind): string {
  return kind === "photo"
    ? "Photos need to be 15 MB or smaller."
    : "Videos need to be 100 MB or smaller. Use an mp4 or mov.";
}
