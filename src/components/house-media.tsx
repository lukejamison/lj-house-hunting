"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { HouseMedia, UploadMode } from "@/lib/media";
import {
  formatByteLimit,
  formatMediaAdded,
  PHOTO_BYTES,
  VIDEO_BYTES,
  type MediaCount,
} from "@/lib/media-kinds";
import {
  enqueueUploads,
  subscribeUploads,
  uploadGeneration,
  uploadGenerationServer,
  uploadJobs,
  uploadJobsServer,
  uploadSummary,
} from "@/lib/upload-queue";

// iOS throws away the photo when the file input is clipped, or when `accept`
// lists specific types it does not recognize. A fresh input on the page,
// asking only for images and videos, is what the photo sheet will hand back.
function chooseFiles(onChosen: (files: File[]) => void): { release: () => void } {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*,video/*";
  input.multiple = true;
  input.tabIndex = -1;
  input.setAttribute("aria-hidden", "true");
  input.style.position = "fixed";
  input.style.left = "0";
  input.style.top = "0";
  input.style.width = "100%";
  input.style.height = "48px";
  input.style.opacity = "0.01";
  input.style.fontSize = "16px";
  document.body.appendChild(input);

  let settled = false;
  let obscured = false;
  let poll = 0;

  const onVisibility = () => {
    if (document.visibilityState === "hidden") markObscured();
    else returned();
  };

  const stopWatching = () => {
    input.removeEventListener("change", take);
    input.removeEventListener("cancel", dismiss);
    window.removeEventListener("blur", markObscured);
    window.removeEventListener("focus", returned);
    document.removeEventListener("visibilitychange", onVisibility);
    window.clearTimeout(poll);
  };

  const take = () => {
    if (settled) return;
    const chosen = Array.from(input.files ?? []);
    if (chosen.length === 0) return;
    settled = true;
    stopWatching();
    onChosen(chosen);
  };

  const dismiss = () => {
    if (settled) return;
    settled = true;
    stopWatching();
    input.remove();
  };

  const markObscured = () => {
    obscured = true;
  };

  const returned = () => {
    if (settled || !obscured || document.visibilityState === "hidden") return;
    obscured = false;
    let tries = 0;
    const check = () => {
      if (settled) return;
      if ((input.files?.length ?? 0) > 0) {
        take();
        return;
      }
      tries += 1;
      if (tries < 8) poll = window.setTimeout(check, 250);
      else dismiss();
    };
    window.clearTimeout(poll);
    poll = window.setTimeout(check, 400);
  };

  input.addEventListener("change", take);
  input.addEventListener("cancel", dismiss);
  window.addEventListener("blur", markObscured);
  window.addEventListener("focus", returned);
  document.addEventListener("visibilitychange", onVisibility);
  input.click();
  window.setTimeout(() => {
    input.style.pointerEvents = "none";
  }, 0);

  return {
    release() {
      settled = true;
      stopWatching();
      input.value = "";
      input.remove();
    },
  };
}

export function HouseMedia({
  listingId,
  onCount,
  coverUrl,
  dismissed = false,
}: {
  listingId: string;
  onCount?: (count: MediaCount) => void;
  coverUrl?: string;
  dismissed?: boolean;
}) {
  const [media, setMedia] = useState<HouseMedia[]>([]);
  const [uploads, setUploads] = useState<UploadMode>("local");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [unpreviewable, setUnpreviewable] = useState<string[]>([]);
  const onCountRef = useRef(onCount);
  const seenGeneration = useRef(0);
  onCountRef.current = onCount;
  const jobs = useSyncExternalStore(subscribeUploads, uploadJobs, uploadJobsServer);
  const generation = useSyncExternalStore(subscribeUploads, uploadGeneration, uploadGenerationServer);
  const listingJobs = jobs.filter((job) => job.listingId === listingId);
  const busy = removing ? "Removing…" : uploadSummary(listingJobs);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/listings/${listingId}/media`);
    const data = (await response.json().catch(() => ({}))) as {
      media?: HouseMedia[];
      uploads?: UploadMode;
      error?: unknown;
    };
    if (!response.ok) {
      throw new Error(typeof data.error === "string" ? data.error : "Couldn't load photos and videos.");
    }
    const next = data.media ?? [];
    setMedia(next);
    if (data.uploads) setUploads(data.uploads);
    onCountRef.current?.({
      photos: next.filter((item) => item.kind === "photo").length,
      videos: next.filter((item) => item.kind === "video").length,
    });
  }, [listingId]);

  useEffect(() => {
    if (generation === seenGeneration.current) return;
    seenGeneration.current = generation;
    void refresh().catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : "Couldn't load photos and videos.");
    });
  }, [generation, refresh]);

  useEffect(() => {
    let cancelled = false;
    void refresh().catch((loadError: unknown) => {
      if (!cancelled) {
        setError(loadError instanceof Error ? loadError.message : "Couldn't load photos and videos.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  function onFiles(files: File[]) {
    if (files.length === 0) {
      setError("That photo didn't come through. Try choosing it again.");
      return;
    }
    setError("");
    enqueueUploads(listingId, files, uploads);
  }

  async function onRemove(item: HouseMedia) {
    if (!window.confirm(`Remove ${item.name || "this file"} from the house?`)) return;
    setError("");
    setRemoving(true);
    try {
      const response = await fetch(`/api/listings/${listingId}/media/${item.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: unknown };
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Couldn't remove that file.");
      }
      await refresh();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Couldn't remove that file.");
    } finally {
      setRemoving(false);
    }
  }

  const cover = coverUrl?.trim() ?? "";
  const shots = [
    ...(cover && !media.some((item) => item.url === cover)
      ? [{ id: "listing-photo", kind: "photo" as const, url: cover, name: "Listing photo", removable: false }]
      : []),
    ...media.map((item) => ({ ...item, removable: true })),
  ];

  return (
    <section className="media-block">
      <h3>Photos and videos</h3>
      {shots.length > 0 ? (
        <div className={dismissed ? "media-gallery is-dismissed" : "media-gallery"}>
          {shots.map((item) => (
            <figure key={item.id} className={item.kind === "video" ? "media-card is-video" : "media-card"}>
              {item.kind === "video" ? (
                <span className="media-frame">
                  <video src={item.url} controls playsInline preload="metadata" />
                </span>
              ) : unpreviewable.includes(item.id) ? (
                <a className="media-fallback" href={item.url} target="_blank" rel="noreferrer">
                  Open photo
                </a>
              ) : (
                <span className="media-frame">
                  <img
                    src={item.url}
                    alt={item.name || "House photo"}
                    onError={() => setUnpreviewable((current) => current.includes(item.id) ? current : [...current, item.id])}
                  />
                </span>
              )}
              <figcaption>
                <span className="media-caption">
                  <span>{item.name}</span>
                  {"createdAt" in item && item.createdAt ? (
                    <span className="media-added">{formatMediaAdded(item.createdAt)}</span>
                  ) : null}
                </span>
                {item.removable ? (
                  <button
                    type="button"
                    onClick={() => {
                      const saved = media.find((entry) => entry.id === item.id);
                      if (saved) void onRemove(saved);
                    }}
                    disabled={removing}
                  >
                    Remove
                  </button>
                ) : null}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="hint">No photos or videos on this house yet.</p>
      )}
      {uploads === "unavailable" ? (
        <p className="banner">Photo and video uploads aren't connected on this deploy yet.</p>
      ) : (
        <button
          type="button"
          className="secondary file-button"
          disabled={removing}
          onClick={() => {
            const picker = chooseFiles((chosen) => {
              onFiles(chosen);
              picker.release();
            });
          }}
        >
          Add photos or videos
        </button>
      )}
      <p className="hint">
        Everyone who opens this app can see these. Photos up to {formatByteLimit(PHOTO_BYTES)}. Videos up to {formatByteLimit(VIDEO_BYTES)}.
      </p>
      {listingJobs.some((job) => job.status === "error")
        ? listingJobs
            .filter((job) => job.status === "error")
            .map((job) => (
              <p key={job.id} className="banner media-error" role="alert">
                {job.name}: {job.error}
              </p>
            ))
        : null}
      {busy ? <p className="banner" role="status">{busy}</p> : null}
      {error ? <p className="banner media-error" role="alert">{error}</p> : null}
    </section>
  );
}
