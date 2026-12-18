"use client";

import { upload } from "@vercel/blob/client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HouseMedia, UploadMode } from "@/lib/media";
import {
  formatByteLimit,
  kindForType,
  limitFor,
  mediaPathname,
  normalizeType,
  PHOTO_BYTES,
  tooBigMessage,
  VIDEO_BYTES,
  type MediaCount,
} from "@/lib/media-kinds";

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
  const [busy, setBusy] = useState("");
  const [unpreviewable, setUnpreviewable] = useState<string[]>([]);
  const onCountRef = useRef(onCount);
  const statusRef = useRef<HTMLDivElement>(null);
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
    if (!error && !busy) return;
    statusRef.current?.scrollIntoView({ block: "center" });
  }, [error, busy]);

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
    if (files.length === 0) {
      setError("That photo didn't come through. Try choosing it again.");
      return;
    }
    setError("");
    setBusy("Uploading…");
    for (const file of files) {
      const contentType = normalizeType(file.type, file.name);
      const kind = kindForType(contentType);
      if (!kind) {
        setError("Use a jpeg, png, webp, gif, heic, mp4, mov, or webm.");
        continue;
      }
      if (file.size <= 0) {
        setError("That photo hasn't finished downloading. Open it in Photos, then try again.");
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
            onUploadProgress: ({ percentage }) => {
              setBusy(`Uploading ${file.name}… ${Math.round(percentage)}%`);
            },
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
                <span>{item.name}</span>
                {item.removable ? (
                  <button
                    type="button"
                    onClick={() => {
                      const saved = media.find((entry) => entry.id === item.id);
                      if (saved) void onRemove(saved);
                    }}
                    disabled={busy !== ""}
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
          disabled={busy !== ""}
          onClick={() => {
            const picker = chooseFiles((chosen) => {
              void onFiles(chosen).finally(() => picker.release());
            });
          }}
        >
          {busy || "Add photos or videos"}
        </button>
      )}
      <p className="hint">
        Everyone who opens this app can see these. Photos up to {formatByteLimit(PHOTO_BYTES)}. Videos up to {formatByteLimit(VIDEO_BYTES)}.
      </p>
      {busy || error ? (
        <div ref={statusRef}>
          {busy ? <p className="banner" role="status">{busy}</p> : null}
          {error ? <p className="banner media-error" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
