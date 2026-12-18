export type ParcelRing = number[][];

export type ParcelGeometry =
  | { type: "Polygon"; coordinates: ParcelRing[] }
  | { type: "MultiPolygon"; coordinates: ParcelRing[][] };

function isRing(value: unknown): value is ParcelRing {
  if (!Array.isArray(value) || value.length < 4 || value.length > 800) return false;
  return value.every(
    (point) =>
      Array.isArray(point) &&
      point.length >= 2 &&
      Number.isFinite(point[0]) &&
      Number.isFinite(point[1]) &&
      point[0] >= -180 &&
      point[0] <= 180 &&
      point[1] >= -90 &&
      point[1] <= 90,
  );
}

export function parcelGeometry(value: unknown): ParcelGeometry | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { type?: unknown; coordinates?: unknown };
  if (record.type === "Polygon" && Array.isArray(record.coordinates) && record.coordinates.every(isRing)) {
    return { type: "Polygon", coordinates: record.coordinates };
  }
  if (
    record.type === "MultiPolygon" &&
    Array.isArray(record.coordinates) &&
    record.coordinates.every((polygon) => Array.isArray(polygon) && polygon.every(isRing))
  ) {
    return { type: "MultiPolygon", coordinates: record.coordinates };
  }
  return null;
}

export function parseParcel(stored: string | null | undefined): ParcelGeometry | null {
  if (!stored || stored === "none") return null;
  try {
    return parcelGeometry(JSON.parse(stored));
  } catch {
    return null;
  }
}

function pointInRing(longitude: number, latitude: number, ring: ParcelRing): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const current = ring[index];
    const earlier = ring[previous];
    const crosses = current[1] > latitude !== earlier[1] > latitude;
    if (!crosses) continue;
    const edge = ((earlier[0] - current[0]) * (latitude - current[1])) / (earlier[1] - current[1]) + current[0];
    if (longitude < edge) inside = !inside;
  }
  return inside;
}

function pointInPolygon(longitude: number, latitude: number, rings: ParcelRing[]): boolean {
  if (!pointInRing(longitude, latitude, rings[0] ?? [])) return false;
  return !rings.slice(1).some((hole) => pointInRing(longitude, latitude, hole));
}

export function pointInParcel(latitude: number, longitude: number, geometry: ParcelGeometry): boolean {
  if (geometry.type === "Polygon") return pointInPolygon(longitude, latitude, geometry.coordinates);
  return geometry.coordinates.some((polygon) => pointInPolygon(longitude, latitude, polygon));
}
