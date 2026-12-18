"use client";

import { upload } from "@vercel/blob/client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HouseMedia, UploadMode } from "@/lib/media";
import {
  kindForType,
  limitFor,
  mediaPathname,
  normalizeType,
  tooBigMessage,
  type MediaCount,
} from "@/lib/media-kinds";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,video/mp4,video/quicktime,video/webm,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.mp4,.m4v,.mov,.webm";

export function HouseMedia({
  listingId,
  onCount,
}: {
  listingId: string;
  onCount?: (count: MediaCount) => void;
}) {
  const [media, setMedia] = useState<HouseMedia[]>([]);
  const [uploads, setUploads] = useState<UploadMode>("local");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [unpreviewable, setUnpreviewable] = useState<string[]>([]);
  const onCountRef = useRef(onCount);
  onCountRef.current = onCount;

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

  async function onFiles(files: File[]) {
    if (files.length === 0) return;
    setError("");
    for (const file of files) {
      const contentType = normalizeType(file.type, file.name);
      const kind = kindForType(contentType);
      if (!kind) {
        setError("Use a jpeg, png, webp, gif, heic, mp4, mov, or webm.");
        continue;
      }
      if (file.size > limitFor(kind)) {
        setError(tooBigMessage(kind));
        continue;
      }
      setBusy(`Uploading ${file.name}…`);
      try {
        if (uploads === "blob") {
          const blob = await upload(mediaPathname(listingId, file.name), file, {
            access: "public",
            handleUploadUrl: "/api/media/upload",
            clientPayload: JSON.stringify({ listingId, name: file.name }),
            contentType,
            multipart: file.size > 10 * 1024 * 1024,
          });
          const response = await fetch(`/api/listings/${listingId}/media`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: blob.url, name: file.name }),
          });
          const data = (await response.json().catch(() => ({}))) as { error?: unknown };
          if (!response.ok) {
            throw new Error(typeof data.error === "string" ? data.error : "Couldn't save that file.");
          }
        } else {
          const body = new FormData();
          body.set("file", file);
          const response = await fetch(`/api/listings/${listingId}/media`, { method: "POST", body });
          const data = (await response.json().catch(() => ({}))) as { error?: unknown };
          if (!response.ok) {
            throw new Error(typeof data.error === "string" ? data.error : "Couldn't save that file.");
          }
        }
      } catch (uploadError) {
        setError(uploadError instanceof Error ? uploadError.message : "Couldn't save that file.");
      }
    }
    setBusy("");
    try {
      await refresh();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Couldn't load photos and videos.");
    }
  }

  async function onRemove(item: HouseMedia) {
    if (!window.confirm(`Remove ${item.name || "this file"} from the house?`)) return;
    setError("");
    setBusy("Removing…");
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
      setBusy("");
    }
  }

  return (
    <section className="media-block">
      <h3>Photos and videos</h3>
      <p className="hint">Everyone who opens this app can see what you add. Photos up to 15 MB. Videos up to 100 MB.</p>
      {uploads === "unavailable" ? (
        <p className="banner">Photo and video uploads aren't connected on this deploy yet.</p>
      ) : (
        <label className="secondary file-button">
          {busy || "Add photos or videos"}
          <input
            type="file"
            accept={ACCEPT}
            multiple
            disabled={busy !== ""}
            onChange={(event) => {
              const chosen = [...(event.target.files ?? [])];
              event.target.value = "";
              void onFiles(chosen);
            }}
          />
        </label>
      )}
      {error ? <p className="banner">{error}</p> : null}
      {media.length > 0 ? (
        <div className="media-grid">
          {media.map((item) => (
            <figure key={item.id} className={item.kind === "video" ? "media-card is-video" : "media-card"}>
              {item.kind === "video" ? (
                <video src={item.url} controls playsInline preload="metadata" />
              ) : unpreviewable.includes(item.id) ? (
                <a className="media-fallback" href={item.url} target="_blank" rel="noreferrer">
                  Open photo
                </a>
              ) : (
                <img
                  src={item.url}
                  alt={item.name || "House photo"}
                  onError={() => setUnpreviewable((current) => current.includes(item.id) ? current : [...current, item.id])}
                />
              )}
              <figcaption>
                <span>{item.name}</span>
                <button type="button" onClick={() => void onRemove(item)} disabled={busy !== ""}>
                  Remove
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}
    </section>
  );
}
