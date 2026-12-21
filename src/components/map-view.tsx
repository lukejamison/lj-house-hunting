"use client";

import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import type { Status } from "@/lib/houses";
import type { ParcelGeometry } from "@/lib/parcel-geometry";
import { DARK_STYLE, SATELLITE_STYLE, SOUTH_BAY_BOUNDS, SOUTH_BAY_PADDING, STREET_STYLE } from "@/lib/map-style";
import { currentTheme, THEME_EVENT, type ResolvedTheme } from "@/lib/theme";

export type ParcelOutline = {
  id: string;
  geometry: ParcelGeometry;
  selected: boolean;
  dismissed: boolean;
};

export type MapPin = {
  id: string;
  latitude: number;
  longitude: number;
  status: Status | "draft";
  label: string;
  street: string;
  priceLabel: string;
  voteLabel?: string;
  selected: boolean;
  draggable: boolean;
  imageUrl?: string;
};

type FlyTarget = {
  longitude: number;
  latitude: number;
  zoom: number;
  token: number;
};

type MapViewProps = {
  accessToken: string;
  pins: MapPin[];
  outlines: ParcelOutline[];
  flyTo: FlyTarget | null;
  hint: string | null;
  onSelect: (id: string) => void;
  onDrop: (latitude: number, longitude: number) => void;
  onMove: (id: string, latitude: number, longitude: number) => void;
};

export default function MapView({ accessToken, pins, outlines, flyTo, hint, onSelect, onDrop, onMove }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const callbacks = useRef({ onSelect, onDrop, onMove });
  const [ready, setReady] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [theme, setTheme] = useState<ResolvedTheme>(() => currentTheme());
  const [styleEpoch, setStyleEpoch] = useState(0);
  const [rejected, setRejected] = useState(false);
  const lastFly = useRef<number | null>(null);
  const appliedStyle = useRef<string | null>(null);

  callbacks.current = { onSelect, onDrop, onMove };

  useEffect(() => {
    const container = containerRef.current;
    const token = accessToken.trim();
    if (!container || token === "") return;

    mapboxgl.accessToken = token;
    const initialStyle = currentTheme() === "dark" ? DARK_STYLE : STREET_STYLE;
    appliedStyle.current = initialStyle;
    const map = new mapboxgl.Map({
      container,
      style: initialStyle,
      bounds: SOUTH_BAY_BOUNDS,
      fitBoundsOptions: { padding: SOUTH_BAY_PADDING },
      maxZoom: 18,
      attributionControl: false,
    });
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-right");
    map.on("load", () => setReady(true));
    map.on("style.load", () => setStyleEpoch((value) => value + 1));
    map.on("error", (event) => {
      const status = "status" in event.error ? Number(event.error.status) : 0;
      if (status === 401 || status === 403) setRejected(true);
    });
    map.on("click", (event) => {
      const target = event.originalEvent.target;
      if (
        target instanceof Element &&
        target.closest(".pin, .map-controls, .mapboxgl-ctrl")
      ) {
        return;
      }
      callbacks.current.onDrop(event.lngLat.lat, event.lngLat.lng);
    });

    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);
    mapRef.current = map;

    return () => {
      observer.disconnect();
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      appliedStyle.current = null;
      setReady(false);
    };
  }, [accessToken]);

  useEffect(() => {
    const sync = () => setTheme(currentTheme());
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const next = satellite ? SATELLITE_STYLE : theme === "dark" ? DARK_STYLE : STREET_STYLE;
    if (appliedStyle.current === next) return;
    appliedStyle.current = next;
    map.setStyle(next);
  }, [satellite, theme, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = pins.map((pin) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = `pin${pin.selected ? " is-selected" : ""}${pin.imageUrl ? " has-photo" : ""}`;
      element.dataset.status = pin.status;
      element.title = pin.label;
      element.setAttribute("aria-label", pin.label);
      element.style.zIndex = pin.selected ? "3" : pin.status === "dismissed" ? "0" : "1";

      const body = document.createElement("span");
      body.className = "pin-body";
      if (pin.imageUrl) {
        const image = document.createElement("img");
        image.src = pin.imageUrl;
        image.alt = "";
        image.draggable = false;
        image.addEventListener("error", () => {
          image.remove();
          element.classList.remove("has-photo");
        });
        body.append(image);
      }
      const copy = document.createElement("span");
      copy.className = "pin-copy";
      const street = document.createElement("span");
      street.className = "pin-street";
      street.textContent = pin.street;
      copy.append(street);
      if (pin.priceLabel) {
        const price = document.createElement("span");
        price.className = "pin-price";
        price.textContent = pin.priceLabel;
        copy.append(price);
      }
      if (pin.voteLabel) {
        const tally = document.createElement("span");
        tally.className = "pin-votes";
        tally.textContent = pin.voteLabel;
        copy.append(tally);
      }
      body.append(copy);
      const tail = document.createElement("span");
      tail.className = "pin-tail";
      tail.setAttribute("aria-hidden", "true");
      element.append(body, tail);
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        if (pin.id !== "draft") callbacks.current.onSelect(pin.id);
      });

      const marker = new mapboxgl.Marker({
        element,
        anchor: "bottom",
        draggable: pin.draggable,
      })
        .setLngLat([pin.longitude, pin.latitude])
        .addTo(map);

      marker.on("dragend", () => {
        const lngLat = marker.getLngLat();
        callbacks.current.onMove(pin.id, lngLat.lat, lngLat.lng);
      });
      return marker;
    });
  }, [pins, ready, styleEpoch]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const data = {
      type: "FeatureCollection" as const,
      features: outlines.map((outline) => ({
        type: "Feature" as const,
        id: outline.id,
        properties: {
          selected: outline.selected ? 1 : 0,
          dismissed: outline.dismissed ? 1 : 0,
        },
        geometry: outline.geometry,
      })),
    };
    try {
      if (!map.getSource("parcels")) {
        map.addSource("parcels", { type: "geojson", data });
        map.addLayer({
          id: "parcel-fill",
          type: "fill",
          source: "parcels",
          paint: {
            "fill-color": ["case", ["==", ["get", "dismissed"], 1], theme === "dark" ? "#e0a8b0" : "#8d5d66", theme === "dark" ? "#3cb8ae" : "#0e6b66"],
            "fill-opacity": ["case", ["==", ["get", "selected"], 1], 0.22, 0.1],
          },
        });
        map.addLayer({
          id: "parcel-line",
          type: "line",
          source: "parcels",
          paint: {
            "line-color": ["case", ["==", ["get", "dismissed"], 1], theme === "dark" ? "#e0a8b0" : "#8d5d66", theme === "dark" ? "#62d0c6" : "#0a524e"],
            "line-width": ["case", ["==", ["get", "selected"], 1], 3, 2],
          },
        });
        return;
      }
      const source = map.getSource("parcels");
      if (source?.type === "geojson") source.setData(data);
    } catch {
      // A style change removes the source. The next style load draws it again.
    }
    if (map.getLayer("parcel-fill")) {
      map.setPaintProperty("parcel-fill", "fill-color", [
        "case",
        ["==", ["get", "dismissed"], 1],
        theme === "dark" ? "#e0a8b0" : "#8d5d66",
        theme === "dark" ? "#3cb8ae" : "#0e6b66",
      ]);
    }
    if (map.getLayer("parcel-line")) {
      map.setPaintProperty("parcel-line", "line-color", [
        "case",
        ["==", ["get", "dismissed"], 1],
        theme === "dark" ? "#e0a8b0" : "#8d5d66",
        theme === "dark" ? "#62d0c6" : "#0a524e",
      ]);
    }
  }, [outlines, ready, styleEpoch, theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !flyTo || lastFly.current === flyTo.token) return;
    lastFly.current = flyTo.token;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.flyTo({
      center: [flyTo.longitude, flyTo.latitude],
      zoom: flyTo.zoom,
      duration: reduce ? 0 : 1100,
      essential: true,
    });
  }, [flyTo, ready]);

  function goHome() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mapRef.current?.fitBounds(SOUTH_BAY_BOUNDS, {
      padding: SOUTH_BAY_PADDING,
      duration: reduce ? 0 : 900,
      essential: true,
    });
  }

  const missing = accessToken.trim() === "";

  return (
    <div className="map-pane">
      {missing || rejected ? (
        <div className="map-fallback">
          {missing
            ? "Add MAPBOX_TOKEN on Vercel, then redeploy, to load the map."
            : "Mapbox rejected that token. Use a public pk. token and redeploy."}
        </div>
      ) : (
        <div ref={containerRef} className="map-canvas" />
      )}
      {missing || rejected ? null : (
        <div className="map-controls">
          <div className="seg" role="group" aria-label="Map style">
            <button type="button" aria-pressed={!satellite} onClick={() => setSatellite(false)}>
              Map
            </button>
            <button type="button" aria-pressed={satellite} onClick={() => setSatellite(true)}>
              Satellite
            </button>
          </div>
          <button type="button" className="home-button" onClick={goHome}>
            South Bay
          </button>
        </div>
      )}
      {hint && !missing && !rejected ? <p className="map-hint">{hint}</p> : null}
    </div>
  );
}
