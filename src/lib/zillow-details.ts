const DETAILS_URL = "https://n8n.lukejamison.co/webhook/zillow-get";
const NOTES_LIMIT = 4000;

export type ZillowFacts = {
  price: string;
  beds: string;
  baths: string;
  sqft: string;
  notes: string;
};

export function parseZillowFacts(payload: unknown): ZillowFacts | null {
  let value = payload;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      value = JSON.parse(trimmed) as unknown;
    } catch {
      return null;
    }
  }

  const row = firstRow(value);
  if (!row) return null;

  const facts: ZillowFacts = {
    price: money(row.price),
    beds: whole(row.beds, 50),
    baths: decimal(row.baths),
    sqft: whole(row.sqft, 100_000),
    notes: description(row.info),
  };
  if (!facts.price && !facts.beds && !facts.baths && !facts.sqft && !facts.notes) return null;
  return facts;
}

export async function fetchZillowFacts(listingUrl: string): Promise<ZillowFacts | null> {
  const endpoint = new URL(DETAILS_URL);
  endpoint.searchParams.set("url", listingUrl);
  try {
    const response = await fetch(endpoint, {
      signal: AbortSignal.timeout(20_000),
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (!text.trim()) return null;
    return parseZillowFacts(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

function firstRow(value: unknown): Record<string, unknown> | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate || typeof candidate !== "object") return null;
  return candidate as Record<string, unknown>;
}

function rawText(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") return value.trim();
  return "";
}

function money(value: unknown): string {
  const text = rawText(value).replace(/[$,\s]/g, "");
  if (!text) return "";
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100_000_000) return "";
  const rounded = Math.round(numeric);
  if (Math.abs(numeric - rounded) > 0.001) return "";
  return String(rounded);
}

function whole(value: unknown, max: number): string {
  const text = rawText(value)
    .replace(/,/g, "")
    .replace(/\s*(?:sq\.?\s*ft|sqft|sf|bd|beds|bedrooms?)\s*$/i, "");
  if (!text) return "";
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > max || !Number.isInteger(numeric)) return "";
  return String(numeric);
}

function decimal(value: unknown): string {
  const text = rawText(value)
    .replace(/,/g, "")
    .replace(/\s*(?:ba|baths?)\s*$/i, "");
  if (!text) return "";
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 50) return "";
  const rounded = Math.round(numeric * 10) / 10;
  return String(rounded);
}

function description(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.slice(0, NOTES_LIMIT);
}
