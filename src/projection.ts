// ──────────────────────────────────────────────
// Web Mercator Projection (EPSG:3857)
// Converts lat/lng ↔ pixel coordinates
// ──────────────────────────────────────────────

export interface PixelCoord {
  x: number;
  y: number;
}

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

const TILE_SIZE = 256;
const MAX_ZOOM = 20;

/** Convert longitude to tile X fractional at given zoom */
export function lngToTileX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * Math.pow(2, zoom);
}

/** Convert latitude to tile Y fractional at given zoom (Mercator) */
export function latToTileY(lat: number, zoom: number): number {
  const latRad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * Math.pow(2, zoom);
}

/** Convert tile X to longitude */
export function tileXToLng(x: number, zoom: number): number {
  return (x / Math.pow(2, zoom)) * 360 - 180;
}

/** Convert tile Y to latitude */
export function tileYToLat(y: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

/**
 * Project a lat/lng coordinate to pixel space on a canvas.
 *
 * @param lat       Latitude in degrees
 * @param lng       Longitude in degrees
 * @param centerLat Center latitude of the viewport
 * @param centerLng Center longitude of the viewport
 * @param zoom      Map zoom level
 * @param canvasW   Canvas width in pixels
 * @param canvasH   Canvas height in pixels
 * @returns         Pixel coordinates relative to canvas top-left
 */
export function geoToPixel(
  lat: number,
  lng: number,
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): PixelCoord {
  const centerTileX = lngToTileX(centerLng, zoom);
  const centerTileY = latToTileY(centerLat, zoom);

  const pointTileX = lngToTileX(lng, zoom);
  const pointTileY = latToTileY(lat, zoom);

  // Pixel offset from center of canvas
  const dx = (pointTileX - centerTileX) * TILE_SIZE;
  const dy = (pointTileY - centerTileY) * TILE_SIZE;

  return {
    x: canvasW / 2 + dx,
    y: canvasH / 2 + dy,
  };
}

/**
 * Get the geographic bounding box that corresponds to the canvas viewport.
 */
export function getViewportBounds(
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): GeoBounds {
  const centerTileX = lngToTileX(centerLng, zoom);
  const centerTileY = latToTileY(centerLat, zoom);

  const halfTilesX = canvasW / 2 / TILE_SIZE;
  const halfTilesY = canvasH / 2 / TILE_SIZE;

  const west = tileXToLng(centerTileX - halfTilesX, zoom);
  const east = tileXToLng(centerTileX + halfTilesX, zoom);
  const north = tileYToLat(centerTileY - halfTilesY, zoom);
  const south = tileYToLat(centerTileY + halfTilesY, zoom);

  return { north, south, east, west };
}

/**
 * Get the range of tile coordinates needed to cover the viewport.
 * Returns { startX, startY, endX, endY } in tile coords.
 */
export function getTileRange(
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): { startX: number; startY: number; endX: number; endY: number; maxTile: number } {
  const maxTile = Math.pow(2, zoom);
  const centerTileX = lngToTileX(centerLng, zoom);
  const centerTileY = latToTileY(centerLat, zoom);

  const halfTilesX = canvasW / 2 / TILE_SIZE;
  const halfTilesY = canvasH / 2 / TILE_SIZE;

  const startX = Math.floor(centerTileX - halfTilesX);
  const endX = Math.ceil(centerTileX + halfTilesX);
  const startY = Math.floor(centerTileY - halfTilesY);
  const endY = Math.ceil(centerTileY + halfTilesY);

  return {
    startX: Math.max(0, startX),
    startY: Math.max(0, startY),
    endX: Math.min(maxTile - 1, endX),
    endY: Math.min(maxTile - 1, endY),
    maxTile,
  };
}
