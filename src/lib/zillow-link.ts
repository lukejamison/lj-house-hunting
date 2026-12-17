const ZILLOW_HOSTS = new Set(["zillow.com", "www.zillow.com"]);

export class ZillowLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZillowLinkError";
  }
}

export type ParsedZillowLink = {
  listingUrl: string;
  addressQuery: string;
};

const FULL_LINK_HELP =
  "That link doesn't include the street. Open the listing and copy the full address-bar link, like zillow.com/homedetails/1423-Ocean-Ave-Santa-Monica-CA-90401/…";

function normalizeInput(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(www\.)?zillow\.com\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

export function isZillowListingUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && ZILLOW_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export function parseZillowLink(raw: string): ParsedZillowLink {
  if (raw.trim().length > 2000) {
    throw new ZillowLinkError("That link is too long.");
  }

  let url: URL;
  try {
    url = new URL(normalizeInput(raw));
  } catch {
    throw new ZillowLinkError("That doesn't look like a Zillow link.");
  }

  if (url.username || url.password) {
    throw new ZillowLinkError("That doesn't look like a Zillow listing.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ZillowLinkError("That doesn't look like a Zillow link.");
  }
  if (!ZILLOW_HOSTS.has(url.hostname)) {
    throw new ZillowLinkError("Paste a zillow.com listing link from the address bar.");
  }

  const parts = url.pathname.split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  const detailsAt = parts.findIndex((part) => part.toLowerCase() === "homedetails");
  const slug = detailsAt === -1 ? "" : (parts[detailsAt + 1] ?? "");
  if (!slug || /_zpid$/i.test(slug) || !/\d/.test(slug) || slug.length > 300) {
    throw new ZillowLinkError(FULL_LINK_HELP);
  }

  const addressQuery = slug.replace(/-/g, " ").replace(/\s+/g, " ").trim();
  const canonical = new URL("https://www.zillow.com");
  canonical.pathname = `/homedetails/${parts.slice(detailsAt + 1).join("/")}`;
  return { listingUrl: canonical.toString(), addressQuery };
}
