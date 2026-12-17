"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Status } from "@/lib/houses";
import { SATELLITE_STYLE, SOUTH_BAY_BOUNDS, SOUTH_BAY_PADDING, STREET_STYLE } from "@/lib/map-style";

export type MapPin = {
  id: string;
  latitude: number;
  longitude: number;
  status: Status | "draft";
  label: string;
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
  pins: MapPin[];
  flyTo: FlyTarget | null;
  hint: string | null;
  onSelect: (id: string) => void;
  onDrop: (latitude: number, longitude: number) => void;
  onMove: (id: string, latitude: number, longitude: number) => void;
};

export default function MapView({ pins, flyTo, hint, onSelect, onDrop, onMove }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const callbacks = useRef({ onSelect, onDrop, onMove });
  const [ready, setReady] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [styleEpoch, setStyleEpoch] = useState(0);
  const lastFly = useRef<number | null>(null);
  const skipFirstStyle = useRef(true);

  callbacks.current = { onSelect, onDrop, onMove };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: STREET_STYLE,
      bounds: SOUTH_BAY_BOUNDS,
      fitBoundsOptions: { padding: SOUTH_BAY_PADDING },
      maxZoom: 18,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    map.on("load", () => setReady(true));
    map.on("style.load", () => setStyleEpoch((value) => value + 1));
    map.on("click", (event) => {
      const target = event.originalEvent.target;
      if (
        target instanceof Element &&
        target.closest(".pin, .map-controls, .maplibregl-ctrl")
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
  }, []);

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
      if (pin.imageUrl) {
        const image = document.createElement("img");
        image.src = pin.imageUrl;
        image.alt = "";
        image.draggable = false;
        image.addEventListener("error", () => {
          image.remove();
          element.classList.remove("has-photo");
        });
        element.append(image);
      }
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        if (pin.id !== "draft") callbacks.current.onSelect(pin.id);
      });

      const marker = new maplibregl.Marker({
        element,
        anchor: "center",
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

  return (
    <div className="map-pane">
      <div ref={containerRef} className="map-canvas" />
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
      {hint ? <p className="map-hint">{hint}</p> : null}
      {pins.some((pin) => pin.imageUrl) ? <p className="map-credit">Aerial pins © Esri</p> : null}
    </div>
  );
}
