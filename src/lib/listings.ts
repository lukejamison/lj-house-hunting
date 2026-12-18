import { randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { isStatus, type Listing } from "@/lib/houses";
import { type ListingInput } from "@/lib/listing-input";

const ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LISTING_FIELDS = `
  id,
  address,
  place,
  latitude,
  longitude,
  found_on,
  found_by,
  status,
  price,
  beds,
  baths,
  sqft,
  school_elementary,
  school_middle,
  school_high,
  listing_url,
  photo_url,
  notes
`;

type ListingRow = {
  id: string;
  address: string;
  place: string;
  latitude: number | string;
  longitude: number | string;
  found_on: string;
  found_by: string;
  status: string;
  price: number | string | null;
  beds: number | string | null;
  baths: number | string | null;
  sqft: number | string | null;
  school_elementary: number | string | null;
  school_middle: number | string | null;
  school_high: number | string | null;
  listing_url: string;
  photo_url: string | null;
  notes: string;
};

function optionalNumber(value: number | string | null): number | null {
  if (value == null || value === "") return null;
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function toListing(row: ListingRow): Listing {
  if (!isStatus(row.status)) {
    throw new Error("A house has an unknown status.");
  }
  const latitude = Number(row.latitude);
  const longitude = Number(row.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error("A house is missing a map location.");
  }
  return {
    id: row.id,
    address: row.address,
    place: row.place,
    latitude,
    longitude,
    foundOn: String(row.found_on).slice(0, 10),
    foundBy: row.found_by ?? "",
    status: row.status,
    price: optionalNumber(row.price),
    beds: optionalNumber(row.beds),
    baths: optionalNumber(row.baths),
    sqft: optionalNumber(row.sqft),
    schoolElementary: optionalNumber(row.school_elementary),
    schoolMiddle: optionalNumber(row.school_middle),
    schoolHigh: optionalNumber(row.school_high),
    listingUrl: row.listing_url ?? "",
    photoUrl: row.photo_url ?? "",
    notes: row.notes ?? "",
  };
}

export function isListingId(value: string): boolean {
  return ID_PATTERN.test(value);
}

export async function getListing(id: string): Promise<Listing | null> {
  if (!isListingId(id)) return null;
  const rows = await sql<ListingRow>(`select ${LISTING_FIELDS} from listings where id = ?`, [id]);
  return rows[0] ? toListing(rows[0]) : null;
}

export async function listListings(): Promise<Listing[]> {
  const rows = await sql<ListingRow>(
    `select ${LISTING_FIELDS}
     from listings
     order by found_on desc, address asc
     limit 1000`,
  );
  return rows.map(toListing);
}

export async function createListing(input: ListingInput): Promise<Listing> {
  const rows = await sql<ListingRow>(
    `insert into listings (
       id, address, place, latitude, longitude, found_on, found_by, status,
       price, beds, baths, sqft, school_elementary, school_middle, school_high, listing_url, photo_url, notes
     ) values (
       ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     )
     returning ${LISTING_FIELDS}`,
    [
      randomUUID(),
      input.address,
      input.place,
      input.latitude,
      input.longitude,
      input.foundOn,
      input.foundBy,
      input.status,
      input.price,
      input.beds,
      input.baths,
      input.sqft,
      input.schoolElementary,
      input.schoolMiddle,
      input.schoolHigh,
      input.listingUrl,
      input.photoUrl,
      input.notes,
    ],
  );
  return toListing(rows[0]);
}

export async function updateListing(
  id: string,
  patch: Partial<ListingInput>,
): Promise<Listing | null> {
  if (!isListingId(id)) return null;

  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = ?`);
  };

  if (patch.address !== undefined) add("address", patch.address);
  if (patch.place !== undefined) add("place", patch.place);
  if (patch.latitude !== undefined && patch.longitude !== undefined) {
    add("latitude", patch.latitude);
    add("longitude", patch.longitude);
  }
  if (patch.foundOn !== undefined) add("found_on", patch.foundOn);
  if (patch.foundBy !== undefined) add("found_by", patch.foundBy);
  if (patch.status !== undefined) add("status", patch.status);
  if (patch.price !== undefined) add("price", patch.price);
  if (patch.beds !== undefined) add("beds", patch.beds);
  if (patch.baths !== undefined) add("baths", patch.baths);
  if (patch.sqft !== undefined) add("sqft", patch.sqft);
  if (patch.schoolElementary !== undefined) add("school_elementary", patch.schoolElementary);
  if (patch.schoolMiddle !== undefined) add("school_middle", patch.schoolMiddle);
  if (patch.schoolHigh !== undefined) add("school_high", patch.schoolHigh);
  if (patch.listingUrl !== undefined) add("listing_url", patch.listingUrl);
  if (patch.photoUrl !== undefined) add("photo_url", patch.photoUrl);
  if (patch.notes !== undefined) add("notes", patch.notes);
  if (sets.length === 0) return null;

  sets.push("updated_at = datetime('now')");
  params.push(id);
  const rows = await sql<ListingRow>(
    `update listings set ${sets.join(", ")} where id = ? returning ${LISTING_FIELDS}`,
    params,
  );
  return rows[0] ? toListing(rows[0]) : null;
}

export async function deleteListing(id: string): Promise<boolean> {
  if (!isListingId(id)) return false;
  const { removeAllMedia } = await import("@/lib/media");
  const { removeVotes } = await import("@/lib/votes");
  await removeVotes(id);
  await removeAllMedia(id);
  const rows = await sql<{ id: string }>("delete from listings where id = ? returning id", [id]);
  return rows.length > 0;
}
