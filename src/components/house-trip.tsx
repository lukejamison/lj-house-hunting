"use client";

import { useEffect, useState } from "react";
import {
  DRIVE_PLACES,
  isAndroidDevice,
  isAppleMapsDevice,
  nativeMapsUrl,
  type DriveTrip,
} from "@/lib/drive-places";

export function HouseTrip({
  latitude,
  longitude,
  label,
}: {
  latitude: number;
  longitude: number;
  label: string;
}) {
  const maps = useMapsLink(latitude, longitude, label);
  const drive = useDriveTimes(latitude, longitude);

  return (
    <section className="trip" aria-busy={drive.status === "loading"}>
      <h3>Getting there</h3>
      <a
        className="secondary maps-link"
        href={maps.href}
        target={maps.external ? "_blank" : undefined}
        rel={maps.external ? "noreferrer" : undefined}
      >
        Open in Maps
      </a>
      {drive.status === "error" ? <p className="hint">{drive.message}</p> : null}
      {drive.status !== "error" ? (
        <>
          <ul className="trip-list">
            {(drive.status === "ready" ? drive.trips : placeholderTrips()).map((trip) => (
              <li key={trip.id}>
                <span className="trip-time">{trip.label}</span>
                <span className="trip-place">{trip.name}</span>
              </li>
            ))}
          </ul>
          {drive.status === "ready" ? (
            <p className="hint tight">
              {drive.live ? "With current traffic." : "Typical drive time. Current traffic wasn't available."}
            </p>
          ) : (
            <p className="hint tight">Checking drive times…</p>
          )}
        </>
      ) : null}
    </section>
  );
}

function placeholderTrips(): DriveTrip[] {
  return DRIVE_PLACES.map((place) => ({
    id: place.id,
    name: place.name,
    minutes: 0,
    label: "…",
  }));
}

function useMapsLink(latitude: number, longitude: number, label: string) {
  const fallback = nativeMapsUrl(latitude, longitude, label, { userAgent: "" });
  const [link, setLink] = useState({ href: fallback, external: true });

  useEffect(() => {
    const userAgent = navigator.userAgent;
    const platform = navigator.platform;
    const touchPoints = navigator.maxTouchPoints ?? 0;
    const apple = isAppleMapsDevice(userAgent, platform, touchPoints);
    const android = isAndroidDevice(userAgent);
    setLink({
      href: nativeMapsUrl(latitude, longitude, label, { userAgent, platform, touchPoints }),
      external: !apple && !android,
    });
  }, [latitude, longitude, label]);

  return link;
}

type DriveState =
  | { status: "loading" }
  | { status: "ready"; trips: DriveTrip[]; live: boolean }
  | { status: "error"; message: string };

function useDriveTimes(latitude: number, longitude: number): DriveState {
  const [state, setState] = useState<DriveState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    const params = new URLSearchParams({
      lat: latitude.toFixed(6),
      lng: longitude.toFixed(6),
    });
    fetch(`/api/drive-times?${params}`, { signal: controller.signal })
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as {
          error?: unknown;
          trips?: unknown;
          live?: unknown;
        };
        if (!response.ok) {
          throw new Error(typeof data.error === "string" ? data.error : "Drive times aren't available right now.");
        }
        if (!Array.isArray(data.trips) || data.trips.length === 0) {
          throw new Error("Drive times aren't available right now.");
        }
        const trips = data.trips.flatMap((trip) => {
          if (!trip || typeof trip !== "object") return [];
          const record = trip as { id?: unknown; name?: unknown; minutes?: unknown; label?: unknown };
          if (typeof record.id !== "string" || typeof record.name !== "string" || typeof record.label !== "string") {
            return [];
          }
          return [
            {
              id: record.id,
              name: record.name,
              minutes: typeof record.minutes === "number" ? record.minutes : 0,
              label: record.label,
            },
          ];
        });
        if (trips.length === 0) throw new Error("Drive times aren't available right now.");
        setState({ status: "ready", trips, live: data.live === true });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : "Drive times aren't available right now.",
        });
      });
    return () => controller.abort();
  }, [latitude, longitude]);

  return state;
}
