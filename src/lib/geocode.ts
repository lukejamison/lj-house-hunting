import type { GeocodeHit } from "@/lib/houses";
import { parcelUnder, searchParcels } from "@/lib/parcels";

const ENDPOINT = "https://nominatim.openstreetmap.org";

type NominatimAddress = {
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  city?: string;
  town?: string;
  village?: string;
  hamlet?: string;
  state?: string;
};

type NominatimItem = {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
};

const searchCache = new Map<string, GeocodeHit[]>();
let nextSlot = 0;

export class GeocodeError extends Error {
  constructor() {
    super("Address search is unavailable right now. You can still click the map and type the address.");
    this.name = "GeocodeError";
  }
}

async function pace(): Promise<void> {
  const now = Date.now();
  const start = Math.max(now, nextSlot);
  nextSlot = start + 1100;
  const wait = start - now;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

async function nominatim(url: URL): Promise<NominatimItem[]> {
  await pace();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ShortlistHouseHunt/1.0 (family house map)",
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new GeocodeError();
  }
  if (!response.ok) throw new GeocodeError();
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new GeocodeError();
  return data as NominatimItem[];
}

function toHit(item: NominatimItem): GeocodeHit | null {
  const latitude = Number(item.lat);
  const longitude = Number(item.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const addressParts = item.address ?? {};
  const street = [addressParts.house_number, addressParts.road].filter(Boolean).join(" ").trim();
  const city = addressParts.city || addressParts.town || addressParts.village || addressParts.hamlet || "";
  const hood = addressParts.neighbourhood || addressParts.suburb || "";
  const region = [hood && hood !== city ? hood : "", city].filter(Boolean).join(", ");
  const fallback = item.name || item.display_name?.split(",")[0]?.trim() || "Dropped pin";
  const address = street || fallback;
  const place = street ? region : [city, addressParts.state].filter(Boolean).join(", ");
  const label = [address, place].filter(Boolean).join(", ");

  return {
    label: label.length > 120 ? `${label.slice(0, 117)}…` : label,
    address,
    place,
    latitude,
    longitude,
  };
}

type CensusMatch = {
  matchedAddress?: string;
  coordinates?: { x?: number; y?: number };
};

function prettyWords(value: string): string {
  return value.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function remember(key: string, hits: GeocodeHit[]): GeocodeHit[] {
  searchCache.set(key, hits);
  if (searchCache.size > 200) {
    const oldest = searchCache.keys().next().value;
    if (oldest) searchCache.delete(oldest);
  }
  return hits;
}

// House numbers interpolate to a real rooftop-ish point. Place names stay on Nominatim.
async function searchCensus(query: string): Promise<GeocodeHit[]> {
  const biased = /\b(ca|california)\b/i.test(query) ? query : `${query}, CA`;
  const url = new URL("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress");
  url.searchParams.set("address", biased);
  url.searchParams.set("benchmark", "Public_AR_Current");
  url.searchParams.set("format", "json");

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return [];
  }
  if (!response.ok) return [];

  const data = (await response.json()) as { result?: { addressMatches?: CensusMatch[] } };
  return (data.result?.addressMatches ?? []).flatMap((match) => {
    const latitude = Number(match.coordinates?.y);
    const longitude = Number(match.coordinates?.x);
    const parts = (match.matchedAddress ?? "").split(",").map((part) => part.trim());
    const street = prettyWords(parts[0] ?? "");
    const city = prettyWords(parts[1] ?? "");
    const state = (parts[2] ?? "").toUpperCase();
    const zip = parts[3] ?? "";
    if (!street || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    const place = [city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return [
      {
        label: [street, city].filter(Boolean).join(", "),
        address: street,
        place,
        latitude,
        longitude,
      },
    ];
  }).slice(0, 5);
}

async function searchPlaces(query: string): Promise<GeocodeHit[]> {
  const url = new URL("/search", ENDPOINT);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "6");
  url.searchParams.set("countrycodes", "us");
  url.searchParams.set("q", query);
  // Bias toward the coast from Santa Monica through Torrance, without hiding
  // a house that sits a little inland.
  url.searchParams.set("viewbox", "-118.72,34.18,-118.12,33.68");
  url.searchParams.set("bounded", "0");
  return (await nominatim(url)).map(toHit).filter((hit): hit is GeocodeHit => hit !== null);
}

export async function searchAddresses(query: string): Promise<GeocodeHit[]> {
  const q = query.trim();
  if (q.length < 3 || q.length > 200) return [];
  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  if (/\d/.test(q)) {
    try {
      const parcels = await searchParcels(q);
      if (parcels.length > 0) return remember(cacheKey, parcels);
    } catch {
      // The county lot map is optional. A street match still drops a pin.
    }
    const houses = await searchCensus(q);
    if (houses.length > 0) return remember(cacheKey, houses);
  }

  return remember(cacheKey, await searchPlaces(q));
}

export async function reverseAddress(latitude: number, longitude: number): Promise<GeocodeHit | null> {
  try {
    const parcel = await parcelUnder(latitude, longitude);
    if (parcel) {
      return {
        label: [parcel.address, parcel.place].filter(Boolean).join(", "),
        address: parcel.address,
        place: parcel.place,
        latitude,
        longitude,
        parcel: parcel.geometry,
      };
    }
  } catch {
    // Fall through to the street address.
  }

  const url = new URL("/reverse", ENDPOINT);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("lat", latitude.toFixed(6));
  url.searchParams.set("lon", longitude.toFixed(6));

  let response: Response;
  try {
    await pace();
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ShortlistHouseHunt/1.0 (family house map)",
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("lat" in data)) return null;
  return toHit(data as NominatimItem);
}
