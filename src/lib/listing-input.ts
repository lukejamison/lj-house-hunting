import { isStatus, type Listing, type Status } from "@/lib/houses";
import { normalizeListingPhoto } from "@/lib/zillow-photo";

export type ListingInput = Omit<Listing, "id" | "parcel" | "parcelChecked">;

type Fail = { ok: false; error: string };
type Ok<T> = { ok: true; value: T };

function fail(error: string): Fail {
  return { ok: false, error };
}

function isFail(value: unknown): value is Fail {
  return typeof value === "object" && value !== null && "ok" in value && (value as Fail).ok === false;
}

function readText(value: unknown, max: number, label: string): string | Fail {
  if (typeof value !== "string") return fail(`${label} should be text.`);
  const trimmed = value.trim();
  if (trimmed.length > max) return fail(`${label} is too long.`);
  return trimmed;
}

function readDate(value: unknown): string | Fail {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return fail("The found date should be a real calendar day.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return fail("The found date should be a real calendar day.");
  }
  return value;
}

function readStatus(value: unknown): Status | Fail {
  if (typeof value !== "string" || !isStatus(value)) {
    return fail("Pick a status: not viewed, viewed, active, pending, or dismissed.");
  }
  return value;
}

function readCoord(value: unknown, min: number, max: number, label: string): number | Fail {
  const numeric =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
    return fail(`${label} is off the map.`);
  }
  return numeric;
}

function readMoney(value: unknown): number | null | Fail {
  if (value == null || value === "") return null;
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value.replace(/[$,\s]/g, ""))
        : Number.NaN;
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100_000_000 || !Number.isInteger(numeric)) {
    return fail("Price should be a whole dollar amount.");
  }
  return numeric;
}

function readScore(value: unknown, label: string): number | null | Fail {
  if (value == null || value === "") return null;
  const numeric =
    typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isInteger(numeric) || numeric < 1 || numeric > 10) {
    return fail(`${label} should be a whole number from 1 to 10.`);
  }
  return numeric;
}

function readWhole(value: unknown, label: string, max: number): number | null | Fail {
  if (value == null || value === "") return null;
  const numeric =
    typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > max || !Number.isInteger(numeric)) {
    return fail(`${label} should be a whole number.`);
  }
  return numeric;
}

function readDecimal(value: unknown, label: string, max: number): number | null | Fail {
  if (value == null || value === "") return null;
  const numeric =
    typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > max) {
    return fail(`${label} isn't a valid number.`);
  }
  return Math.round(numeric * 10) / 10;
}

function readPhoto(value: unknown): string | Fail {
  if (value == null || value === "") return "";
  if (typeof value !== "string") return fail("The listing photo should be a link.");
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length > 500) return fail("The listing photo link is too long.");
  return normalizeListingPhoto(trimmed);
}

function readUrl(value: unknown): string | Fail {
  if (value == null || value === "") return "";
  if (typeof value !== "string") return fail("The listing link should be text.");
  let trimmed = value.trim();
  if (!trimmed) return "";
  if (trimmed.length > 2000) return fail("The listing link is too long.");
  if (!/^https?:\/\//i.test(trimmed)) trimmed = `https://${trimmed}`;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return fail("The listing link should be a web address.");
    }
    if (url.username || url.password) return fail("The listing link can't include a password.");
    return url.toString();
  } catch {
    return fail("The listing link doesn't look like a web address.");
  }
}

function asRecord(body: unknown): Record<string, unknown> | Fail {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fail("The house details weren't readable.");
  }
  return body as Record<string, unknown>;
}

export function parseListingInput(body: unknown): Ok<ListingInput> | Fail {
  const raw = asRecord(body);
  if (isFail(raw)) return raw;

  const address = readText(raw.address, 300, "Address");
  if (isFail(address)) return address;
  if (!address) return fail("Add an address.");

  const place = raw.place == null || raw.place === "" ? "" : readText(raw.place, 160, "Area");
  if (isFail(place)) return place;

  const latitude = readCoord(raw.latitude, -90, 90, "Latitude");
  if (isFail(latitude)) return latitude;
  const longitude = readCoord(raw.longitude, -180, 180, "Longitude");
  if (isFail(longitude)) return longitude;

  const foundOn = readDate(raw.foundOn);
  if (isFail(foundOn)) return foundOn;

  const foundBy =
    raw.foundBy == null || raw.foundBy === "" ? "" : readText(raw.foundBy, 80, "Found by");
  if (isFail(foundBy)) return foundBy;

  const status = readStatus(raw.status);
  if (isFail(status)) return status;

  const price = readMoney(raw.price);
  if (isFail(price)) return price;
  const beds = readWhole(raw.beds, "Beds", 50);
  if (isFail(beds)) return beds;
  const baths = readDecimal(raw.baths, "Baths", 50);
  if (isFail(baths)) return baths;
  const sqft = readWhole(raw.sqft, "Square feet", 100_000);
  if (isFail(sqft)) return sqft;
  const schoolElementary = readScore(raw.schoolElementary, "Elementary school score");
  if (isFail(schoolElementary)) return schoolElementary;
  const schoolMiddle = readScore(raw.schoolMiddle, "Middle school score");
  if (isFail(schoolMiddle)) return schoolMiddle;
  const schoolHigh = readScore(raw.schoolHigh, "High school score");
  if (isFail(schoolHigh)) return schoolHigh;

  const listingUrl = readUrl(raw.listingUrl);
  if (isFail(listingUrl)) return listingUrl;

  const photoUrl = readPhoto(raw.photoUrl);
  if (isFail(photoUrl)) return photoUrl;

  const notes = raw.notes == null || raw.notes === "" ? "" : readText(raw.notes, 4000, "Notes");
  if (isFail(notes)) return notes;

  return {
    ok: true,
    value: {
      address,
      place,
      latitude,
      longitude,
      foundOn,
      foundBy,
      status,
      price,
      beds,
      baths,
      sqft,
      schoolElementary,
      schoolMiddle,
      schoolHigh,
      listingUrl,
      photoUrl,
      notes,
    },
  };
}

export function parseListingPatch(body: unknown): Ok<Partial<ListingInput>> | Fail {
  const raw = asRecord(body);
  if (isFail(raw)) return raw;

  const value: Partial<ListingInput> = {};

  if ("address" in raw) {
    const address = readText(raw.address, 300, "Address");
    if (isFail(address)) return address;
    if (!address) return fail("Add an address.");
    value.address = address;
  }
  if ("place" in raw) {
    const place = readText(raw.place ?? "", 160, "Area");
    if (isFail(place)) return place;
    value.place = place;
  }
  const hasLatitude = "latitude" in raw;
  const hasLongitude = "longitude" in raw;
  if (hasLatitude !== hasLongitude) {
    return fail("Latitude and longitude need to be saved together.");
  }
  if (hasLatitude && hasLongitude) {
    const latitude = readCoord(raw.latitude, -90, 90, "Latitude");
    if (isFail(latitude)) return latitude;
    const longitude = readCoord(raw.longitude, -180, 180, "Longitude");
    if (isFail(longitude)) return longitude;
    value.latitude = latitude;
    value.longitude = longitude;
  }
  if ("foundOn" in raw) {
    const foundOn = readDate(raw.foundOn);
    if (isFail(foundOn)) return foundOn;
    value.foundOn = foundOn;
  }
  if ("foundBy" in raw) {
    const foundBy = readText(raw.foundBy ?? "", 80, "Found by");
    if (isFail(foundBy)) return foundBy;
    value.foundBy = foundBy;
  }
  if ("status" in raw) {
    const status = readStatus(raw.status);
    if (isFail(status)) return status;
    value.status = status;
  }
  if ("price" in raw) {
    const price = readMoney(raw.price);
    if (isFail(price)) return price;
    value.price = price;
  }
  if ("beds" in raw) {
    const beds = readWhole(raw.beds, "Beds", 50);
    if (isFail(beds)) return beds;
    value.beds = beds;
  }
  if ("baths" in raw) {
    const baths = readDecimal(raw.baths, "Baths", 50);
    if (isFail(baths)) return baths;
    value.baths = baths;
  }
  if ("sqft" in raw) {
    const sqft = readWhole(raw.sqft, "Square feet", 100_000);
    if (isFail(sqft)) return sqft;
    value.sqft = sqft;
  }
  if ("schoolElementary" in raw) {
    const schoolElementary = readScore(raw.schoolElementary, "Elementary school score");
    if (isFail(schoolElementary)) return schoolElementary;
    value.schoolElementary = schoolElementary;
  }
  if ("schoolMiddle" in raw) {
    const schoolMiddle = readScore(raw.schoolMiddle, "Middle school score");
    if (isFail(schoolMiddle)) return schoolMiddle;
    value.schoolMiddle = schoolMiddle;
  }
  if ("schoolHigh" in raw) {
    const schoolHigh = readScore(raw.schoolHigh, "High school score");
    if (isFail(schoolHigh)) return schoolHigh;
    value.schoolHigh = schoolHigh;
  }
  if ("listingUrl" in raw) {
    const listingUrl = readUrl(raw.listingUrl);
    if (isFail(listingUrl)) return listingUrl;
    value.listingUrl = listingUrl;
  }
  if ("photoUrl" in raw) {
    const photoUrl = readPhoto(raw.photoUrl);
    if (isFail(photoUrl)) return photoUrl;
    value.photoUrl = photoUrl;
  }
  if ("notes" in raw) {
    const notes = readText(raw.notes ?? "", 4000, "Notes");
    if (isFail(notes)) return notes;
    value.notes = notes;
  }

  if (Object.keys(value).length === 0) return fail("Nothing to update.");
  return { ok: true, value };
}
