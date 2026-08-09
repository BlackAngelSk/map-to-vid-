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

export const TILE_SIZE = 256;

// ── Raw math with precomputed 2^zoom ─────────

function lngToTileXRaw(lng: number, pow2zoom: number): number {
  return ((lng + 180) / 360) * pow2zoom;
}

function latToTileYRaw(lat: number, pow2zoom: number): number {
  const latRad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * pow2zoom;
}

function tileXToLngRaw(x: number, pow2zoom: number): number {
  return (x / pow2zoom) * 360 - 180;
}

function tileYToLatRaw(y: number, pow2zoom: number): number {
  const n = Math.PI - (2 * Math.PI * y) / pow2zoom;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// ── Precomputed projection context ───────────

/**
 * Precomputed projection constants for a frame.
 * Eliminates redundant center-tile and power-of-2 calculations
 * across thousands of vertex projections per frame.
 *
 * Usage:
 *   const proj = new ProjectionContext(centerLat, centerLng, zoom, canvasW, canvasH);
 *   const pixel = proj.geoToPixel(lat, lng);  // fast — no redundant math
 */
export class ProjectionContext {
  readonly pow2zoom: number;
  readonly centerTileX: number;
  readonly centerTileY: number;
  readonly halfCanvasW: number;
  readonly halfCanvasH: number;
  readonly canvasW: number;
  readonly canvasH: number;
  readonly zoom: number;

  constructor(
    centerLat: number,
    centerLng: number,
    zoom: number,
    canvasW: number,
    canvasH: number,
  ) {
    this.zoom = zoom;
    this.canvasW = canvasW;
    this.canvasH = canvasH;
    this.pow2zoom = 1 << zoom; // faster than Math.pow(2, zoom)
    this.centerTileX = lngToTileXRaw(centerLng, this.pow2zoom);
    this.centerTileY = latToTileYRaw(centerLat, this.pow2zoom);
    this.halfCanvasW = canvasW / 2;
    this.halfCanvasH = canvasH / 2;
  }

  /** Project a lat/lng to pixel coordinates — no redundant center computation. */
  geoToPixel(lat: number, lng: number): PixelCoord {
    const dx = (lngToTileXRaw(lng, this.pow2zoom) - this.centerTileX) * TILE_SIZE;
    const dy = (latToTileYRaw(lat, this.pow2zoom) - this.centerTileY) * TILE_SIZE;
    return {
      x: this.halfCanvasW + dx,
      y: this.halfCanvasH + dy,
    };
  }

  /** Get the geographic bounding box of the viewport. */
  getViewportBounds(): GeoBounds {
    const halfTilesX = this.halfCanvasW / TILE_SIZE;
    const halfTilesY = this.halfCanvasH / TILE_SIZE;
    return {
      west: tileXToLngRaw(this.centerTileX - halfTilesX, this.pow2zoom),
      east: tileXToLngRaw(this.centerTileX + halfTilesX, this.pow2zoom),
      north: tileYToLatRaw(this.centerTileY - halfTilesY, this.pow2zoom),
      south: tileYToLatRaw(this.centerTileY + halfTilesY, this.pow2zoom),
    };
  }

  /** Get tile range for viewport. */
  getTileRange(): { startX: number; startY: number; endX: number; endY: number } {
    const maxTile = this.pow2zoom;
    const halfTilesX = this.halfCanvasW / TILE_SIZE;
    const halfTilesY = this.halfCanvasH / TILE_SIZE;
    return {
      startX: Math.max(0, Math.floor(this.centerTileX - halfTilesX)),
      endX: Math.min(maxTile - 1, Math.ceil(this.centerTileX + halfTilesX)),
      startY: Math.max(0, Math.floor(this.centerTileY - halfTilesY)),
      endY: Math.min(maxTile - 1, Math.ceil(this.centerTileY + halfTilesY)),
    };
  }
}

// ── Legacy API (backward compatible) ─────────

/** Convert longitude to tile X fractional at given zoom */
export function lngToTileX(lng: number, zoom: number): number {
  return lngToTileXRaw(lng, 1 << zoom);
}

/** Convert latitude to tile Y fractional at given zoom (Mercator) */
export function latToTileY(lat: number, zoom: number): number {
  return latToTileYRaw(lat, 1 << zoom);
}

/** Convert tile X to longitude */
export function tileXToLng(x: number, zoom: number): number {
  return tileXToLngRaw(x, 1 << zoom);
}

/** Convert tile Y to latitude */
export function tileYToLat(y: number, zoom: number): number {
  return tileYToLatRaw(y, 1 << zoom);
}

/**
 * Project a lat/lng coordinate to pixel space on a canvas.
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
  const ctx = new ProjectionContext(centerLat, centerLng, zoom, canvasW, canvasH);
  return ctx.geoToPixel(lat, lng);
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
  const ctx = new ProjectionContext(centerLat, centerLng, zoom, canvasW, canvasH);
  return ctx.getViewportBounds();
}

/**
 * Get the range of tile coordinates needed to cover the viewport.
 */
export function getTileRange(
  centerLat: number,
  centerLng: number,
  zoom: number,
  canvasW: number,
  canvasH: number,
): { startX: number; startY: number; endX: number; endY: number; maxTile: number } {
  const ctx = new ProjectionContext(centerLat, centerLng, zoom, canvasW, canvasH);
  const range = ctx.getTileRange();
  return { ...range, maxTile: ctx.pow2zoom };
}
