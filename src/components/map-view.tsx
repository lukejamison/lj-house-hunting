"use client";

import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import type { Status } from "@/lib/houses";
import { SATELLITE_STYLE, SOUTH_BAY_BOUNDS, SOUTH_BAY_PADDING, STREET_STYLE } from "@/lib/map-style";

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
  flyTo: FlyTarget | null;
  hint: string | null;
  onSelect: (id: string) => void;
  onDrop: (latitude: number, longitude: number) => void;
  onMove: (id: string, latitude: number, longitude: number) => void;
};

export default function MapView({ accessToken, pins, flyTo, hint, onSelect, onDrop, onMove }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const callbacks = useRef({ onSelect, onDrop, onMove });
  const [ready, setReady] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [styleEpoch, setStyleEpoch] = useState(0);
  const [rejected, setRejected] = useState(false);
  const lastFly = useRef<number | null>(null);
  const skipFirstStyle = useRef(true);

  callbacks.current = { onSelect, onDrop, onMove };

  useEffect(() => {
    const container = containerRef.current;
    const token = accessToken.trim();
    if (!container || token === "") return;

    mapboxgl.accessToken = token;
    const map = new mapboxgl.Map({
      container,
      style: STREET_STYLE,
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
      setReady(false);
    };
  }, [accessToken]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (skipFirstStyle.current) {
      skipFirstStyle.current = false;
      return;
    }
    map.setStyle(satellite ? SATELLITE_STYLE : STREET_STYLE);
  }, [satellite, ready]);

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
