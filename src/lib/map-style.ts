// Street and satellite styles are Mapbox. The public token is MAPBOX_TOKEN.
export const STREET_STYLE = "mapbox://styles/mapbox/streets-v12";
export const DARK_STYLE = "mapbox://styles/mapbox/dark-v11";
export const SATELLITE_STYLE = "mapbox://styles/mapbox/satellite-streets-v12";

// Frames Santa Monica at the top through Redondo Beach and Torrance at the bottom,
// with room so the labels sit clear of the map controls.
export const SOUTH_BAY_BOUNDS: [[number, number], [number, number]] = [
  [-118.58, 33.76],
  [-118.24, 34.08],
];

export const SOUTH_BAY_PADDING = { top: 76, bottom: 72, left: 28, right: 56 };
