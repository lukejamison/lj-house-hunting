"use client";

import { useEffect, useRef } from "react";
import { HouseMedia } from "@/components/house-media";
import { ThemeToggle } from "@/components/theme-toggle";
import { UploadBanner } from "@/components/upload-banner";
import { HouseTrip } from "@/components/house-trip";
import { HouseVotes } from "@/components/house-votes";
import { formatMediaCount, type MediaCount } from "@/lib/media-kinds";
import { formatVoteLine, type Vote } from "@/lib/vote-kinds";
import {
  STATUSES,
  formatFacts,
  formatFoundOn,
  formatSchools,
  formatPrice,
  safeHref,
  statusHint,
  statusLabel,
  type GeocodeHit,
  type Listing,
  type Status,
} from "@/lib/houses";

export type Draft = {
  id: string | null;
  address: string;
  place: string;
  latitude: number | null;
  longitude: number | null;
  foundOn: string;
  foundBy: string;
  status: Status;
  price: string;
  beds: string;
  baths: string;
  sqft: string;
  schoolElementary: string;
  schoolMiddle: string;
  schoolHigh: string;
  listingUrl: string;
  photoUrl: string;
  notes: string;
  addressTouched: boolean;
};

type SidebarProps = {
  listings: Listing[];
  visible: Listing[];
  hidden: Status[];
  storage: "d1" | "local" | null;
  loadState: "loading" | "ready" | "error" | "unconfigured";
  loadError: string;
  onRetry: () => void;
  onToggleStatus: (status: Status) => void;
  query: string;
  onQuery: (value: string) => void;
  results: GeocodeHit[];
  searchError: string;
  onChooseHit: (hit: GeocodeHit) => void;
  zillowLink: string;
  onZillowLink: (value: string) => void;
  onImportLink: () => void;
  importing: boolean;
  zillowError: string;
  selected: Listing | null;
  draft: Draft | null;
  banner: string;
  saving: boolean;
  lookingUp: boolean;
  onAdd: () => void;
  onSelect: (id: string) => void;
  onBack: () => void;
  onEdit: () => void;
  onStatus: (status: Status) => void;
  onDraft: (patch: Partial<Draft>) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: (id: string) => void;
  mediaCounts: Record<string, MediaCount>;
  onMediaCount: (listingId: string, count: MediaCount) => void;
  votes: Record<string, Vote[]>;
  onVotes: (listingId: string, votes: Vote[]) => void;
};

function houseCount(count: number): string {
  return count === 1 ? "1 house" : `${count} houses`;
}

function StatusChips({
  pressed,
  counts,
  onToggle,
}: {
  pressed: (status: Status) => boolean;
  counts?: Record<Status, number>;
  onToggle: (status: Status) => void;
}) {
  return (
    <div className={counts ? "filters" : "picker"} role="group" aria-label={counts ? "Filter by status" : "Status"}>
      {STATUSES.map((status) => (
        <button
          key={status.id}
          type="button"
          className="chip"
          data-status={status.id}
          aria-pressed={pressed(status.id)}
          onClick={() => onToggle(status.id)}
        >
          <span className="dot" aria-hidden="true" />
          {status.label}
          {counts ? <span className="count">{counts[status.id]}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Sidebar({
  listings,
  visible,
  hidden,
  storage,
  loadState,
  loadError,
  onRetry,
  onToggleStatus,
  query,
  onQuery,
  results,
  searchError,
  onChooseHit,
  zillowLink,
  onZillowLink,
  onImportLink,
  importing,
  zillowError,
  selected,
  draft,
  banner,
  saving,
  lookingUp,
  onAdd,
  onSelect,
  onBack,
  onEdit,
  onStatus,
  onDraft,
  onSave,
  onCancel,
  onDelete,
  mediaCounts,
  onMediaCount,
  votes,
  onVotes,
}: SidebarProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const viewKey = draft?.id ?? selected?.id ?? "";
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = 0;
    const sidebar = body.closest(".sidebar");
    if (sidebar instanceof HTMLElement) sidebar.scrollTop = 0;
  }, [viewKey]);
  const counts = Object.fromEntries(STATUSES.map((status) => [status.id, 0])) as Record<Status, number>;
  for (const listing of listings) counts[listing.status] += 1;

  return (
    <aside className="sidebar">
      <header className="sidebar-head">
        <p className="eyebrow">South Bay</p>
        <div className="head-row">
          <h1 className="wordmark">Shortlist</h1>
          <ThemeToggle />
        </div>
        <p className="lede">Houses we&apos;re finding, from Santa Monica through Redondo and Torrance.</p>
      </header>
      <div className="search-wrap">
        <label className="field">
          <span className="sr-only">Search an address</span>
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && results[0]) {
                event.preventDefault();
                onChooseHit(results[0]);
              }
            }}
            placeholder="Search an address"
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="address-results"
            aria-label="Search an address"
          />
        </label>
        <form
          className="link-row"
          onSubmit={(event) => {
            event.preventDefault();
            onImportLink();
          }}
        >
          <label className="field">
            <span className="sr-only">Zillow link</span>
            <input
              value={zillowLink}
              onChange={(event) => onZillowLink(event.target.value)}
              placeholder="Paste a Zillow link"
              autoComplete="off"
              spellCheck={false}
              inputMode="url"
              aria-label="Zillow link"
            />
          </label>
          <button type="submit" className="secondary" disabled={importing || zillowLink.trim() === ""}>
            {importing ? "Reading…" : "Use link"}
          </button>
        </form>
        <p className="hint tight">Fills the address, price, size, and description, puts the pin on the lot, and draws the property line. Type the school scores from the listing.</p>
        {zillowError ? <p className="search-error">{zillowError}</p> : null}
        {searchError ? <p className="search-error">{searchError}</p> : null}
        {results.length > 0 ? (
          <ul id="address-results" className="results" role="listbox">
            {results.map((hit) => (
              <li key={`${hit.latitude}:${hit.longitude}:${hit.label}`}>
                <button type="button" role="option" onClick={() => onChooseHit(hit)}>
                  {hit.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <UploadBanner onMediaCount={onMediaCount} />
      <div className="sidebar-body" ref={bodyRef}>
        {loadState === "loading" ? <p className="meta">Loading houses…</p> : null}
        {loadState === "error" ? (
          <div className="notice">
            <h2>Couldn&apos;t load the list</h2>
            <p>{loadError}</p>
            <div className="actions">
              <button type="button" className="secondary" onClick={onRetry}>
                Try again
              </button>
            </div>
          </div>
        ) : null}
        {loadState === "unconfigured" ? (
          <div className="notice">
            <h2>Connect storage to save houses</h2>
            <p>{loadError}</p>
          </div>
        ) : null}

        {draft ? (
          <HouseForm
            draft={draft}
            banner={banner}
            saving={saving}
            lookingUp={lookingUp}
            onDraft={onDraft}
            onSave={onSave}
            onCancel={onCancel}
            onDelete={onDelete}
            onMediaCount={onMediaCount}
          />
        ) : selected ? (
          <HouseDetail
            listing={selected}
            banner={banner}
            saving={saving}
            onBack={onBack}
            onEdit={onEdit}
            onStatus={onStatus}
            onDelete={() => onDelete(selected.id)}
            onMediaCount={onMediaCount}
            votes={votes[selected.id] ?? []}
            onVotes={(next) => onVotes(selected.id, next)}
          />
        ) : (
          <HouseList
            listings={listings}
            visible={visible}
            hidden={hidden}
            counts={counts}
            loadState={loadState}
            storage={storage}
            onToggleStatus={onToggleStatus}
            onAdd={() => {
              onAdd();
              if (!window.matchMedia("(max-width: 800px)").matches) searchRef.current?.focus();
            }}
            onSelect={onSelect}
            mediaCounts={mediaCounts}
            votes={votes}
          />
        )}
      </div>
    </aside>
  );
}

function HouseList({
  listings,
  visible,
  hidden,
  counts,
  loadState,
  storage,
  onToggleStatus,
  onAdd,
  onSelect,
  mediaCounts,
  votes,
}: {
  listings: Listing[];
  visible: Listing[];
  hidden: Status[];
  counts: Record<Status, number>;
  loadState: SidebarProps["loadState"];
  storage: SidebarProps["storage"];
  onToggleStatus: (status: Status) => void;
  onAdd: () => void;
  onSelect: (id: string) => void;
  mediaCounts: Record<string, MediaCount>;
  votes: Record<string, Vote[]>;
}) {
  const heading =
    hidden.length === 0 ? houseCount(listings.length) : `${visible.length} of ${listings.length} shown`;

  return (
    <>
      <StatusChips pressed={(status) => !hidden.includes(status)} counts={counts} onToggle={onToggleStatus} />
      <div className="list-head">
        <h2>{heading}</h2>
        <button type="button" className="primary" onClick={onAdd}>
          Add a house
        </button>
      </div>
      {loadState === "ready" && listings.length === 0 ? (
        <div className="empty">
          <h2>No houses yet</h2>
          <p>Search an address, paste a Zillow link, or click the map. Santa Monica, Redondo Beach, and Torrance are already in view.</p>
        </div>
      ) : null}
      {loadState === "ready" && listings.length > 0 && visible.length === 0 ? (
        <div className="empty">
          <h2>Nothing in this view</h2>
          <p>Turn a status back on to see those houses.</p>
        </div>
      ) : null}
      <div className="list">
        {visible.map((listing) => {
          const facts = formatFacts(listing);
          const schools = formatSchools(listing);
          const tally = formatVoteLine(votes[listing.id] ?? []);
          return (
            <button
              key={listing.id}
              id={`house-${listing.id}`}
              type="button"
              className="card"
              data-status={listing.status}
              onClick={() => onSelect(listing.id)}
            >
              <span className="bar" aria-hidden="true" />
              {listing.photoUrl ? (
                <span className="card-photo-wrap">
                  <img src={listing.photoUrl} alt="" />
                </span>
              ) : null}
              <span className="card-body">
                <span className="card-top">
                  <span className="address">{listing.address}</span>
                  <span className="pill">{statusLabel(listing.status)}</span>
                </span>
                {listing.place ? <span className="place">{listing.place}</span> : null}
                <span className="found">Found {formatFoundOn(listing.foundOn)}</span>
                {facts ? <span className="meta">{facts}</span> : null}
                {schools ? <span className="meta">{schools}</span> : null}
                {tally ? <span className="meta">{tally}</span> : null}
                {formatMediaCount(mediaCounts[listing.id]) ? (
                  <span className="meta">{formatMediaCount(mediaCounts[listing.id])}</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
      {storage === "local" ? (
        <p className="storage-note">Saved on this computer. Add the Cloudflare token on Vercel so the family shares one list.</p>
      ) : null}
      {storage === "d1" ? <p className="storage-note">Shared in Cloudflare for everyone who has this app.</p> : null}
    </>
  );
}

function HouseDetail({
  listing,
  banner,
  saving,
  onBack,
  onEdit,
  onStatus,
  onDelete,
  onMediaCount,
  votes,
  onVotes,
}: {
  listing: Listing;
  banner: string;
  saving: boolean;
  onBack: () => void;
  onEdit: () => void;
  onStatus: (status: Status) => void;
  onDelete: () => void;
  onMediaCount: (listingId: string, count: MediaCount) => void;
  votes: Vote[];
  onVotes: (votes: Vote[]) => void;
}) {
  const href = safeHref(listing.listingUrl);
  const facts = [listing.beds != null ? `${listing.beds} bd` : "", listing.baths != null ? `${listing.baths} ba` : "", listing.sqft != null ? `${listing.sqft.toLocaleString("en-US")} sf` : ""]
    .filter(Boolean)
    .join(" · ");
  const schools = formatSchools(listing);

  return (
    <article className="panel">
      <button type="button" className="back" onClick={onBack}>
        All houses
      </button>
      <p className="panel-kicker">{listing.place || "South Bay"}</p>
      <h2>{listing.address}</h2>
      {banner ? <p className="banner">{banner}</p> : null}
      <HouseTrip
        latitude={listing.latitude}
        longitude={listing.longitude}
        label={listing.place ? `${listing.address}, ${listing.place}` : listing.address}
      />
      <section className="detail-card">
        <h3>This house</h3>
        <p className="found">
          Found {formatFoundOn(listing.foundOn)}
          {listing.foundBy ? ` · ${listing.foundBy}` : ""}
        </p>
        {listing.price != null ? <p className="price">{formatPrice(listing.price)}</p> : null}
        {facts ? <p className="meta">{facts}</p> : null}
        {schools ? <p className="meta">{schools}</p> : null}
        <StatusChips pressed={(status) => status === listing.status} onToggle={onStatus} />
        <p className="hint">{statusHint(listing.status)}</p>
        {listing.notes ? <p className="notes">{listing.notes}</p> : null}
      </section>
      <HouseMedia
        listingId={listing.id}
        coverUrl={listing.photoUrl}
        dismissed={listing.status === "dismissed"}
        onCount={(count) => onMediaCount(listing.id, count)}
      />
      <HouseVotes listingId={listing.id} votes={votes} onChange={onVotes} />
      {href ? (
        <a className="zillow-link" href={href} target="_blank" rel="noreferrer">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              d="M6.2 3.2H3.4A1.2 1.2 0 0 0 2.2 4.4v8.2A1.2 1.2 0 0 0 3.4 13.8h8.2a1.2 1.2 0 0 0 1.2-1.2V9.8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M9.2 2.2h4.6v4.6M13.6 2.4 7.4 8.6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Open Zillow listing
        </a>
      ) : null}
      <p className="hint">Drag the pin if the spot is off.</p>
      <div className="actions">
        <button type="button" className="secondary" onClick={onEdit} disabled={saving}>
          Edit details
        </button>
        <button type="button" className="danger" onClick={onDelete} disabled={saving}>
          Remove
        </button>
      </div>
    </article>
  );
}

function HouseForm({
  draft,
  banner,
  saving,
  lookingUp,
  onDraft,
  onSave,
  onCancel,
  onDelete,
  onMediaCount,
}: {
  draft: Draft;
  banner: string;
  saving: boolean;
  lookingUp: boolean;
  onDraft: (patch: Partial<Draft>) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: (id: string) => void;
  onMediaCount: (listingId: string, count: MediaCount) => void;
}) {
  const addressRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 800px)").matches) return;
    addressRef.current?.focus();
  }, []);

  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <button type="button" className="back" onClick={onCancel}>
        {draft.id ? "Back to house" : "All houses"}
      </button>
      <h2 className="panel-title">{draft.id ? "Edit house" : "New house"}</h2>
      {banner ? <p className="banner">{banner}</p> : null}
      <label className="field">
        <span>Address</span>
        <input
          ref={addressRef}
          value={draft.address}
          onChange={(event) => onDraft({ address: event.target.value })}
          autoComplete="street-address"
          spellCheck={false}
          required
          placeholder="1423 Ocean Ave"
        />
      </label>
      {lookingUp ? <p className="lookup">Looking up that spot…</p> : null}
      <label className="field">
        <span>Area</span>
        <input
          value={draft.place}
          onChange={(event) => onDraft({ place: event.target.value })}
          placeholder="Santa Monica"
        />
      </label>
      <div className="grid-2">
        <label className="field">
          <span>Found on</span>
          <input
            type="date"
            value={draft.foundOn}
            onChange={(event) => onDraft({ foundOn: event.target.value })}
            required
          />
        </label>
        <label className="field">
          <span>Found by</span>
          <input
            value={draft.foundBy}
            onChange={(event) => onDraft({ foundBy: event.target.value })}
            placeholder="Alex"
          />
        </label>
      </div>
      <div className="field">
        <span>Status</span>
        <StatusChips pressed={(status) => status === draft.status} onToggle={(status) => onDraft({ status })} />
        <p className="hint">{statusHint(draft.status)}</p>
      </div>
      <div className="grid-2">
        <label className="field">
          <span>Price</span>
          <input
            inputMode="numeric"
            value={draft.price}
            onChange={(event) => onDraft({ price: event.target.value })}
            placeholder="1850000"
          />
        </label>
        <label className="field">
          <span>Listing link</span>
          <input
            value={draft.listingUrl}
            onChange={(event) => onDraft({ listingUrl: event.target.value })}
            placeholder="https://"
            spellCheck={false}
          />
        </label>
      </div>
      <div className="grid-3">
        <label className="field">
          <span>Beds</span>
          <input inputMode="numeric" value={draft.beds} onChange={(event) => onDraft({ beds: event.target.value })} />
        </label>
        <label className="field">
          <span>Baths</span>
          <input inputMode="decimal" value={draft.baths} onChange={(event) => onDraft({ baths: event.target.value })} />
        </label>
        <label className="field">
          <span>Sq ft</span>
          <input inputMode="numeric" value={draft.sqft} onChange={(event) => onDraft({ sqft: event.target.value })} />
        </label>
      </div>
      <div className="field">
        <span>School scores</span>
        <div className="grid-3">
          <label className="field">
            <span>Elementary</span>
            <input
              inputMode="numeric"
              value={draft.schoolElementary}
              onChange={(event) => onDraft({ schoolElementary: event.target.value })}
              placeholder="8"
              aria-label="Elementary school score"
            />
          </label>
          <label className="field">
            <span>Middle</span>
            <input
              inputMode="numeric"
              value={draft.schoolMiddle}
              onChange={(event) => onDraft({ schoolMiddle: event.target.value })}
              placeholder="7"
              aria-label="Middle school score"
            />
          </label>
          <label className="field">
            <span>High</span>
            <input
              inputMode="numeric"
              value={draft.schoolHigh}
              onChange={(event) => onDraft({ schoolHigh: event.target.value })}
              placeholder="9"
              aria-label="High school score"
            />
          </label>
        </div>
        <p className="hint">The 1–10 scores on the Zillow listing. Leave any blank.</p>
      </div>
      <label className="field">
        <span>Notes</span>
        <textarea
          value={draft.notes}
          onChange={(event) => onDraft({ notes: event.target.value })}
          placeholder="Big yard, needs a new roof, open house Sunday."
        />
      </label>
      {draft.id ? (
        <HouseMedia
          listingId={draft.id}
          coverUrl={draft.photoUrl}
          dismissed={draft.status === "dismissed"}
          onCount={(count) => onMediaCount(draft.id!, count)}
        />
      ) : (
        <p className="hint">Save the house first, then you can add photos and videos.</p>
      )}
      {draft.latitude == null ? (
        <p className="hint">Click the map, or pick a search result, to drop the pin.</p>
      ) : (
        <p className="hint">Drag the pin if the spot is off.</p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={saving}>
          {saving ? "Saving…" : "Save house"}
        </button>
        <button type="button" className="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        {draft.id ? (
          <button type="button" className="danger" onClick={() => onDelete(draft.id!)} disabled={saving}>
            Remove
          </button>
        ) : null}
      </div>
    </form>
  );
}
