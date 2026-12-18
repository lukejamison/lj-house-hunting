import type { GeocodeHit } from "@/lib/houses";
import { parcelGeometry, type ParcelGeometry } from "@/lib/parcel-geometry";

const QUERY =
  "https://cache.gis.lacounty.gov/cache/rest/services/LACounty_Cache/LACounty_Parcel/FeatureServer/0/query";

const SUFFIXES: Record<string, string> = {
  AVENUE: "AVE",
  AVE: "AVE",
  BOULEVARD: "BLVD",
  BLVD: "BLVD",
  STREET: "ST",
  DRIVE: "DR",
  DR: "DR",
  ROAD: "RD",
  RD: "RD",
  LANE: "LN",
  LN: "LN",
  COURT: "CT",
  CT: "CT",
  PLACE: "PL",
  PL: "PL",
  TERRACE: "TER",
  TER: "TER",
  CIRCLE: "CIR",
  CIR: "CIR",
  HIGHWAY: "HWY",
  HWY: "HWY",
  PARKWAY: "PKWY",
  PKWY: "PKWY",
  TRAIL: "TRL",
  WAY: "WAY",
};

const DIRECTIONS: Record<string, string> = {
  NORTH: "N",
  SOUTH: "S",
  EAST: "E",
  WEST: "W",
  N: "N",
  S: "S",
  E: "E",
  W: "W",
};

type ParcelMatch = {
  address: string;
  place: string;
  latitude: number;
  longitude: number;
  geometry: ParcelGeometry;
};

type CountyFeature = {
  properties?: {
    AIN?: string;
    SitusHouseNo?: string;
    SitusDirection?: string;
    SitusStreet?: string;
    SitusCity?: string;
    SitusZIP?: string;
    CENTER_LAT?: number | string;
    CENTER_LON?: number | string;
  };
  geometry?: unknown;
};

type ParsedAddress = {
  house: string;
  direction: string;
  street: string;
  city: string;
};

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function clean(value: string): string {
  return value
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/[^A-Z0-9\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value: string): string {
  return value.toLowerCase().replace(/\b[a-z0-9]/g, (letter) => letter.toUpperCase());
}

export function parseStreetAddress(address: string, place = ""): ParsedAddress | null {
  const trimmed = address.trim();
  if (!trimmed || trimmed.length > 160) return null;
  const [streetLine, ...rest] = trimmed.split(",");
  const line = clean(streetLine ?? "");
  const match = /^(\d{1,6})\s+(?:(NORTH|SOUTH|EAST|WEST|N|S|E|W)\s+)?([A-Z0-9][A-Z0-9\s'-]{1,48})$/.exec(line);
  if (!match) return null;
  const words = match[3].split(" ");
  const suffix = SUFFIXES[words[words.length - 1] ?? ""];
  if (suffix) words[words.length - 1] = suffix;
  const street = words.join(" ");
  if (!/^[A-Z0-9][A-Z0-9\s'-]{1,48}$/.test(street)) return null;
  const citySource = clean(rest.join(" ") || place.split(",")[0] || "");
  const city = citySource.replace(/\b(CA|CALIFORNIA|USA|UNITED STATES)\b/g, "").replace(/\b\d{5}(?:-\d{4})?\b/g, "").trim();
  return {
    house: match[1],
    direction: DIRECTIONS[match[2] ?? ""] ?? "",
    street,
    city: /^[A-Z][A-Z\s'-]{1,40}$/.test(city) ? city : "",
  };
}

function fromFeature(feature: CountyFeature): ParcelMatch | null {
  const props = feature.properties ?? {};
  const geometry = parcelGeometry(feature.geometry);
  const latitude = Number(props.CENTER_LAT);
  const longitude = Number(props.CENTER_LON);
  const house = (props.SitusHouseNo ?? "").trim();
  const street = (props.SitusStreet ?? "").trim();
  if (!geometry || !house || !street || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const direction = (props.SitusDirection ?? "").trim();
  const city = titleCase((props.SitusCity ?? "").replace(/\s+CA$/, "").trim());
  const zip = (props.SitusZIP ?? "").slice(0, 5);
  const address = [house, direction, titleCase(street)].filter(Boolean).join(" ");
  const place = [city, ["CA", zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return { address, place, latitude, longitude, geometry };
}

async function county(params: Record<string, string>): Promise<CountyFeature[]> {
  const url = new URL(QUERY);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set("outFields", "AIN,SitusHouseNo,SitusDirection,SitusStreet,SitusCity,SitusZIP,CENTER_LAT,CENTER_LON");
  url.searchParams.set("returnGeometry", "true");
  url.searchParams.set("outSR", "4326");
  url.searchParams.set("resultRecordCount", "8");
  url.searchParams.set("f", "geojson");
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch {
    return [];
  }
  if (!response.ok) return [];
  const data = (await response.json()) as { features?: CountyFeature[] };
  return Array.isArray(data.features) ? data.features : [];
}

function toHit(match: ParcelMatch): GeocodeHit {
  return {
    label: [match.address, match.place].filter(Boolean).join(", "),
    address: match.address,
    place: match.place,
    latitude: match.latitude,
    longitude: match.longitude,
    parcel: match.geometry,
  };
}

export async function searchParcels(query: string): Promise<GeocodeHit[]> {
  const parsed = parseStreetAddress(query);
  if (!parsed) return [];
  const house = `SitusHouseNo=${sqlText(parsed.house)}`;
  const street = `SitusStreet=${sqlText(parsed.street)}`;
  const attempts = [
    parsed.direction && parsed.city
      ? `${house} AND ${street} AND SitusDirection=${sqlText(parsed.direction)} AND SitusCity LIKE ${sqlText(`${parsed.city}%`)}`
      : "",
    parsed.city ? `${house} AND ${street} AND SitusCity LIKE ${sqlText(`${parsed.city}%`)}` : "",
    !parsed.city && parsed.direction ? `${house} AND ${street} AND SitusDirection=${sqlText(parsed.direction)}` : "",
    !parsed.city ? `${house} AND ${street}` : "",
  ].filter(Boolean);

  const seen = new Set<string>();
  const hits: GeocodeHit[] = [];
  for (const where of attempts) {
    const features = await county({ where });
    for (const feature of features) {
      const match = fromFeature(feature);
      if (!match) continue;
      const key = `${match.latitude.toFixed(5)}:${match.longitude.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push(toHit(match));
      if (hits.length >= 5) return hits;
    }
    if (hits.length > 0) return hits;
  }
  return [];
}

export async function parcelForAddress(address: string, place = ""): Promise<ParcelMatch | null> {
  const hits = await searchParcels([address, place].filter(Boolean).join(", "));
  const hit = hits[0];
  if (!hit?.parcel) return null;
  return {
    address: hit.address,
    place: hit.place,
    latitude: hit.latitude,
    longitude: hit.longitude,
    geometry: hit.parcel,
  };
}

export async function parcelUnder(latitude: number, longitude: number): Promise<ParcelMatch | null> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const features = await county({
    geometry: `${longitude},${latitude}`,
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
  });
  const match = fromFeature(features[0] ?? {});
  return match;
}
