export const DRIVE_PLACES = [
  {
    id: "buckingham",
    name: "Buckingham Pkwy, Culver City",
    latitude: 33.99079191,
    longitude: -118.37941298,
  },
  {
    id: "civic",
    name: "Civic Center Dr, Beverly Hills",
    latitude: 34.07423305,
    longitude: -118.39846162,
  },
] as const;

export type DriveTrip = {
  id: string;
  name: string;
  minutes: number;
  label: string;
};

export function formatDriveMinutes(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (rest === 0) return `${hours} hr`;
  return `${hours} hr ${rest} min`;
}

export function tripsFromDurations(row: unknown): DriveTrip[] {
  if (!Array.isArray(row)) return [];
  const trips: DriveTrip[] = [];
  DRIVE_PLACES.forEach((place, index) => {
    const seconds = row[index];
    if (typeof seconds !== "number") return;
    const label = formatDriveMinutes(seconds);
    if (!label) return;
    trips.push({
      id: place.id,
      name: place.name,
      minutes: Math.max(1, Math.round(seconds / 60)),
      label,
    });
  });
  return trips;
}

export function isAppleMapsDevice(userAgent: string, platform = "", touchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return platform === "MacIntel" && touchPoints > 1;
}

export function isAndroidDevice(userAgent: string): boolean {
  return /Android/i.test(userAgent);
}

export function nativeMapsUrl(
  latitude: number,
  longitude: number,
  label: string,
  device: { userAgent: string; platform?: string; touchPoints?: number },
): string {
  const lat = latitude.toFixed(6);
  const lng = longitude.toFixed(6);
  const name = encodeURIComponent(label);
  if (isAppleMapsDevice(device.userAgent, device.platform ?? "", device.touchPoints ?? 0)) {
    return `https://maps.apple.com/?ll=${lat},${lng}&q=${name}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
