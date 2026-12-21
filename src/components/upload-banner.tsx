"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { MediaCount } from "@/lib/media-kinds";
import {
  dismissUploadErrors,
  subscribeUploads,
  uploadGeneration,
  uploadGenerationServer,
  uploadJobs,
  uploadJobsServer,
  uploadSummary,
} from "@/lib/upload-queue";

export function UploadBanner({
  onMediaCount,
}: {
  onMediaCount: (listingId: string, count: MediaCount) => void;
}) {
  const jobs = useSyncExternalStore(subscribeUploads, uploadJobs, uploadJobsServer);
  const generation = useSyncExternalStore(subscribeUploads, uploadGeneration, uploadGenerationServer);
  const seen = useRef(generation);
  const summary = uploadSummary(jobs);
  const errors = jobs.filter((job) => job.status === "error");

  useEffect(() => {
    if (generation === seen.current) return;
    seen.current = generation;
    const listingIds = [...new Set(jobs.filter((job) => job.status === "done").map((job) => job.listingId))];
    for (const listingId of listingIds) {
      void fetch(`/api/listings/${listingId}/media`)
        .then(async (response) => {
          const data = (await response.json().catch(() => ({}))) as {
            media?: Array<{ kind?: string }>;
          };
          if (!response.ok || !Array.isArray(data.media)) return;
          onMediaCount(listingId, {
            photos: data.media.filter((item) => item.kind === "photo").length,
            videos: data.media.filter((item) => item.kind === "video").length,
          });
        })
        .catch(() => undefined);
    }
  }, [generation, jobs, onMediaCount]);

  if (!summary && errors.length === 0) return null;

  return (
    <div className="upload-banner" role="status">
      {summary ? (
        <>
          <p>{summary}</p>
          <p className="hint">You can go back to the list. This keeps uploading.</p>
        </>
      ) : null}
      {errors.map((job) => (
        <p key={job.id} className="media-error">
          {job.name}: {job.error}
        </p>
      ))}
      {errors.length > 0 && !summary ? (
        <button type="button" className="ghost" onClick={() => dismissUploadErrors()}>
          Dismiss
        </button>
      ) : null}
    </div>
  );
}
