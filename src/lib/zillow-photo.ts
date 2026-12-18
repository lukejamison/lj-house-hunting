import { isZillowListingUrl } from "@/lib/zillow-link";

const ZILLOW_HOSTS = new Set(["www.zillow.com", "zillow.com"]);
const PHOTO_HOST = "photos.zillowstatic.com";

// Zillow stops ordinary browser requests with a bot check. It still serves the
// public listing page, including the preview photo, to link unfurlers.
const PREVIEW_AGENT = "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)";

export async function firstListingPhoto(listingUrl: string): Promise<string> {
  if (!isZillowListingUrl(listingUrl)) return "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchZillow(listingUrl, controller.signal);
    if (!response?.ok) return "";
    const html = await response.text();
    return photoUrlFromHtml(html);
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

export function photoUrlFromHtml(html: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    if (!/\b(?:property|name)\s*=\s*["']og:image["']/i.test(tag)) continue;
    const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!content) continue;
    const photo = normalizeListingPhoto(decodeHtml(content));
    if (photo) return photo;
  }
  return "";
}

export function normalizeListingPhoto(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.hostname !== PHOTO_HOST) return "";
  if (!url.pathname.startsWith("/fp/")) return "";
  if (!/\.(?:jpe?g|webp|png)$/i.test(url.pathname)) return "";
  url.pathname = url.pathname.replace(/-cc_ft_\d+(\.[a-z0-9]+)$/i, "-cc_ft_384$1");
  url.search = "";
  url.hash = "";
  return url.toString();
}

async function fetchZillow(start: string, signal: AbortSignal): Promise<Response | null> {
  let current = start;
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await fetch(current, {
      redirect: "manual",
      signal,
      headers: {
        Accept: "text/html",
        "User-Agent": PREVIEW_AGENT,
      },
    });
    if (response.status < 300 || response.status >= 400) return response;
    const location = response.headers.get("location");
    if (!location) return null;
    const next = new URL(location, current);
    if (next.protocol !== "https:" || !ZILLOW_HOSTS.has(next.hostname)) return null;
    current = next.toString();
  }
  return null;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
