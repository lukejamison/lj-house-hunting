import type { StyleSpecification } from "maplibre-gl";

// Street tiles are OpenFreeMap: a Mapbox-style vector map with no API key.
// Satellite is Esri World Imagery, with place labels over the photo.
// A Mapbox style URL can replace STREET_STYLE later if you add a token.
export const STREET_STYLE = "https://tiles.openfreemap.org/styles/liberty";

// Frames Santa Monica at the top through Redondo Beach and Torrance at the bottom,
// with room so the labels sit clear of the map controls.
export const SOUTH_BAY_BOUNDS: [[number, number], [number, number]] = [
  [-118.58, 33.76],
  [-118.24, 34.08],
];

export const SOUTH_BAY_PADDING = { top: 76, bottom: 72, left: 28, right: 56 };

// A close aerial of the lot, from the same Esri imagery as the satellite map.
// Zillow does not let other sites read the listing photo.
export function aerialPreviewUrl(latitude: number, longitude: number): string {
  const span = 0.00028;
  const params = new URLSearchParams({
    bbox: `${longitude - span},${latitude - span},${longitude + span},${latitude + span}`,
    bboxSR: "4326",
    imageSR: "4326",
    size: "192,192",
    format: "jpg",
    f: "image",
  });
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?${params}`;
}

export const SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    imagery: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 18,
      attribution:
        "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    },
    labels: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 18,
    },
  },
  layers: [
    { id: "imagery", type: "raster", source: "imagery" },
    { id: "labels", type: "raster", source: "labels" },
  ],
};
