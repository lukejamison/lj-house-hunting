import { upload } from "@vercel/blob/client";
import type { UploadMode } from "@/lib/media";
import {
  kindForType,
  limitFor,
  mediaPathname,
  normalizeType,
  tooBigMessage,
} from "@/lib/media-kinds";
import { shrinkPhoto } from "@/lib/shrink-photo";

export type UploadJob = {
  id: string;
  listingId: string;
  name: string;
  status: "waiting" | "preparing" | "uploading" | "saving" | "done" | "error";
  percent: number;
  error: string;
};

const CONCURRENCY = 3;
const EMPTY: UploadJob[] = [];

let jobs: UploadJob[] = [];
let snapshot: UploadJob[] = EMPTY;
let generation = 0;
const listeners = new Set<() => void>();
const waiting: Array<() => Promise<void>> = [];
let active = 0;
let watchingUnload = false;

export function subscribeUploads(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function uploadJobs(): UploadJob[] {
  return snapshot;
}

export function uploadJobsServer(): UploadJob[] {
  return EMPTY;
}

export function uploadGeneration(): number {
  return generation;
}

export function uploadGenerationServer(): number {
  return 0;
}

export function enqueueUploads(listingId: string, files: File[], mode: UploadMode) {
  if (mode === "unavailable" || files.length === 0) return;
  for (const file of files) {
    const id = crypto.randomUUID();
    jobs = [
      ...jobs,
      { id, listingId, name: file.name || "upload", status: "waiting", percent: 0, error: "" },
    ];
    waiting.push(() => runJob(id, listingId, file, mode));
  }
  publish();
  pump();
}

export function dismissUploadErrors() {
  jobs = jobs.filter((job) => job.status !== "error" && job.status !== "done");
  publish();
}

export function uploadSummary(current: UploadJob[]): string {
  const open = current.filter((job) => job.status !== "done" && job.status !== "error");
  if (open.length === 0) return "";
  const currentJob =
    open.find((job) => job.status === "preparing" || job.status === "uploading" || job.status === "saving") ??
    open[0];
  if (open.length > 1) {
    const percent = currentJob.status === "uploading" && currentJob.percent > 0 ? ` ${currentJob.percent}%` : "";
    return `Uploading ${open.length} files…${percent}`;
  }
  if (currentJob.status === "preparing") return `Preparing ${currentJob.name}…`;
  if (currentJob.status === "saving") return `Saving ${currentJob.name}…`;
  if (currentJob.status === "uploading" && currentJob.percent > 0) {
    return `Uploading ${currentJob.name}… ${currentJob.percent}%`;
  }
  return `Uploading ${currentJob.name}…`;
}

function publish() {
  snapshot = jobs;
  for (const listener of listeners) listener();
  syncUnloadGuard();
}

function pump() {
  while (active < CONCURRENCY && waiting.length > 0) {
    const next = waiting.shift();
    if (!next) break;
    active += 1;
    void next().finally(() => {
      active -= 1;
      pump();
    });
  }
}

async function runJob(id: string, listingId: string, file: File, mode: UploadMode) {
  const contentType = normalizeType(file.type, file.name);
  const kind = kindForType(contentType);
  if (!kind) {
    fail(id, "Use a jpeg, png, webp, gif, heic, mp4, mov, or webm.");
    return;
  }
  if (file.size <= 0) {
    fail(id, "That photo hasn't finished downloading. Open it in Photos, then try again.");
    return;
  }
  if (file.size > limitFor(kind)) {
    fail(id, tooBigMessage(kind));
    return;
  }

  try {
    let outgoing = file;
    let outgoingType = contentType;
    if (kind === "photo") {
      patch(id, { status: "preparing" });
      outgoing = await shrinkPhoto(file, contentType);
      outgoingType = outgoing.type || contentType;
    }
    patch(id, { status: "uploading", name: outgoing.name || file.name, percent: 0 });

    if (mode === "blob") {
      const blob = await upload(mediaPathname(listingId, outgoing.name), outgoing, {
        access: "public",
        handleUploadUrl: "/api/media/upload",
        clientPayload: JSON.stringify({ listingId, name: outgoing.name }),
        contentType: outgoingType,
        multipart: outgoing.size > 8 * 1024 * 1024,
        onUploadProgress: ({ percentage }) => {
          patch(id, { percent: Math.round(percentage) });
        },
      });
      patch(id, { status: "saving", percent: 100 });
      const response = await fetch(`/api/listings/${listingId}/media`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: blob.url, name: outgoing.name }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: unknown };
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Couldn't save that file.");
      }
    } else {
      const body = new FormData();
      body.set("file", outgoing);
      const response = await fetch(`/api/listings/${listingId}/media`, { method: "POST", body });
      const data = (await response.json().catch(() => ({}))) as { error?: unknown };
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Couldn't save that file.");
      }
    }

    patch(id, { status: "done", percent: 100 });
    generation += 1;
    publish();
    window.setTimeout(() => {
      jobs = jobs.filter((job) => job.id !== id);
      publish();
    }, 1200);
  } catch (error) {
    fail(id, error instanceof Error ? error.message : "Couldn't save that file.");
  }
}

function patch(id: string, update: Partial<UploadJob>) {
  jobs = jobs.map((job) => (job.id === id ? { ...job, ...update } : job));
  publish();
}

function fail(id: string, error: string) {
  patch(id, { status: "error", error });
}

function syncUnloadGuard() {
  if (typeof window === "undefined") return;
  const busy = jobs.some((job) => job.status !== "done" && job.status !== "error");
  if (busy && !watchingUnload) {
    window.addEventListener("beforeunload", warnBeforeUnload);
    watchingUnload = true;
  } else if (!busy && watchingUnload) {
    window.removeEventListener("beforeunload", warnBeforeUnload);
    watchingUnload = false;
  }
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}
