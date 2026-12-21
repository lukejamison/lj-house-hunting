export const PHOTO_BYTES = 15 * 1024 * 1024;
export const VIDEO_BYTES = 2 * 1024 * 1024 * 1024;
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

export function formatMediaAdded(stored: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/.exec(stored.trim());
  const date = match ? new Date(`${match[1]}T${match[2]}Z`) : new Date(stored);
  if (Number.isNaN(date.getTime())) return "";
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `Added ${formatted} PT`;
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

export function formatByteLimit(bytes: number): string {
  const gigabytes = bytes / (1024 * 1024 * 1024);
  if (gigabytes >= 1) return `${Number.isInteger(gigabytes) ? gigabytes : gigabytes.toFixed(1)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function tooBigMessage(kind: MediaKind): string {
  const limit = formatByteLimit(limitFor(kind));
  return kind === "photo"
    ? `Photos need to be ${limit} or smaller.`
    : `Videos need to be ${limit} or smaller. Use an mp4 or mov.`;
}
