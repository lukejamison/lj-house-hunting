"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  statusLabel,
  todayInLosAngeles,
  type GeocodeHit,
  type Listing,
  type Status,
} from "@/lib/houses";
import type { MapPin } from "@/components/map-view";
import { aerialPreviewUrl } from "@/lib/map-style";
import { isZillowListingUrl } from "@/lib/zillow-link";
import { Sidebar, type Draft } from "@/components/sidebar";

const MapView = dynamic(() => import("@/components/map-view"), {
  ssr: false,
  loading: () => (
    <div className="map-pane">
      <div className="map-fallback">Loading the South Bay…</div>
    </div>
  ),
});

const FOUND_BY_KEY = "shortlist.foundBy";

type FlyTarget = {
  longitude: number;
  latitude: number;
  zoom: number;
  token: number;
};

function blankDraft(seed?: {
  address?: string;
  place?: string;
  latitude?: number;
  longitude?: number;
  touched?: boolean;
  listingUrl?: string;
}): Draft {
  let foundBy = "";
  try {
    foundBy = localStorage.getItem(FOUND_BY_KEY) ?? "";
  } catch {
    foundBy = "";
  }
  return {
    id: null,
    address: seed?.address ?? "",
    place: seed?.place ?? "",
    latitude: seed?.latitude ?? null,
    longitude: seed?.longitude ?? null,
    foundOn: todayInLosAngeles(),
    foundBy,
    status: "not_viewed",
    price: "",
    beds: "",
    baths: "",
    sqft: "",
    schoolElementary: "",
    schoolMiddle: "",
    schoolHigh: "",
    listingUrl: seed?.listingUrl ?? "",
    notes: "",
    addressTouched: seed?.touched ?? false,
  };
}

function draftFromListing(listing: Listing): Draft {
  return {
    id: listing.id,
    address: listing.address,
    place: listing.place,
    latitude: listing.latitude,
    longitude: listing.longitude,
    foundOn: listing.foundOn,
    foundBy: listing.foundBy,
    status: listing.status,
    price: listing.price == null ? "" : String(listing.price),
    beds: listing.beds == null ? "" : String(listing.beds),
    baths: listing.baths == null ? "" : String(listing.baths),
    sqft: listing.sqft == null ? "" : String(listing.sqft),
    schoolElementary: listing.schoolElementary == null ? "" : String(listing.schoolElementary),
    schoolMiddle: listing.schoolMiddle == null ? "" : String(listing.schoolMiddle),
    schoolHigh: listing.schoolHigh == null ? "" : String(listing.schoolHigh),
    listingUrl: listing.listingUrl,
    notes: listing.notes,
    addressTouched: true,
  };
}

function draftIsDirty(draft: Draft): boolean {
  if (draft.id) return true;
  return (
    draft.addressTouched ||
    draft.address.trim() !== "" ||
    draft.place.trim() !== "" ||
    draft.notes.trim() !== "" ||
    draft.price.trim() !== "" ||
    draft.listingUrl.trim() !== "" ||
    draft.beds.trim() !== "" ||
    draft.baths.trim() !== "" ||
    draft.sqft.trim() !== "" ||
    draft.schoolElementary.trim() !== "" ||
    draft.schoolMiddle.trim() !== "" ||
    draft.schoolHigh.trim() !== ""
  );
}

function payloadFromDraft(draft: Draft) {
  return {
    address: draft.address,
    place: draft.place,
    latitude: draft.latitude,
    longitude: draft.longitude,
    foundOn: draft.foundOn,
    foundBy: draft.foundBy,
    status: draft.status,
    price: draft.price,
    beds: draft.beds,
    baths: draft.baths,
    sqft: draft.sqft,
    schoolElementary: draft.schoolElementary,
    schoolMiddle: draft.schoolMiddle,
    schoolHigh: draft.schoolHigh,
    listingUrl: draft.listingUrl,
    notes: draft.notes,
  };
}

async function send(url: string, method: string, body?: unknown): Promise<Listing> {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json().catch(() => ({}))) as { error?: unknown; listing?: Listing };
  if (!response.ok || !data.listing) {
    throw new Error(typeof data.error === "string" ? data.error : "Something went wrong.");
  }
  return data.listing;
}

export function Dashboard() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [storage, setStorage] = useState<"d1" | "local" | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error" | "unconfigured">("loading");
  const [loadError, setLoadError] = useState("");
  const [hidden, setHidden] = useState<Status[]>([]);
  const [query, setQuery] = useState("");
  const [zillowLink, setZillowLink] = useState("");
  const [zillowError, setZillowError] = useState("");
  const [importing, setImporting] = useState(false);
  const [results, setResults] = useState<GeocodeHit[]>([]);
  const [searchError, setSearchError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [banner, setBanner] = useState("");
  const [saving, setSaving] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [flyTo, setFlyTo] = useState<FlyTarget | null>(null);
  const lookupToken = useRef(0);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const load = useCallback(async () => {
    setLoadState("loading");
    try {
      const response = await fetch("/api/listings");
      const data = (await response.json().catch(() => ({}))) as {
        error?: unknown;
        listings?: Listing[];
        storage?: string;
      };
      if (response.status === 503) {
        setListings([]);
        setStorage(null);
        setLoadState("unconfigured");
        setLoadError(
          typeof data.error === "string"
            ? data.error
            : "Connect Cloudflare D1 to save houses.",
        );
        return;
      }
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Couldn't load houses.");
      }
      setListings(data.listings ?? []);
      setStorage(data.storage === "d1" ? "d1" : "local");
      setLoadState("ready");
      setLoadError("");
    } catch (error) {
      setLoadState("error");
      setLoadError(error instanceof Error ? error.message : "Couldn't load houses.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const phonePane = draft ? "form" : selectedId ?? (placing ? "place" : "list");

  useEffect(() => {
    if (!window.matchMedia("(max-width: 800px)").matches) return;
    const sidebar = document.querySelector(".sidebar");
    if (sidebar instanceof HTMLElement) sidebar.scrollTo({ top: 0 });
  }, [phonePane]);

  useEffect(() => {
    const sidebar = document.querySelector(".sidebar");
    if (!(sidebar instanceof HTMLElement)) return;

    const reveal = (target: HTMLElement) => {
      if (!window.matchMedia("(max-width: 800px)").matches || !sidebar.contains(target)) return;
      const limit = window.visualViewport?.height ?? window.innerHeight;
      const rect = target.getBoundingClientRect();
      if (rect.bottom > limit - 16) sidebar.scrollTop += rect.bottom - (limit - 28);
      else if (rect.top < 8) sidebar.scrollTop += rect.top - 12;
    };

    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement) reveal(event.target);
    };
    const onResize = () => {
      if (document.activeElement instanceof HTMLElement) reveal(document.activeElement);
    };

    sidebar.addEventListener("focusin", onFocus);
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      sidebar.removeEventListener("focusin", onFocus);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setSearchError("");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        const data = (await response.json().catch(() => ({}))) as {
          results?: GeocodeHit[];
          error?: unknown;
        };
        if (!response.ok) {
          setResults([]);
          setSearchError(
            typeof data.error === "string"
              ? data.error
              : "Address search is unavailable. You can still click the map.",
          );
          return;
        }
        setResults(data.results ?? []);
        setSearchError("");
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        setSearchError("Address search is unavailable. You can still click the map.");
      }
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  const requestLeave = useCallback(() => {
    const current = draftRef.current;
    if (!current || !draftIsDirty(current)) return true;
    return window.confirm("Leave this house without saving?");
  }, []);

  const upsert = useCallback((listing: Listing) => {
    setListings((current) => {
      const next = current.some((item) => item.id === listing.id)
        ? current.map((item) => (item.id === listing.id ? listing : item))
        : [listing, ...current];
      return next.sort(
        (a, b) => b.foundOn.localeCompare(a.foundOn) || a.address.localeCompare(b.address),
      );
    });
  }, []);

  const lookup = useCallback(async (latitude: number, longitude: number) => {
    const token = ++lookupToken.current;
    setLookingUp(true);
    try {
      const response = await fetch(`/api/geocode?lat=${latitude}&lng=${longitude}`);
      const data = (await response.json().catch(() => ({}))) as { result?: GeocodeHit | null };
      if (token !== lookupToken.current) return;
      const hit = data.result;
      if (!hit) return;
      setDraft((current) => {
        if (!current || current.addressTouched) return current;
        return { ...current, address: hit.address, place: hit.place || current.place };
      });
    } finally {
      if (token === lookupToken.current) setLookingUp(false);
    }
  }, []);

  const actions = useRef({
    requestLeave,
    clearResults: () => setResults([]),
  });
  actions.current = {
    requestLeave,
    clearResults: () => setResults([]),
  };

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (results.length > 0) {
        actions.current.clearResults();
        return;
      }
      if (!draftRef.current) {
        setSelectedId(null);
        setPlacing(false);
        return;
      }
      if (!actions.current.requestLeave()) return;
      const id = draftRef.current.id;
      setDraft(null);
      setBanner("");
      setSelectedId(id);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [results.length]);

  const selected = listings.find((listing) => listing.id === selectedId) ?? null;
  const visible = listings.filter((listing) => !hidden.includes(listing.status));

  const pins = useMemo<MapPin[]>(() => {
    const items: MapPin[] = listings
      .filter(
        (listing) =>
          listing.id !== draft?.id &&
          (!hidden.includes(listing.status) || listing.id === selectedId),
      )
      .map((listing) => ({
        id: listing.id,
        latitude: listing.latitude,
        longitude: listing.longitude,
        status: listing.status,
        label: `${listing.address}, ${statusLabel(listing.status)}`,
        selected: listing.id === selectedId && !draft,
        draggable: listing.id === selectedId && !draft,
        imageUrl: isZillowListingUrl(listing.listingUrl)
          ? aerialPreviewUrl(listing.latitude, listing.longitude)
          : undefined,
      }));
    if (draft?.latitude != null && draft.longitude != null) {
      items.push({
        id: "draft",
        latitude: draft.latitude,
        longitude: draft.longitude,
        status: draft.id ? draft.status : "draft",
        label: draft.address || "New house",
        selected: true,
        draggable: true,
        imageUrl: isZillowListingUrl(draft.listingUrl)
          ? aerialPreviewUrl(draft.latitude, draft.longitude)
          : undefined,
      });
    }
    return items;
  }, [listings, hidden, selectedId, draft]);

  const hint = draft
    ? null
    : placing
      ? "Click the spot where the house is."
      : listings.length === 0 && loadState === "ready"
        ? "Click the map to mark a house."
        : null;

  function fly(longitude: number, latitude: number, zoom: number) {
    setFlyTo({ longitude, latitude, zoom, token: Date.now() });
  }

  async function onImportLink() {
    const url = zillowLink.trim();
    if (!url) return;
    if (!requestLeave()) return;
    setImporting(true);
    setZillowError("");
    try {
      const response = await fetch("/api/listing-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: unknown;
        address?: string;
        place?: string;
        latitude?: number;
        longitude?: number;
        listingUrl?: string;
      };
      if (
        !response.ok ||
        typeof data.address !== "string" ||
        typeof data.latitude !== "number" ||
        typeof data.longitude !== "number" ||
        typeof data.listingUrl !== "string"
      ) {
        throw new Error(typeof data.error === "string" ? data.error : "Couldn't read that link.");
      }
      setZillowLink("");
      setQuery("");
      setResults([]);
      setSearchError("");
      setSelectedId(null);
      setPlacing(false);
      setDraft(
        blankDraft({
          address: data.address,
          place: typeof data.place === "string" ? data.place : "",
          latitude: data.latitude,
          longitude: data.longitude,
          touched: true,
          listingUrl: data.listingUrl,
        }),
      );
      setBanner("Address and pin are filled in. Add the price and the school scores from the Zillow page, then save.");
      fly(data.longitude, data.latitude, 16);
    } catch (error) {
      setZillowError(error instanceof Error ? error.message : "Couldn't read that link.");
    } finally {
      setImporting(false);
    }
  }

  function onAdd() {
    if (!requestLeave()) return;
    setDraft(null);
    setSelectedId(null);
    setBanner("");
    setPlacing(true);
  }

  function onChooseHit(hit: GeocodeHit) {
    if (!requestLeave()) return;
    setQuery("");
    setResults([]);
    setSearchError("");
    setSelectedId(null);
    setPlacing(false);
    setBanner("");
    setDraft(
      blankDraft({
        address: hit.address,
        place: hit.place,
        latitude: hit.latitude,
        longitude: hit.longitude,
        touched: true,
      }),
    );
    fly(hit.longitude, hit.latitude, 16);
  }

  function onSelect(id: string) {
    if (!requestLeave()) return;
    const listing = listings.find((item) => item.id === id);
    if (!listing) return;
    setDraft(null);
    setPlacing(false);
    setBanner("");
    setSelectedId(id);
    fly(listing.longitude, listing.latitude, 15);
  }

  function onDrop(latitude: number, longitude: number) {
    if (draftRef.current?.id) return;
    if (selectedId && !draftRef.current && !placing) return;
    setPlacing(false);
    setBanner("");
    if (draftRef.current) {
      setDraft({ ...draftRef.current, latitude, longitude });
      if (!draftRef.current.addressTouched) void lookup(latitude, longitude);
      return;
    }
    setSelectedId(null);
    setDraft(blankDraft({ latitude, longitude }));
    void lookup(latitude, longitude);
  }

  function onMove(id: string, latitude: number, longitude: number) {
    if (id === "draft") {
      setDraft((current) => (current ? { ...current, latitude, longitude } : current));
      if (!draftRef.current?.addressTouched) void lookup(latitude, longitude);
      return;
    }
    void moveSaved(id, latitude, longitude);
  }

  async function moveSaved(id: string, latitude: number, longitude: number) {
    const previous = listings.find((listing) => listing.id === id);
    if (!previous) return;
    upsert({ ...previous, latitude, longitude });
    try {
      const listing = await send(`/api/listings/${id}`, "PATCH", { latitude, longitude });
      upsert(listing);
    } catch (error) {
      upsert(previous);
      setBanner(error instanceof Error ? error.message : "Couldn't move that pin.");
    }
  }

  async function onStatus(status: Status) {
    if (!selected || selected.status === status) return;
    const previous = selected;
    upsert({ ...previous, status });
    try {
      const listing = await send(`/api/listings/${previous.id}`, "PATCH", { status });
      upsert(listing);
      setBanner("");
    } catch (error) {
      upsert(previous);
      setBanner(error instanceof Error ? error.message : "Couldn't update the status.");
    }
  }

  function onDraft(patch: Partial<Draft>) {
    setDraft((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      if ("address" in patch) next.addressTouched = true;
      return next;
    });
  }

  async function onSave() {
    const current = draftRef.current;
    if (!current) return;
    if (current.latitude == null || current.longitude == null) {
      setBanner("Drop a pin or pick an address so the house shows on the map.");
      return;
    }
    if (!current.address.trim()) {
      setBanner("Add the street address.");
      return;
    }
    setSaving(true);
    setBanner("");
    try {
      const listing = current.id
        ? await send(`/api/listings/${current.id}`, "PATCH", payloadFromDraft(current))
        : await send("/api/listings", "POST", payloadFromDraft(current));
      try {
        localStorage.setItem(FOUND_BY_KEY, current.foundBy);
      } catch {
        // The name is a convenience, not the listing itself.
      }
      upsert(listing);
      setDraft(null);
      setSelectedId(listing.id);
      setPlacing(false);
    } catch (error) {
      setBanner(error instanceof Error ? error.message : "Couldn't save that house.");
    } finally {
      setSaving(false);
    }
  }

  function onCancel() {
    if (!requestLeave()) return;
    const id = draftRef.current?.id ?? null;
    setDraft(null);
    setBanner("");
    setSelectedId(id);
    setPlacing(false);
  }

  async function onDelete(id: string) {
    if (!window.confirm("Remove this house from the shortlist?")) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/listings/${id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: unknown };
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Couldn't remove that house.");
      }
      setListings((current) => current.filter((listing) => listing.id !== id));
      setDraft(null);
      setSelectedId(null);
      setBanner("");
    } catch (error) {
      setBanner(error instanceof Error ? error.message : "Couldn't remove that house.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="app">
      <Sidebar
        listings={listings}
        visible={visible}
        hidden={hidden}
        storage={storage}
        loadState={loadState}
        loadError={loadError}
        onRetry={() => void load()}
        onToggleStatus={(status) =>
          setHidden((current) =>
            current.includes(status) ? current.filter((item) => item !== status) : [...current, status],
          )
        }
        query={query}
        onQuery={setQuery}
        results={results}
        searchError={searchError}
        onChooseHit={onChooseHit}
        zillowLink={zillowLink}
        onZillowLink={(value) => {
          setZillowLink(value);
          if (zillowError) setZillowError("");
        }}
        onImportLink={() => void onImportLink()}
        importing={importing}
        zillowError={zillowError}
        selected={selected}
        draft={draft}
        banner={banner}
        saving={saving}
        lookingUp={lookingUp}
        onAdd={onAdd}
        onSelect={onSelect}
        onBack={() => {
          setSelectedId(null);
          setBanner("");
        }}
        onEdit={() => {
          if (!selected) return;
          setDraft(draftFromListing(selected));
          setBanner("");
        }}
        onStatus={(status) => void onStatus(status)}
        onDraft={onDraft}
        onSave={() => void onSave()}
        onCancel={onCancel}
        onDelete={(id) => void onDelete(id)}
      />
      <MapView
        pins={pins}
        flyTo={flyTo}
        hint={hint}
        onSelect={onSelect}
        onDrop={onDrop}
        onMove={onMove}
      />
    </div>
  );
}
