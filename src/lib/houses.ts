import type { ParcelGeometry } from "@/lib/parcel-geometry";

export const STATUSES = [
  {
    id: "not_viewed",
    label: "Not viewed",
    hint: "On the list, nobody has walked it yet.",
  },
  {
    id: "viewed",
    label: "Viewed",
    hint: "Someone in the family has seen it.",
  },
  {
    id: "active",
    label: "Active",
    hint: "Still in the running.",
  },
  {
    id: "pending",
    label: "Pending",
    hint: "Offer in, or the listing is under contract.",
  },
  {
    id: "dismissed",
    label: "Dismissed",
    hint: "Out of the running. The photos stay blurred.",
  },
] as const;

export type Status = (typeof STATUSES)[number]["id"];

export type Listing = {
  id: string;
  address: string;
  place: string;
  latitude: number;
  longitude: number;
  foundOn: string;
  foundBy: string;
  status: Status;
  price: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  schoolElementary: number | null;
  schoolMiddle: number | null;
  schoolHigh: number | null;
  listingUrl: string;
  photoUrl: string;
  notes: string;
  parcel: ParcelGeometry | null;
  parcelChecked: boolean;
};

export type GeocodeHit = {
  label: string;
  address: string;
  place: string;
  latitude: number;
  longitude: number;
  parcel?: ParcelGeometry;
};

export function isStatus(value: string): value is Status {
  return STATUSES.some((status) => status.id === value);
}

export function statusLabel(status: Status): string {
  return STATUSES.find((item) => item.id === status)?.label ?? status;
}

export function statusHint(status: Status): string {
  return STATUSES.find((item) => item.id === status)?.hint ?? "";
}

export function todayInLosAngeles(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function formatFoundOn(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function streetLine(address: string): string {
  const line = address.split(",")[0]?.trim() ?? "";
  return line || address.trim();
}

export function formatPrice(price: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(price);
}

function formatCount(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function formatFacts(listing: Pick<Listing, "price" | "beds" | "baths" | "sqft">): string {
  const parts: string[] = [];
  if (listing.price != null) parts.push(formatPrice(listing.price));
  if (listing.beds != null) parts.push(`${formatCount(listing.beds)} bd`);
  if (listing.baths != null) parts.push(`${formatCount(listing.baths)} ba`);
  if (listing.sqft != null) parts.push(`${listing.sqft.toLocaleString("en-US")} sf`);
  return parts.join(" · ");
}

export function formatSchools(
  listing: Pick<Listing, "schoolElementary" | "schoolMiddle" | "schoolHigh">,
): string {
  const parts: string[] = [];
  if (listing.schoolElementary != null) parts.push(`Elem ${listing.schoolElementary}`);
  if (listing.schoolMiddle != null) parts.push(`Middle ${listing.schoolMiddle}`);
  if (listing.schoolHigh != null) parts.push(`High ${listing.schoolHigh}`);
  return parts.join(" · ");
}

export function safeHref(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}
